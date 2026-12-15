/*
 * comm.js — Protocolo binario (MsgTelemetry / MsgUI), sincronización de tx_id y transporte Web Bluetooth.
 * Actualiza directamente el estado de enlace/datos y los elementos/funciones de UI asociados.
 *
 * Lista de funciones:
 * - get_tx_id(msg_id): extrae el identificador de transacción (16 bits bajos) de msg_id.
 * - set_tx_id(msg_id, tx_id): inserta tx_id en los 16 bits bajos de msg_id conservando el resto de flags.
 * - is_ui_msg_id(msg_id): indica si msg_id corresponde a una trama de UI (MSG_ID_UI_FLAG).
 * - clone_ui_state(src): crea una copia normalizada del objeto de estado de UI.
 * - parse_telemetry_binary(buffer): decodifica la trama binaria de 64 bytes de MsgTelemetry hacia tel_state.
 * - parse_ui_binary(buffer): decodifica la trama binaria de 84 bytes de MsgUI hacia ui_state.
 * - encode_ui_binary(state_obj): codifica un estado de UI a un ArrayBuffer de 84 bytes little-endian para BLE.
 * - CliRecvTel(buffer): procesa una trama de telemetría recibida, gestiona tx_id y refresca la UI.
 * - CliRecvUI(buffer): procesa una trama de UI recibida desde el dispositivo y refresca la UI si corresponde.
 * - send_ble_binary(payload): envía un ArrayBuffer por la característica BLE de escritura.
 * - CliSendUI(uiState, isNewUserChange): actualiza tx_id/timestamps, guarda pendiente si aplica, refresca UI y envía por BLE.
 * - handle_ble_notification(event): maneja notificaciones entrantes de la característica BLE y las enruta a CliRecvTel/CliRecvUI.
 * - handle_ble_disconnected(): limpia el estado de conexión BLE, actualiza el indicador visual y refresca la UI.
 * - connect_ble(): solicita dispositivo Web Bluetooth, conecta GATT, activa notificaciones y marca estado conectado.
 * - disconnect_ble(): detiene notificaciones, desconecta GATT si está activo y limpia el estado BLE.
 * - toggle_ble_connection(): alterna entre conectar y desconectar Web Bluetooth.
 */

// UUIDs GATT alineados con BleManager
const BLE_SERVICE_UUID = '4fafc201-1fb5-459e-8fcc-c5c9c331914b';
const BLE_NOTIFY_UUID  = 'beb5483e-36e1-4688-b7f5-ea07361b26a8';
const BLE_WRITE_UUID   = '1c95d5e3-d8f7-413a-bf3d-7a2e5d7be87e';

// Estado de conexión Web Bluetooth
let ble_device      = null;
let ble_server      = null;
let ble_notify_char = null;
let ble_write_char  = null;
let ble_connected   = false;

// Tamaños y máscaras de protocolo alineados con MsgTelemetry (64 B) y MsgUI (84 B)
const MSG_TELEMETRY_BYTES = 64;
const MSG_UI_BYTES        = 84;
const MSG_ID_UI_FLAG      = 0x80000000;
const TX_ID_MASK          = 0x0000FFFF;
const GPS_FLAG_HAS_FIX    = 1 << 0;
const TACK_MASK           = 0x00000003; // bits 0..1: 0=desconocido, 1=babor, 2=estribor

// Estado espejo de struct MsgTelemetry (64 bytes, little-endian)
const tel_state = {
    msg_id:    0,
    millis:    0,
    unix_time: null,
    lat:       null,
    lon:       null,
    sog:       null,
    cog:       null,
    heading:   null,
    roll:      null,
    pitch:     null,
    awa:       null,
    aws:       null
};

// Estado espejo de struct MsgUI (84 bytes, little-endian)
const ui_state = {
    msg_id:     MSG_ID_UI_FLAG >>> 0,
    millis:     0,
    unix_time:  0,
    wp0_lat:    0,
    wp0_lon:    0,
    wp1_lat:    0,
    wp1_lon:    0,
    wp2_lat:    0,
    wp2_lon:    0,
    wp3_lat:    0,
    wp3_lon:    0,
    wp4_lat:    0,
    wp4_lon:    0,
    wp5_lat:    0,
    wp5_lon:    0,
    secs_start: null,
    tack_flags: 0,
    twa:        null,
    tws:        null,
    target_id:  0,
    aliade:     null
};

// Estado de sincronización de tx_id en el cliente
let client_tx_id = 0;        // Último tx_id conocido/confirmado del servidor
let pending_ui_state = null;  // Copia del MsgUI pendiente si vamos por delante esperando confirmación

function get_tx_id(msg_id) {
    return (msg_id >>> 0) & TX_ID_MASK;
}

