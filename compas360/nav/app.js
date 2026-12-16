let active_view = 'main'; // 'main' | 'map' | 'wayp' | 'wind' | 'time'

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

// Variable auxiliar local de orientación del móvil
let live_aliade_deg = null;

const theme_menu          = document.getElementById('theme_menu');
const led                 = document.getElementById('led');
const ble_status_text_el  = document.getElementById('ble_status_text');
const btn_ble_connect_el  = document.getElementById('btn_ble_connect');
const race_line_status_text_el = document.getElementById('race_line_status_text');

// Referencias de líneas de widgets (en snake_case según campos de MsgTelemetry y MsgUI)
const line_lat_el         = document.getElementById('line_lat');
const line_lon_el         = document.getElementById('line_lon');
const line_target_id_el   = document.getElementById('line_target_id');
const line_target_nav_el  = document.getElementById('line_target_nav');
const line_awa_el         = document.getElementById('line_awa');
const line_aws_el         = document.getElementById('line_aws');
const line_unix_time_el   = document.getElementById('line_unix_time');
const line_secs_start_el  = document.getElementById('line_secs_start');
const line_cog_el         = document.getElementById('line_cog');
const line_aliade_el      = document.getElementById('line_aliade');
const line_roll_el        = document.getElementById('line_roll');
const line_pitch_el       = document.getElementById('line_pitch');
const line_sog_el         = document.getElementById('line_sog');
const line_vmg_el         = document.getElementById('line_vmg');
const line_aliade_live_el = document.getElementById('line_aliade_live');
const line_heading_el     = document.getElementById('line_heading');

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

function toggle_theme_menu(event) {
    event.stopPropagation();
    if (theme_menu) theme_menu.classList.toggle('open');
}

document.addEventListener('click', (event) => {
    if (theme_menu && !theme_menu.contains(event.target)) {
        theme_menu.classList.remove('open');
    }
});

function set_theme(mode) {
    document.body.className = mode + '_mode';
    document.querySelectorAll('.theme_btn').forEach(btn => btn.classList.remove('selected'));
    const active_btn = document.getElementById('btn_' + mode);
    if (active_btn) active_btn.classList.add('selected');
    localStorage.setItem('isha_theme', mode);
    if (theme_menu) theme_menu.classList.remove('open');
    if (active_view === 'map') {
        render_map_canvas();
    }
}

const saved_theme = localStorage.getItem('isha_theme');
if (saved_theme) {
    set_theme(saved_theme);
}

// Control de vistas tipo toggle según fila
function toggle_view(target_view) {
    const prev_view = active_view;
    active_view = (active_view === target_view) ? 'main' : target_view;

    if (active_view === 'wayp' && prev_view !== 'wayp') {
        wayp_panel_opened = true;
        const target_idx = (typeof ui_state.target_id === 'number' && isFinite(ui_state.target_id) &&
            ui_state.target_id >= 0 && ui_state.target_id <= 5)
            ? Math.floor(ui_state.target_id)
            : 0;
        load_waypoint_into_editor(target_idx, true);
    } else if (active_view !== 'wayp') {
        wayp_panel_opened = false;
    }

    if (active_view === 'map') {
        map_view_state.user_panned = false;
    }

    render_view_state();
}