function set_tx_id(msg_id, tx_id) {
    return (((msg_id >>> 0) & ~TX_ID_MASK) | ((tx_id >>> 0) & TX_ID_MASK)) >>> 0;
}

function is_ui_msg_id(msg_id) {
    return (((msg_id >>> 0) & MSG_ID_UI_FLAG) >>> 0) !== 0;
}

function clone_ui_state(src) {
    return {
        msg_id:     (src.msg_id ?? MSG_ID_UI_FLAG) >>> 0,
        millis:     (src.millis ?? 0) >>> 0,
        unix_time:  (src.unix_time ?? 0) >>> 0,
        wp0_lat:    (src.wp0_lat ?? 0) | 0,
        wp0_lon:    (src.wp0_lon ?? 0) | 0,
        wp1_lat:    (src.wp1_lat ?? 0) | 0,
        wp1_lon:    (src.wp1_lon ?? 0) | 0,
        wp2_lat:    (src.wp2_lat ?? 0) | 0,
        wp2_lon:    (src.wp2_lon ?? 0) | 0,
        wp3_lat:    (src.wp3_lat ?? 0) | 0,
        wp3_lon:    (src.wp3_lon ?? 0) | 0,
        wp4_lat:    (src.wp4_lat ?? 0) | 0,
        wp4_lon:    (src.wp4_lon ?? 0) | 0,
        wp5_lat:    (src.wp5_lat ?? 0) | 0,
        wp5_lon:    (src.wp5_lon ?? 0) | 0,
        secs_start: src.secs_start ?? null,
        tack_flags: (src.tack_flags ?? 0) >>> 0,
        twa:        src.twa ?? null,
        tws:        src.tws ?? null,
        target_id:  (src.target_id ?? 0) | 0,
        aliade:     src.aliade ?? null
    };
}

// Decodifica struct MsgTelemetry (64 bytes, little-endian)
function parse_telemetry_binary(buffer) {
    if (!(buffer instanceof ArrayBuffer) || buffer.byteLength !== MSG_TELEMETRY_BYTES) {
        return false;
    }
    const view = new DataView(buffer);
    const msg_id = view.getUint32(0, true);

    if (is_ui_msg_id(msg_id)) {
        return false;
    }

    const gps_flags = view.getUint32(28, true);
    const has_fix = (gps_flags & GPS_FLAG_HAS_FIX) !== 0;
    const unix_time_raw = view.getUint32(8, true);

    tel_state.msg_id    = msg_id;
    tel_state.millis    = view.getUint32(4, true);
    tel_state.unix_time = unix_time_raw > 0 ? unix_time_raw : null;
    tel_state.lat       = has_fix ? view.getInt32(12, true) : null;
    tel_state.lon       = has_fix ? view.getInt32(16, true) : null;
    tel_state.sog       = has_fix ? view.getInt32(20, true) : null;
    tel_state.cog       = has_fix ? view.getInt32(24, true) : null;
    tel_state.heading   = view.getInt32(32, true);
    tel_state.roll      = view.getInt32(36, true);
    tel_state.pitch     = view.getInt32(40, true);
    tel_state.awa       = view.getInt32(56, true);
    tel_state.aws       = view.getInt32(60, true);

    return true;
}

// Decodifica struct MsgUI (84 bytes, little-endian)
function parse_ui_binary(buffer) {
    if (!(buffer instanceof ArrayBuffer) || buffer.byteLength !== MSG_UI_BYTES) {
        return false;
    }
    const view = new DataView(buffer);
    const msg_id = view.getUint32(0, true);

    if (!is_ui_msg_id(msg_id)) {
        return false;
    }

    const unix_time_raw = view.getUint32(8, true);

    ui_state.msg_id     = msg_id;
    ui_state.millis     = view.getUint32(4, true);
    ui_state.unix_time  = unix_time_raw > 0 ? unix_time_raw : null;
    ui_state.wp0_lat    = view.getInt32(12, true);
    ui_state.wp0_lon    = view.getInt32(16, true);
    ui_state.wp1_lat    = view.getInt32(20, true);
    ui_state.wp1_lon    = view.getInt32(24, true);
    ui_state.wp2_lat    = view.getInt32(28, true);
    ui_state.wp2_lon    = view.getInt32(32, true);
    ui_state.wp3_lat    = view.getInt32(36, true);
    ui_state.wp3_lon    = view.getInt32(40, true);
    ui_state.wp4_lat    = view.getInt32(44, true);
    ui_state.wp4_lon    = view.getInt32(48, true);
    ui_state.wp5_lat    = view.getInt32(52, true);
    ui_state.wp5_lon    = view.getInt32(56, true);
    ui_state.secs_start = view.getInt32(60, true);
    ui_state.tack_flags = view.getUint32(64, true);
    ui_state.twa        = view.getInt32(68, true);
    ui_state.tws        = view.getInt32(72, true);
    ui_state.target_id  = view.getInt32(76, true);
    ui_state.aliade     = view.getInt32(80, true);

    return true;
}

// Codifica struct MsgUI (84 bytes, little-endian) para envío al ESP32
function encode_ui_binary(state_obj = ui_state) {
    const buffer = new ArrayBuffer(MSG_UI_BYTES);
    const view = new DataView(buffer);

    view.setUint32(0,  (state_obj.msg_id | MSG_ID_UI_FLAG) >>> 0, true);
    view.setUint32(4,  (state_obj.millis ?? 0) >>> 0, true);
    view.setUint32(8,  (state_obj.unix_time ?? 0) >>> 0, true);
    view.setInt32(12,  (state_obj.wp0_lat ?? 0) | 0, true);
    view.setInt32(16,  (state_obj.wp0_lon ?? 0) | 0, true);
    view.setInt32(20,  (state_obj.wp1_lat ?? 0) | 0, true);
    view.setInt32(24,  (state_obj.wp1_lon ?? 0) | 0, true);
    view.setInt32(28,  (state_obj.wp2_lat ?? 0) | 0, true);
    view.setInt32(32,  (state_obj.wp2_lon ?? 0) | 0, true);
    view.setInt32(36,  (state_obj.wp3_lat ?? 0) | 0, true);
    view.setInt32(40,  (state_obj.wp3_lon ?? 0) | 0, true);
    view.setInt32(44,  (state_obj.wp4_lat ?? 0) | 0, true);
    view.setInt32(48,  (state_obj.wp4_lon ?? 0) | 0, true);
    view.setInt32(52,  (state_obj.wp5_lat ?? 0) | 0, true);
    view.setInt32(56,  (state_obj.wp5_lon ?? 0) | 0, true);
    view.setInt32(60,  (state_obj.secs_start ?? 0) | 0, true);
    view.setUint32(64, (state_obj.tack_flags ?? 0) >>> 0, true);
    view.setInt32(68,  (state_obj.twa ?? 0) | 0, true);
    view.setInt32(72,  (state_obj.tws ?? 0) | 0, true);
    view.setInt32(76,  (state_obj.target_id ?? 0) | 0, true);
    view.setInt32(80,  (state_obj.aliade ?? 0) | 0, true);

    return buffer;
}

// Procesa una trama binaria de telemetría recibida desde el ESP32
function CliRecvTel(buffer) {
    if (!parse_telemetry_binary(buffer)) {
        return false;
    }

    const tel_tx_id = get_tx_id(tel_state.msg_id);

    if (pending_ui_state !== null) {
        const pending_tx_id = get_tx_id(pending_ui_state.msg_id);
        if (tel_tx_id === pending_tx_id) {
            client_tx_id = tel_tx_id;
            pending_ui_state = null;
        } else if (tel_tx_id !== client_tx_id) {
            CliSendUI(pending_ui_state, false);
        }
    } else if (tel_tx_id !== client_tx_id) {
        ui_state.msg_id = set_tx_id((ui_state.msg_id | MSG_ID_UI_FLAG) >>> 0, client_tx_id);
        CliSendUI(ui_state, false);
    }

    if (typeof render_dashboard === 'function') {
        render_dashboard();
    }
    return true;
}

// Procesa una trama binaria de estado/comandos de UI recibida desde el ESP32
function CliRecvUI(buffer) {
    if (!(buffer instanceof ArrayBuffer) || buffer.byteLength !== MSG_UI_BYTES) {
        return false;
    }

    const view = new DataView(buffer);
    const incoming_msg_id = view.getUint32(0, true);
    if (!is_ui_msg_id(incoming_msg_id)) {
        return false;
    }

    const incoming_tx_id = get_tx_id(incoming_msg_id);

    if (pending_ui_state !== null) {
        const pending_tx_id = get_tx_id(pending_ui_state.msg_id);
        if (incoming_tx_id < pending_tx_id) {
            return false;
        }
        if (incoming_tx_id === pending_tx_id) {
            pending_ui_state = null;
        }
    }

    if (incoming_tx_id === client_tx_id && pending_ui_state === null) {
        return true;
    }

    if (!parse_ui_binary(buffer)) {
        return false;
    }

    client_tx_id = incoming_tx_id;
    if (typeof ui_state.target_id === 'number' && isFinite(ui_state.target_id) &&
        ui_state.target_id >= 0 && ui_state.target_id <= 5) {
        selected_wp_index = ui_state.target_id;
    }

    if (typeof render_dashboard === 'function') {
        render_dashboard();
    }
    return true;
}