function render_view_state() {
    const all_widgets    = document.querySelectorAll('#dashboard_grid .widget_card');
    const toggle_widgets = document.querySelectorAll('#dashboard_grid .toggle_card');
    const sub_panels     = document.querySelectorAll('.sub_panel');

    toggle_widgets.forEach(w => w.classList.remove('active'));
    sub_panels.forEach(p => p.classList.remove('active'));
    all_widgets.forEach(w => w.classList.remove('hidden'));

    if (active_view === 'main') {
        return;
    }

    if (active_view === 'map') {
        document.getElementById('widget_pos').classList.add('active');
        document.getElementById('panel_map').classList.add('active');
        all_widgets.forEach(w => {
            if (Number(w.dataset.row) >= 2) w.classList.add('hidden');
        });
        requestAnimationFrame(() => {
            if (leaflet_map) {
                leaflet_map.invalidateSize({ animate: false });
            }
            render_map_canvas();
        });
    } else if (active_view === 'wayp') {
        document.getElementById('widget_wayp').classList.add('active');
        document.getElementById('panel_wayp').classList.add('active');
        render_waypoints_panel();
        all_widgets.forEach(w => {
            if (Number(w.dataset.row) >= 2) w.classList.add('hidden');
        });
    } else if (active_view === 'wind') {
        document.getElementById('widget_wind').classList.add('active');
        document.getElementById('panel_wind').classList.add('active');
        all_widgets.forEach(w => {
            if (Number(w.dataset.row) >= 3) w.classList.add('hidden');
        });
    } else if (active_view === 'time') {
        document.getElementById('widget_time').classList.add('active');
        document.getElementById('panel_time').classList.add('active');
        all_widgets.forEach(w => {
            if (Number(w.dataset.row) >= 3) w.classList.add('hidden');
        });
    }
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

    render_dashboard();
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

    render_dashboard();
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
    render_dashboard();
    if (ble_connected && ble_write_char) {
        send_ble_binary(payload);
        return true;
    }
    return false;
}

function update_ble_ui(state_label = null) {
    if (ble_status_text_el) {
        if (state_label) {
            ble_status_text_el.textContent = state_label;
        } else if (ble_connected) {
            ble_status_text_el.textContent = 'BLE: OK';
        } else {
            ble_status_text_el.textContent = 'BLE: OFF';
        }
    }
    if (btn_ble_connect_el) {
        btn_ble_connect_el.textContent = ble_connected ? 'Disconnect' : 'Connect BLE';
    }
}

function render_dashboard() {
    update_ble_ui();

    if (race_line_status_text_el) {
        race_line_status_text_el.innerHTML = format_line(client_tx_id, 'STATUS');
    }

    // Fila 1: Posición (lat, lon) & Target (marcación/distancia al waypoint activo)
    line_lat_el.innerHTML = format_line(tel_state.lat, 'LAT');
    line_lon_el.innerHTML = format_line(tel_state.lon, 'LON');
    format_target_lines(ui_state.target_id);

    // Fila 2: Viento (TWA/TWS con diferencia respecto a AWA/AWS si hay telemetría) & Tiempo/Salida
    const effective_unix_time = tel_state.unix_time || ui_state.unix_time || null;

    line_awa_el.innerHTML        = format_line(ui_state.twa, 'TWA', tel_state.awa);
    line_aws_el.innerHTML        = format_line(ui_state.tws, 'TWS', tel_state.aws);
    line_unix_time_el.innerHTML  = format_line(effective_unix_time, 'UNIX_TIME');
    line_secs_start_el.innerHTML = format_line(ui_state.secs_start, 'SECS_START');

    // Fila 3: COG / Alidada fijada (aliade) & Roll / Pitch (mostrados como HEEL / TRIM)
    line_cog_el.innerHTML    = format_line(tel_state.cog, 'COG');
    line_aliade_el.innerHTML = format_line(ui_state.aliade, 'ALIADE', tel_state.cog);
    line_roll_el.innerHTML   = format_line(tel_state.roll, 'ROLL');
    line_pitch_el.innerHTML  = format_line(tel_state.pitch, 'PITCH');

    // Fila 4: SOG / VMG & Alidada viva del móvil / Heading del barco
    line_sog_el.innerHTML         = format_line(tel_state.sog, 'SOG');
    line_vmg_el.innerHTML         = format_line(null, 'VMG');
    line_aliade_live_el.innerHTML = format_line(live_aliade_deg !== null ? deg0_2_deg2(live_aliade_deg) : null, 'ALIADE_LIVE');
    line_heading_el.innerHTML     = format_line(tel_state.heading, 'HEADING');

    if (active_view === 'wayp') {
        render_waypoints_panel();
    }
    if (active_view === 'map') {
        render_map_canvas();
    }
}