// Envía un ArrayBuffer por la característica BLE de escritura
async function send_ble_binary(payload) {
    if (!ble_connected || !ble_write_char) {
        return false;
    }
    try {
        if (typeof ble_write_char.writeValueWithoutResponse === 'function') {
            await ble_write_char.writeValueWithoutResponse(payload);
        } else {
            await ble_write_char.writeValue(payload);
        }
        return true;
    } catch (err) {
        console.warn('[BLE] Error enviando trama:', err);
        return false;
    }
}

// Serializa y envía el estado/comandos de UI del cliente hacia el ESP32
function CliSendUI(uiState, isNewUserChange = true) {
    const target_state = uiState || ui_state;
    const base_tx = isNewUserChange
        ? ((client_tx_id + 1) & TX_ID_MASK)
        : get_tx_id(target_state.msg_id);

    target_state.msg_id = set_tx_id((target_state.msg_id | MSG_ID_UI_FLAG) >>> 0, base_tx);
    target_state.millis = (tel_state.millis ?? target_state.millis ?? 0) >>> 0;
    target_state.unix_time = (tel_state.unix_time ?? target_state.unix_time ?? 0) >>> 0;

    if (target_state !== ui_state) {
        Object.assign(ui_state, target_state);
    }

    if (isNewUserChange) {
        pending_ui_state = clone_ui_state(ui_state);
    }

    const payload = encode_ui_binary(ui_state);
    if (typeof render_dashboard === 'function') {
        render_dashboard();
    }
    if (ble_connected && ble_write_char) {
        send_ble_binary(payload);
        return true;
    }
    return false;
}

// --- WEB BLUETOOTH CON EL ESP32 ---
function handle_ble_notification(event) {
    const dv = event?.target?.value;
    if (!dv || dv.byteLength === 0) return;

    const buffer = dv.buffer.slice(dv.byteOffset, dv.byteOffset + dv.byteLength);
    if (!CliRecvTel(buffer)) {
        CliRecvUI(buffer);
    }
}

function handle_ble_disconnected() {
    ble_connected = false;
    ble_server = null;
    ble_notify_char = null;
    ble_write_char = null;
    const led_el = document.getElementById('led');
    if (led_el) {
        led_el.style.background = '#dc2626';
        led_el.title = 'Disconnected';
    }
    if (typeof render_dashboard === 'function') {
        render_dashboard();
    }
}

async function connect_ble() {
    if (!navigator.bluetooth) {
        if (typeof update_ble_ui === 'function') {
            update_ble_ui('BLE: NO SUPP');
        }
        return;
    }

    const led_el = document.getElementById('led');

    try {
        if (typeof update_ble_ui === 'function') {
            update_ble_ui('BLE: SCAN...');
        }
        ble_device = await navigator.bluetooth.requestDevice({
            filters: [{ services: [BLE_SERVICE_UUID] }],
            optionalServices: [BLE_SERVICE_UUID]
        });

        ble_device.removeEventListener('gattserverdisconnected', handle_ble_disconnected);
        ble_device.addEventListener('gattserverdisconnected', handle_ble_disconnected);

        if (typeof update_ble_ui === 'function') {
            update_ble_ui('BLE: CONN...');
        }
        ble_server = await ble_device.gatt.connect();

        const service = await ble_server.getPrimaryService(BLE_SERVICE_UUID);
        ble_notify_char = await service.getCharacteristic(BLE_NOTIFY_UUID);
        ble_write_char = await service.getCharacteristic(BLE_WRITE_UUID);

        await ble_notify_char.startNotifications();
        ble_notify_char.removeEventListener('characteristicvaluechanged', handle_ble_notification);
        ble_notify_char.addEventListener('characteristicvaluechanged', handle_ble_notification);

        ble_connected = true;
        if (led_el) {
            led_el.style.background = '#16a34a';
            led_el.title = 'Online';
        }
        if (typeof render_dashboard === 'function') {
            render_dashboard();
        }
    } catch (err) {
        ble_connected = false;
        if (led_el) {
            led_el.style.background = '#dc2626';
            led_el.title = 'Disconnected';
        }
        if (typeof render_dashboard === 'function') {
            render_dashboard();
        }
        console.warn('[BLE] Error conectando:', err);
    }
}

async function disconnect_ble() {
    try {
        if (ble_notify_char) {
            await ble_notify_char.stopNotifications().catch(() => {});
            ble_notify_char.removeEventListener('characteristicvaluechanged', handle_ble_notification);
        }
        if (ble_device && ble_device.gatt && ble_device.gatt.connected) {
            ble_device.gatt.disconnect();
        }
    } catch (err) {
        console.warn('[BLE] Error desconectando:', err);
    } finally {
        handle_ble_disconnected();
    }
}

async function toggle_ble_connection() {
    if (ble_connected) {
        await disconnect_ble();
    } else {
        await connect_ble();
    }
}