init_map_canvas_interactions();
on_beaufort_change();
update_live_twa_readout();
load_stored_wind_samples();
render_dashboard();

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
    if (led) {
        led.style.background = '#dc2626';
        led.title = 'Disconnected';
    }
    render_dashboard();
}

async function connect_ble() {
    if (!navigator.bluetooth) {
        update_ble_ui('BLE: NO SUPP');
        return;
    }

    try {
        update_ble_ui('BLE: SCAN...');
        ble_device = await navigator.bluetooth.requestDevice({
            filters: [{ services: [BLE_SERVICE_UUID] }],
            optionalServices: [BLE_SERVICE_UUID]
        });

        ble_device.removeEventListener('gattserverdisconnected', handle_ble_disconnected);
        ble_device.addEventListener('gattserverdisconnected', handle_ble_disconnected);

        update_ble_ui('BLE: CONN...');
        ble_server = await ble_device.gatt.connect();

        const service = await ble_server.getPrimaryService(BLE_SERVICE_UUID);
        ble_notify_char = await service.getCharacteristic(BLE_NOTIFY_UUID);
        ble_write_char = await service.getCharacteristic(BLE_WRITE_UUID);

        await ble_notify_char.startNotifications();
        ble_notify_char.removeEventListener('characteristicvaluechanged', handle_ble_notification);
        ble_notify_char.addEventListener('characteristicvaluechanged', handle_ble_notification);

        ble_connected = true;
        if (led) {
            led.style.background = '#16a34a';
            led.title = 'Online';
        }
        render_dashboard();
    } catch (err) {
        ble_connected = false;
        if (led) {
            led.style.background = '#dc2626';
            led.title = 'Disconnected';
        }
        render_dashboard();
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

// --- SENSOR DE ORIENTACIÓN DEL MÓVIL (SOLO RUMBO ABSOLUTO / NORTE MAGNÉTICO) ---
function handle_orientation(event, is_abs_listener = false) {
    if (!event) return;

    const has_ios_compass =
        typeof event.webkitCompassHeading === 'number' && isFinite(event.webkitCompassHeading);
    const is_android_absolute =
        is_abs_listener === true || event.absolute === true;

    // Descarta cualquier lectura que no esté referenciada al norte magnético real
    if (!has_ios_compass && !is_android_absolute) {
        return;
    }

    let heading = null;
    if (has_ios_compass) {
        heading = event.webkitCompassHeading;
    } else if (typeof event.alpha === 'number' && isFinite(event.alpha)) {
        heading = 360 - event.alpha;
    }

    if (heading !== null) {
        const norm = abs_deg0(heading);
        if (live_aliade_deg !== norm) {
            live_aliade_deg = norm;
            if (line_aliade_live_el) {
                line_aliade_live_el.innerHTML = format_line(deg0_2_deg2(live_aliade_deg), 'ALIADE_LIVE');
            }
            update_live_twa_readout();
            render_dashboard();
        }
    }
}

function handle_std_orientation(event) {
    handle_orientation(event, false);
}

function handle_abs_orientation(event) {
    handle_orientation(event, true);
}

async function init_compass_sensor() {
    if (typeof window.DeviceOrientationEvent === 'undefined') {
        return false;
    }

    if (typeof DeviceOrientationEvent.requestPermission === 'function') {
        try {
            const permission_state = await DeviceOrientationEvent.requestPermission();
            if (permission_state !== 'granted') {
                return false;
            }
        } catch (err) {
            return false;
        }
    }

    window.removeEventListener('deviceorientation', handle_std_orientation, true);
    window.removeEventListener('deviceorientationabsolute', handle_abs_orientation, true);

    if ('ondeviceorientationabsolute' in window) {
        window.addEventListener('deviceorientationabsolute', handle_abs_orientation, true);
    }
    window.addEventListener('deviceorientation', handle_std_orientation, true);

    return true;
}

init_compass_sensor();