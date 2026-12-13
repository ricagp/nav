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

const WAYPOINT_NAMES = [
    'Port',
    'Cometee',
    'Pin',
    'Winward',
    'Gate',
    'Aux'
];

const MAX_WIND_SAMPLES = 20;
const WIND_SAMPLES_STORAGE_KEY = 'isha_wind_samples_v1';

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

// Variables auxiliares locales de interfaz
let selected_wp_index = 0;
let live_aliade_deg   = null;
let wind_samples      = [];

// Estado local del panel de waypoints (alidada y triangulación)
let wayp_panel_opened = false;
const brg_state = {
    1: { locked: false, deg: null, lat_e7: null, lon_e7: null },
    2: { locked: false, deg: null, lat_e7: null, lon_e7: null }
};

// Estado del plóter en canvas (#map-canvas) y mapa de fondo Leaflet (#leaflet-map)
const map_view_state = {
    center_lat_e7: null,
    center_lon_e7: null,
    zoom: 3.3,
    min_zoom: 0.4,
    max_zoom: 25,
    user_panned: false,
    dragging: false,
    last_x: 0,
    last_y: 0,
    pinch_dist: null
};

const leaflet_map_el = document.getElementById('leaflet-map');
let leaflet_map = null;
let leaflet_synced_from_canvas = false;
let leaflet_last_auto_lat_e7 = null;
let leaflet_last_auto_lon_e7 = null;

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

// Referencias del panel de waypoints
const wp_selected_name_el = document.getElementById('wp_selected_name');
const wp_lat_deg_el       = document.getElementById('wp_lat_deg');
const wp_lat_min_el       = document.getElementById('wp_lat_min');
const wp_lon_deg_el       = document.getElementById('wp_lon_deg');
const wp_lon_min_el       = document.getElementById('wp_lon_min');
const wp_brg1_val_el      = document.getElementById('wp_brg1_val');
const wp_brg1_fix_el      = document.getElementById('wp_brg1_fix');
const btn_lock_brg1_el    = document.getElementById('btn_lock_brg1');
const wp_dist_m_el        = document.getElementById('wp_dist_m');
const wp_brg2_val_el      = document.getElementById('wp_brg2_val');
const wp_brg2_fix_el      = document.getElementById('wp_brg2_fix');
const btn_lock_brg2_el    = document.getElementById('btn_lock_brg2');
const wp_brg2_dist_val_el = document.getElementById('wp_brg2_dist_val');

const BEAUFORT_RANGES = {
    1:  { min: 0.0,  max: 4.0 },
    2:  { min: 4.0,  max: 7.0 },
    3:  { min: 7.0,  max: 11.0 },
    4:  { min: 11.0, max: 16.0 },
    5:  { min: 16.0, max: 21.0 },
    6:  { min: 21.0, max: 27.0 },
    7:  { min: 27.0, max: 33.0 },
    8:  { min: 33.0, max: 40.0 },
    9:  { min: 40.0, max: 47.0 },
    10: { min: 47.0, max: 55.0 },
    11: { min: 55.0, max: 63.0 },
    12: { min: 63.0, max: 80.0 }
};

const select_beaufort_el    = document.getElementById('select_beaufort');
const slider_aws_el         = document.getElementById('slider_aws');
const slider_min_label_el   = document.getElementById('slider_min_label');
const slider_max_label_el   = document.getElementById('slider_max_label');
const slider_aws_readout_el = document.getElementById('slider_aws_readout');
const live_twa_readout_el   = document.getElementById('live_twa_readout') || document.getElementById('live_awa_readout');
const wind_samples_tbody_el = document.getElementById('wind_samples_tbody');

const map_canvas_el = document.getElementById('map-canvas');
const map_ctx       = map_canvas_el ? map_canvas_el.getContext('2d') : null;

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

function normalize_deg_0_359(deg) {
    return ((Math.round(deg) % 360) + 360) % 360;
}

function signed_deg_diff(a_deg, b_deg) {
    let diff = Math.round(a_deg - b_deg);
    while (diff > 180) diff -= 360;
    while (diff < -180) diff += 360;
    return diff;
}

function get_waypoint_name(index) {
    const idx = (typeof index === 'number' && isFinite(index)) ? Math.floor(index) : 0;
    return WAYPOINT_NAMES[idx] || `WP${idx}`;
}

function get_waypoint_pair(index) {
    const idx = (typeof index === 'number' && isFinite(index)) ? Math.floor(index) : 0;
    return {
        lat: ui_state[`wp${idx}_lat`] ?? 0,
        lon: ui_state[`wp${idx}_lon`] ?? 0
    };
}

// --- PLÓTER EN CANVAS + MAPA DE FONDO LEAFLET ---
const METERS_PER_NM = 1852;
const BASE_PX_PER_NM = 90;

function has_valid_e7_coords(lat_e7, lon_e7) {
    return typeof lat_e7 === 'number' && typeof lon_e7 === 'number' &&
        isFinite(lat_e7) && isFinite(lon_e7) && !(lat_e7 === 0 && lon_e7 === 0);
}

function get_configured_waypoints() {
    const list = [];
    for (let i = 0; i < 6; i++) {
        const pair = get_waypoint_pair(i);
        if (has_valid_e7_coords(pair.lat, pair.lon)) {
            list.push({
                index: i,
                name: get_waypoint_name(i),
                lat_e7: pair.lat,
                lon_e7: pair.lon,
                is_target: i === ui_state.target_id
            });
        }
    }
    return list;
}

function ensure_map_center() {
    const has_boat = has_valid_e7_coords(tel_state.lat, tel_state.lon);
    if (has_boat && !map_view_state.user_panned) {
        map_view_state.center_lat_e7 = tel_state.lat;
        map_view_state.center_lon_e7 = tel_state.lon;
        return;
    }

    if (!has_valid_e7_coords(map_view_state.center_lat_e7, map_view_state.center_lon_e7)) {
        if (has_boat) {
            map_view_state.center_lat_e7 = tel_state.lat;
            map_view_state.center_lon_e7 = tel_state.lon;
        } else {
            const wps = get_configured_waypoints();
            if (wps.length > 0) {
                const target = wps.find(w => w.is_target) || wps[0];
                map_view_state.center_lat_e7 = target.lat_e7;
                map_view_state.center_lon_e7 = target.lon_e7;
            } else {
                // Fallback neutral en el mar de Alborán / Málaga
                map_view_state.center_lat_e7 = 367227167;
                map_view_state.center_lon_e7 = -43632000;
            }
        }
    }
}

function get_meters_per_deg(lat_deg) {
    const lat_rad = (lat_deg * Math.PI) / 180;
    const m_per_deg_lat = 111132.92 - 559.82 * Math.cos(2 * lat_rad) + 1.175 * Math.cos(4 * lat_rad);
    const m_per_deg_lon = 111412.84 * Math.cos(lat_rad) - 93.5 * Math.cos(3 * lat_rad);
    return {
        m_per_deg_lat,
        m_per_deg_lon: Math.max(1, Math.abs(m_per_deg_lon))
    };
}

function zoom_factor_to_leaflet_zoom(zoom_factor) {
    // zoom = 3.3 corresponde aproximadamente a nivel náutico/costero ~15
    const raw = 15 + Math.log2(Math.max(0.05, zoom_factor / 3.3));
    return Math.max(2, Math.min(18, Math.round(raw)));
}

function leaflet_zoom_to_zoom_factor(leaflet_z) {
    return Math.max(
        map_view_state.min_zoom,
        Math.min(map_view_state.max_zoom, 3.3 * Math.pow(2, leaflet_z - 15))
    );
}

function init_leaflet_background_map() {
    if (!leaflet_map_el || typeof window.L === 'undefined' || leaflet_map) {
        return;
    }

    ensure_map_center();
    const start_lat = map_view_state.center_lat_e7 / 10000000;
    const start_lon = map_view_state.center_lon_e7 / 10000000;
    const start_z = zoom_factor_to_leaflet_zoom(map_view_state.zoom);

    leaflet_map = L.map('leaflet-map', {
        zoomControl: false,
        attributionControl: false
    }).setView([start_lat, start_lon], start_z);

    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19
    }).addTo(leaflet_map);

    L.tileLayer('https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png', {
        maxZoom: 18
    }).addTo(leaflet_map);

    leaflet_map.on('moveend zoomend', () => {
        if (!leaflet_map || leaflet_synced_from_canvas || active_view !== 'map') return;
        const c = leaflet_map.getCenter();
        const z = leaflet_map.getZoom();
        const next_lat_e7 = Math.round(c.lat * 10000000);
        const next_lon_e7 = Math.round(c.lng * 10000000);
        const next_zoom = leaflet_zoom_to_zoom_factor(z);

        const moved = Math.abs(next_lat_e7 - (map_view_state.center_lat_e7 || 0)) > 50 ||
            Math.abs(next_lon_e7 - (map_view_state.center_lon_e7 || 0)) > 50 ||
            Math.abs(next_zoom - map_view_state.zoom) > 0.01;

        if (moved) {
            map_view_state.center_lat_e7 = next_lat_e7;
            map_view_state.center_lon_e7 = next_lon_e7;
            map_view_state.zoom = next_zoom;
            map_view_state.user_panned = true;
            render_map_canvas();
        }
    });
}

function sync_leaflet_with_canvas_view(width_px, height_px) {
    if (!leaflet_map || typeof window.L === 'undefined') return;

    const c_lat = map_view_state.center_lat_e7 / 10000000;
    const c_lon = map_view_state.center_lon_e7 / 10000000;
    const px_per_nm = BASE_PX_PER_NM * map_view_state.zoom;
    const { m_per_deg_lat, m_per_deg_lon } = get_meters_per_deg(c_lat);

    // Elegir nivel de zoom entero de Leaflet cuya escala en m/px sea cercana a la escala del canvas
    const canvas_m_per_px = METERS_PER_NM / Math.max(1, px_per_nm);
    const meters_per_px_z0 = 156543.03392 * Math.cos((c_lat * Math.PI) / 180);
    let best_z = 15;
    let best_diff = Infinity;
    for (let z = 2; z <= 18; z++) {
        const z_m_per_px = meters_per_px_z0 / Math.pow(2, z);
        const diff = Math.abs(Math.log(z_m_per_px / canvas_m_per_px));
        if (diff < best_diff) {
            best_diff = diff;
            best_z = z;
        }
    }

    const cur_center = leaflet_map.getCenter();
    const cur_z = leaflet_map.getZoom();
    const center_changed = Math.abs(cur_center.lat - c_lat) > 1e-7 || Math.abs(cur_center.lng - c_lon) > 1e-7;
    const zoom_changed = cur_z !== best_z;

    if (center_changed || zoom_changed) {
        leaflet_synced_from_canvas = true;
        leaflet_map.setView([c_lat, c_lon], best_z, { animate: false });
        setTimeout(() => {
            leaflet_synced_from_canvas = false;
        }, 0);
    }

    // Si el nivel de zoom entero de Leaflet difiere ligeramente de px_per_nm, escalar el tile-pane
    // alrededor del centro para mantener el fondo geográfico alineado con las coordenadas del canvas
    const actual_m_per_px = meters_per_px_z0 / Math.pow(2, leaflet_map.getZoom());
    const tile_scale = actual_m_per_px / canvas_m_per_px;
    const tile_pane = leaflet_map.getPane('tilePane');
    if (tile_pane) {
        if (Math.abs(tile_scale - 1) > 0.005) {
            const cx = width_px * 0.5;
            const cy = height_px * 0.5;
            const map_size = leaflet_map.getSize();
            const origin_x = cx - (map_size.x * 0.5);
            const origin_y = cy - (map_size.y * 0.5);
            tile_pane.style.transformOrigin = `${map_size.x * 0.5 + origin_x}px ${map_size.y * 0.5 + origin_y}px`;
            tile_pane.style.transform = `scale(${tile_scale.toFixed(4)})`;
        } else {
            tile_pane.style.transformOrigin = '';
            tile_pane.style.transform = '';
        }
    }

    void m_per_deg_lat;
    void m_per_deg_lon;
}

function e7_to_canvas_xy(lat_e7, lon_e7, width_px, height_px) {
    const c_lat = map_view_state.center_lat_e7 / 10000000;
    const c_lon = map_view_state.center_lon_e7 / 10000000;
    const { m_per_deg_lat, m_per_deg_lon } = get_meters_per_deg(c_lat);

    const d_lat_deg = (lat_e7 / 10000000) - c_lat;
    const d_lon_deg = (lon_e7 / 10000000) - c_lon;

    const north_nm = (d_lat_deg * m_per_deg_lat) / METERS_PER_NM;
    const east_nm  = (d_lon_deg * m_per_deg_lon) / METERS_PER_NM;

    const px_per_nm = BASE_PX_PER_NM * map_view_state.zoom;
    return {
        x: (width_px * 0.5) + (east_nm * px_per_nm),
        y: (height_px * 0.5) - (north_nm * px_per_nm)
    };
}

function canvas_xy_to_e7(x_px, y_px, width_px, height_px) {
    const c_lat = map_view_state.center_lat_e7 / 10000000;
    const c_lon = map_view_state.center_lon_e7 / 10000000;
    const { m_per_deg_lat, m_per_deg_lon } = get_meters_per_deg(c_lat);

    const px_per_nm = BASE_PX_PER_NM * map_view_state.zoom;
    const east_nm  = (x_px - width_px * 0.5) / px_per_nm;
    const north_nm = (height_px * 0.5 - y_px) / px_per_nm;

    const lat_deg = c_lat + (north_nm * METERS_PER_NM) / m_per_deg_lat;
    const lon_deg = c_lon + (east_nm * METERS_PER_NM) / m_per_deg_lon;

    return {
        lat_e7: Math.round(lat_deg * 10000000),
        lon_e7: Math.round(lon_deg * 10000000)
    };
}

function format_deg_min_axis(deg_val, is_lat) {
    const hemi = is_lat ? (deg_val >= 0 ? 'N' : 'S') : (deg_val >= 0 ? 'E' : 'W');
    const abs_deg = Math.abs(deg_val);
    let whole_deg = Math.floor(abs_deg);
    let tenths = Math.round((abs_deg - whole_deg) * 600);
    if (tenths >= 600) {
        tenths = 0;
        whole_deg += 1;
    }
    const deg_str = is_lat ? String(whole_deg) : String(whole_deg).padStart(3, '0');
    const min_str = String(Math.floor(tenths / 10)).padStart(2, '0') + '.' + (tenths % 10);
    return `${deg_str}°${min_str}'${hemi}`;
}

function choose_grid_step_deg(m_per_deg, px_per_nm, min_px_spacing = 68) {
    const deg_per_nm = METERS_PER_NM / m_per_deg;
    const px_per_deg = deg_per_nm * px_per_nm;
    const candidates_min = [0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60];
    for (const mins of candidates_min) {
        const step_deg = mins / 60;
        if (step_deg * px_per_deg >= min_px_spacing) {
            return step_deg;
        }
    }
    return 1;
}

function choose_ring_step_nm(px_per_nm, min_px_spacing = 64) {
    const steps_nm = [0.02, 0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 25];
    for (const step of steps_nm) {
        if (step * px_per_nm >= min_px_spacing) {
            return step;
        }
    }
    return 25;
}

function get_map_palette() {
    const styles = getComputedStyle(document.body);
    return {
        bg: styles.getPropertyValue('--map-bg').trim() || '#f8fafc',
        grid: styles.getPropertyValue('--map-grid').trim() || 'rgba(15, 23, 42, 0.14)',
        ring: styles.getPropertyValue('--map-ring').trim() || 'rgba(2, 132, 199, 0.35)',
        boat: styles.getPropertyValue('--map-boat').trim() || '#0f172a',
        wp: styles.getPropertyValue('--map-wp').trim() || '#0284c7',
        text: styles.getPropertyValue('--text-color').trim() || '#0f172a',
        muted: styles.getPropertyValue('--text-muted').trim() || '#475569'
    };
}

function get_boat_heading_deg() {
    if (typeof tel_state.heading === 'number' && isFinite(tel_state.heading)) {
        return normalize_deg_0_359(tel_state.heading / 100);
    }
    if (typeof tel_state.cog === 'number' && isFinite(tel_state.cog)) {
        return normalize_deg_0_359(tel_state.cog / 100);
    }
    if (typeof live_aliade_deg === 'number' && isFinite(live_aliade_deg)) {
        return normalize_deg_0_359(live_aliade_deg);
    }
    return 0;
}

function render_map_canvas() {
    if (!map_canvas_el || !map_ctx) return;
    if (active_view !== 'map') return;

    const rect = map_canvas_el.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width));
    const height = Math.max(1, Math.floor(rect.height));
    const dpr = window.devicePixelRatio || 1;

    const target_w = Math.floor(width * dpr);
    const target_h = Math.floor(height * dpr);
    if (map_canvas_el.width !== target_w || map_canvas_el.height !== target_h) {
        map_canvas_el.width = target_w;
        map_canvas_el.height = target_h;
    }

    ensure_map_center();
    init_leaflet_background_map();
    if (leaflet_map) {
        leaflet_map.invalidateSize({ animate: false });
        sync_leaflet_with_canvas_view(width, height);
    }

    const palette = get_map_palette();
    const has_leaflet = Boolean(leaflet_map && typeof window.L !== 'undefined');
    const px_per_nm = BASE_PX_PER_NM * map_view_state.zoom;
    const c_lat = map_view_state.center_lat_e7 / 10000000;
    const c_lon = map_view_state.center_lon_e7 / 10000000;
    const { m_per_deg_lat, m_per_deg_lon } = get_meters_per_deg(c_lat);

    const ctx = map_ctx;
    ctx.save();
    ctx.scale(dpr, dpr);

    // 1. Limpiar canvas: transparente si Leaflet está activo de fondo, o color sólido si no hay Leaflet
    ctx.clearRect(0, 0, width, height);
    if (!has_leaflet) {
        ctx.fillStyle = palette.bg;
        ctx.fillRect(0, 0, width, height);
    }

    // 2. Retícula geográfica (paralelos y meridianos)
    const top_left = canvas_xy_to_e7(0, 0, width, height);
    const bot_right = canvas_xy_to_e7(width, height, width, height);

    const min_lat = Math.min(top_left.lat_e7, bot_right.lat_e7) / 10000000;
    const max_lat = Math.max(top_left.lat_e7, bot_right.lat_e7) / 10000000;
    const min_lon = Math.min(top_left.lon_e7, bot_right.lon_e7) / 10000000;
    const max_lon = Math.max(top_left.lon_e7, bot_right.lon_e7) / 10000000;

    const lat_step = choose_grid_step_deg(m_per_deg_lat, px_per_nm, 72);
    const lon_step = choose_grid_step_deg(m_per_deg_lon, px_per_nm, 76);

    ctx.strokeStyle = palette.grid;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.font = '600 10px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillStyle = palette.muted;

    const first_lat = Math.floor(min_lat / lat_step) * lat_step;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    for (let lat_d = first_lat; lat_d <= max_lat + lat_step; lat_d += lat_step) {
        const pt = e7_to_canvas_xy(Math.round(lat_d * 10000000), map_view_state.center_lon_e7, width, height);
        if (pt.y >= 16 && pt.y <= height - 8) {
            ctx.beginPath();
            ctx.moveTo(0, pt.y);
            ctx.lineTo(width, pt.y);
            ctx.stroke();
            ctx.fillText(format_deg_min_axis(lat_d, true), 6, pt.y - 2);
        }
    }

    const first_lon = Math.floor(min_lon / lon_step) * lon_step;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let lon_d = first_lon; lon_d <= max_lon + lon_step; lon_d += lon_step) {
        const pt = e7_to_canvas_xy(map_view_state.center_lat_e7, Math.round(lon_d * 10000000), width, height);
        if (pt.x >= 28 && pt.x <= width - 28) {
            ctx.beginPath();
            ctx.moveTo(pt.x, 0);
            ctx.lineTo(pt.x, height);
            ctx.stroke();
            ctx.fillText(format_deg_min_axis(lon_d, false), pt.x, 4);
        }
    }
    ctx.setLineDash([]);

    // 3. Anillos concéntricos de distancia centrados en el barco (o en el centro del mapa si no hay fix)
    const has_boat = has_valid_e7_coords(tel_state.lat, tel_state.lon);
    const ring_origin = has_boat
        ? e7_to_canvas_xy(tel_state.lat, tel_state.lon, width, height)
        : { x: width * 0.5, y: height * 0.5 };

    const ring_step_nm = choose_ring_step_nm(px_per_nm, 64);
    const max_radius_px = Math.hypot(width, height);
    const max_rings = Math.min(20, Math.ceil(max_radius_px / (ring_step_nm * px_per_nm)));

    ctx.strokeStyle = palette.ring;
    ctx.lineWidth = 1.25;
    ctx.fillStyle = palette.wp;
    ctx.font = '700 11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';

    for (let r_idx = 1; r_idx <= max_rings; r_idx++) {
        const dist_nm = Number((r_idx * ring_step_nm).toFixed(3));
        const radius_px = dist_nm * px_per_nm;
        ctx.beginPath();
        ctx.arc(ring_origin.x, ring_origin.y, radius_px, 0, Math.PI * 2);
        ctx.stroke();

        const label_x = ring_origin.x + radius_px * 0.7071 + 4;
        const label_y = ring_origin.y - radius_px * 0.7071 - 2;
        if (label_x > 8 && label_x < width - 48 && label_y > 14 && label_y < height - 8) {
            const label_txt = dist_nm < 1 ? `${dist_nm.toFixed(1)} NM` : `${dist_nm} NM`;
            ctx.fillText(label_txt, label_x, label_y);
        }
    }

    // 4. Indicador discreto de Norte en esquina superior derecha
    ctx.fillStyle = palette.text;
    ctx.font = '800 12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillText('N ↑', width - 10, 6);

    // 5. Waypoints configurados
    const waypoints = get_configured_waypoints();
    waypoints.forEach((wp) => {
        const pt = e7_to_canvas_xy(wp.lat_e7, wp.lon_e7, width, height);
        const radius = wp.is_target ? 8 : 6;

        if (wp.is_target) {
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, radius + 4, 0, Math.PI * 2);
            ctx.strokeStyle = palette.wp;
            ctx.lineWidth = 1.5;
            ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = palette.wp;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = palette.bg;
        ctx.stroke();

        ctx.fillStyle = palette.text;
        ctx.font = wp.is_target
            ? '800 12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
            : '700 11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(`WP${wp.index} ${wp.name}`, pt.x + radius + 5, pt.y);
    });

    // 6. Barco (posición y proa/rumbo)
    if (has_boat) {
        const boat_pt = e7_to_canvas_xy(tel_state.lat, tel_state.lon, width, height);
        const heading_rad = (get_boat_heading_deg() * Math.PI) / 180;

        ctx.save();
        ctx.translate(boat_pt.x, boat_pt.y);
        ctx.rotate(heading_rad);

        ctx.beginPath();
        ctx.moveTo(0, -14);
        ctx.lineTo(10, 11);
        ctx.lineTo(0, 6);
        ctx.lineTo(-10, 11);
        ctx.closePath();

        ctx.fillStyle = palette.boat;
        ctx.fill();
        ctx.lineWidth = 1.75;
        ctx.strokeStyle = palette.bg;
        ctx.stroke();

        ctx.restore();
    }

    ctx.restore();

    void leaflet_last_auto_lat_e7;
    void leaflet_last_auto_lon_e7;
}

function init_map_canvas_interactions() {
    if (!map_canvas_el) return;

    map_canvas_el.addEventListener('pointerdown', (e) => {
        if (active_view !== 'map') return;
        map_view_state.dragging = true;
        map_view_state.user_panned = true;
        map_view_state.last_x = e.clientX;
        map_view_state.last_y = e.clientY;
        map_canvas_el.classList.add('is-dragging');
        if (typeof map_canvas_el.setPointerCapture === 'function') {
            try { map_canvas_el.setPointerCapture(e.pointerId); } catch (err) {}
        }
    });

    map_canvas_el.addEventListener('pointermove', (e) => {
        if (!map_view_state.dragging || active_view !== 'map') return;
        ensure_map_center();

        const dx_px = e.clientX - map_view_state.last_x;
        const dy_px = e.clientY - map_view_state.last_y;
        map_view_state.last_x = e.clientX;
        map_view_state.last_y = e.clientY;

        const c_lat = map_view_state.center_lat_e7 / 10000000;
        const c_lon = map_view_state.center_lon_e7 / 10000000;
        const { m_per_deg_lat, m_per_deg_lon } = get_meters_per_deg(c_lat);
        const px_per_nm = BASE_PX_PER_NM * map_view_state.zoom;

        const east_nm = -dx_px / px_per_nm;
        const north_nm = dy_px / px_per_nm;

        const new_lat = c_lat + (north_nm * METERS_PER_NM) / m_per_deg_lat;
        const new_lon = c_lon + (east_nm * METERS_PER_NM) / m_per_deg_lon;

        map_view_state.center_lat_e7 = Math.round(new_lat * 10000000);
        map_view_state.center_lon_e7 = Math.round(new_lon * 10000000);
        render_map_canvas();
    });

    const end_drag = (e) => {
        if (!map_view_state.dragging) return;
        map_view_state.dragging = false;
        map_canvas_el.classList.remove('is-dragging');
        if (e && typeof map_canvas_el.releasePointerCapture === 'function') {
            try { map_canvas_el.releasePointerCapture(e.pointerId); } catch (err) {}
        }
    };

    map_canvas_el.addEventListener('pointerup', end_drag);
    map_canvas_el.addEventListener('pointercancel', end_drag);

    map_canvas_el.addEventListener('wheel', (e) => {
        if (active_view !== 'map') return;
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.15 : 0.87;
        map_view_state.zoom = Math.max(
            map_view_state.min_zoom,
            Math.min(map_view_state.max_zoom, map_view_state.zoom * factor)
        );
        render_map_canvas();
    }, { passive: false });

    map_canvas_el.addEventListener('touchstart', (e) => {
        if (active_view !== 'map') return;
        if (e.touches.length === 2) {
            const dx = e.touches[0].clientX - e.touches[1].clientX;
            const dy = e.touches[0].clientY - e.touches[1].clientY;
            map_view_state.pinch_dist = Math.hypot(dx, dy);
        }
    }, { passive: true });

    map_canvas_el.addEventListener('touchmove', (e) => {
        if (active_view !== 'map') return;
        if (e.touches.length === 2 && map_view_state.pinch_dist) {
            const dx = e.touches[0].clientX - e.touches[1].clientX;
            const dy = e.touches[0].clientY - e.touches[1].clientY;
            const dist = Math.hypot(dx, dy);
            if (dist > 0) {
                const ratio = dist / map_view_state.pinch_dist;
                map_view_state.pinch_dist = dist;
                map_view_state.zoom = Math.max(
                    map_view_state.min_zoom,
                    Math.min(map_view_state.max_zoom, map_view_state.zoom * ratio)
                );
                render_map_canvas();
            }
        }
    }, { passive: true });

    map_canvas_el.addEventListener('touchend', () => {
        map_view_state.pinch_dist = null;
    }, { passive: true });

    window.addEventListener('resize', () => {
        if (active_view === 'map') {
            if (leaflet_map) {
                leaflet_map.invalidateSize({ animate: false });
            }
            render_map_canvas();
        }
    });
}

// Calcula marcación (0..359°) y distancia en metros desde un origen (o posición del barco) a un destino
function compute_bearing_and_distance_from(lat1_e7, lon1_e7, lat2_e7, lon2_e7) {
    if (typeof lat1_e7 !== 'number' || typeof lon1_e7 !== 'number' ||
        !isFinite(lat1_e7) || !isFinite(lon1_e7)) {
        return { bearing_deg: null, dist_m: null };
    }
    if (typeof lat2_e7 !== 'number' || typeof lon2_e7 !== 'number' ||
        !isFinite(lat2_e7) || !isFinite(lon2_e7) || (lat2_e7 === 0 && lon2_e7 === 0)) {
        return { bearing_deg: null, dist_m: null };
    }

    const to_rad = (deg) => (deg * Math.PI) / 180;
    const to_deg = (rad) => (rad * 180) / Math.PI;

    const lat1 = to_rad(lat1_e7 / 10000000);
    const lon1 = to_rad(lon1_e7 / 10000000);
    const lat2 = to_rad(lat2_e7 / 10000000);
    const lon2 = to_rad(lon2_e7 / 10000000);

    const d_lat = lat2 - lat1;
    const d_lon = lon2 - lon1;

    const earth_radius_m = 6371000;
    const a = Math.sin(d_lat / 2) * Math.sin(d_lat / 2) +
              Math.cos(lat1) * Math.cos(lat2) *
              Math.sin(d_lon / 2) * Math.sin(d_lon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const dist_m = earth_radius_m * c;

    const y = Math.sin(d_lon) * Math.cos(lat2);
    const x = Math.cos(lat1) * Math.sin(lat2) -
              Math.sin(lat1) * Math.cos(lat2) * Math.cos(d_lon);
    const bearing_deg = normalize_deg_0_359(to_deg(Math.atan2(y, x)));

    return { bearing_deg, dist_m };
}

function compute_waypoint_bearing_and_distance(wp_lat_e7, wp_lon_e7) {
    return compute_bearing_and_distance_from(tel_state.lat, tel_state.lon, wp_lat_e7, wp_lon_e7);
}

// Convierte lat/lon en 1e7 grados a { deg, min } con signo en grados
function e7_to_signed_deg_min(val_e7, min_decimals = 3) {
    if (typeof val_e7 !== 'number' || !isFinite(val_e7)) {
        return { deg: '', min: '' };
    }
    const deg_float = val_e7 / 10000000;
    const sign = deg_float < 0 ? -1 : 1;
    const abs_deg = Math.abs(deg_float);
    const scale = Math.pow(10, min_decimals);
    let whole_deg = Math.floor(abs_deg);
    let min_scaled = Math.round((abs_deg - whole_deg) * 60 * scale);
    if (min_scaled >= 60 * scale) {
        min_scaled = 0;
        whole_deg += 1;
    }
    const signed_deg = sign * whole_deg;
    const min_str = (min_scaled / scale).toFixed(min_decimals).padStart(min_decimals + 3, '0');
    return { deg: String(signed_deg), min: min_str };
}

// Convierte { deg, min } (con signo en grados) a 1e7 grados
function signed_deg_min_to_e7(deg_raw, min_raw) {
    const deg_num = parseFloat(deg_raw);
    const min_num = parseFloat(min_raw);
    if (isNaN(deg_num) && isNaN(min_num)) return null;
    const d = isNaN(deg_num) ? 0 : Math.trunc(deg_num);
    const m = isNaN(min_num) ? 0 : Math.abs(min_num);
    const sign = (d < 0 || Object.is(Math.trunc(deg_num), -0)) ? -1 : 1;
    const decimal_deg = sign * (Math.abs(d) + (m / 60));
    return Math.round(decimal_deg * 10000000);
}

function format_fix_coords_text(lat_e7, lon_e7) {
    if (typeof lat_e7 !== 'number' || typeof lon_e7 !== 'number' ||
        !isFinite(lat_e7) || !isFinite(lon_e7)) {
        return '(-° --.-\'N · -° --.-\'E)';
    }
    const lat_str = format_line(lat_e7, 'LAT').replace(/<[^>]+>/g, '');
    const lon_str = format_line(lon_e7, 'LON').replace(/<[^>]+>/g, '');
    return `(${lat_str} · ${lon_str})`;
}

// Proyecta un punto desde (lat_e7, lon_e7) con marcación (deg) y distancia (metros)
function destination_from_bearing_dist(lat_e7, lon_e7, bearing_deg, dist_m) {
    if (typeof lat_e7 !== 'number' || typeof lon_e7 !== 'number' ||
        !isFinite(lat_e7) || !isFinite(lon_e7) ||
        typeof bearing_deg !== 'number' || !isFinite(bearing_deg) ||
        typeof dist_m !== 'number' || !isFinite(dist_m)) {
        return null;
    }

    const to_rad = (deg) => (deg * Math.PI) / 180;
    const to_deg = (rad) => (rad * 180) / Math.PI;
    const R = 6371000;
    const delta = dist_m / R;
    const theta = to_rad(bearing_deg);
    const phi1 = to_rad(lat_e7 / 10000000);
    const lambda1 = to_rad(lon_e7 / 10000000);

    const sin_phi2 = Math.sin(phi1) * Math.cos(delta) + Math.cos(phi1) * Math.sin(delta) * Math.cos(theta);
    const phi2 = Math.asin(Math.max(-1, Math.min(1, sin_phi2)));
    const y = Math.sin(theta) * Math.sin(delta) * Math.cos(phi1);
    const x = Math.cos(delta) - Math.sin(phi1) * Math.sin(sin_phi2);
    const lambda2 = lambda1 + Math.atan2(y, x);

    return {
        lat_e7: Math.round(to_deg(phi2) * 10000000),
        lon_e7: Math.round(to_deg(lambda2) * 10000000)
    };
}

// Calcula intersección de dos semirrectas (p1 + t1*d1) y (p2 + t2*d2) en plano local (metros)
function intersect_two_rays(lat1_e7, lon1_e7, brg1_deg, lat2_e7, lon2_e7, brg2_deg) {
    if ([lat1_e7, lon1_e7, brg1_deg, lat2_e7, lon2_e7, brg2_deg].some(v => typeof v !== 'number' || !isFinite(v))) {
        return null;
    }

    const to_rad = (deg) => (deg * Math.PI) / 180;
    const lat0_rad = to_rad(((lat1_e7 + lat2_e7) / 2) / 10000000);
    const m_per_deg_lat = 111132.92 - 559.82 * Math.cos(2 * lat0_rad) + 1.175 * Math.cos(4 * lat0_rad);
    const m_per_deg_lon = 111412.84 * Math.cos(lat0_rad) - 93.5 * Math.cos(3 * lat0_rad);

    const x1 = ((lon1_e7 - lon1_e7) / 10000000) * m_per_deg_lon;
    const y1 = ((lat1_e7 - lat1_e7) / 10000000) * m_per_deg_lat;
    const x2 = ((lon2_e7 - lon1_e7) / 10000000) * m_per_deg_lon;
    const y2 = ((lat2_e7 - lat1_e7) / 10000000) * m_per_deg_lat;

    const r1 = to_rad(brg1_deg);
    const r2 = to_rad(brg2_deg);

    // Rumbo 0° = Norte (+Y), 90° = Este (+X)
    const dx1 = Math.sin(r1);
    const dy1 = Math.cos(r1);
    const dx2 = Math.sin(r2);
    const dy2 = Math.cos(r2);

    const det = dx1 * dy2 - dy1 * dx2;
    if (Math.abs(det) < 1e-6) {
        return null; // Líneas casi paralelas
    }

    const dx = x2 - x1;
    const dy = y2 - y1;
    const t1 = (dx * dy2 - dy * dx2) / det;
    const t2 = (dx * dy1 - dy * dx1) / det;

    if (t1 < 0 || t2 < 0) {
        return null; // Corte detrás de alguna marcación
    }

    const ix = x1 + t1 * dx1;
    const iy = y1 + t1 * dy1;

    const inter_lat_e7 = Math.round((lat1_e7 / 10000000 + iy / m_per_deg_lat) * 10000000);
    const inter_lon_e7 = Math.round((lon1_e7 / 10000000 + ix / m_per_deg_lon) * 10000000);

    return {
        lat_e7: inter_lat_e7,
        lon_e7: inter_lon_e7,
        dist1_m: t1,
        dist2_m: t2
    };
}

// Función unificada de formateo usando nombres de campos C
function format_line(raw_value, field_name, extra = null) {
    const key = String(field_name || '').trim().toUpperCase();
    const sp = '<span class="fmt_space"></span>';
    const is_valid_num = typeof raw_value === 'number' && isFinite(raw_value);

    const make_line = (label, val_str, unit_str = '', unit_class = 'fmt_unit', space_before_unit = true) => {
        const lbl_html = label ? `<span class="fmt_lbl">${label}</span>${sp}` : '';
        const unit_html = unit_str ? `${space_before_unit ? sp : ''}<span class="${unit_class}">${unit_str}</span>` : '';
        return `${lbl_html}<span class="fmt_val">${val_str}</span>${unit_html}`;
    };

    if (key === 'STATUS') {
        if (!ble_connected) {
            return `<span class="fmt_val">Offline</span>`;
        }
        const tx_num = (pending_ui_state !== null)
            ? get_tx_id(pending_ui_state.msg_id)
            : (is_valid_num ? raw_value : client_tx_id);
        return `<span class="fmt_val">Tx #${tx_num}</span>`;
    }

    // TWA: muestra TWA <twa>° (o ---°), y si hay AWA de telemetría (extra) añade (diff°)
    if (key === 'TWA') {
        if (!is_valid_num) {
            return make_line('TWA', '---', '°', 'fmt_deg', false);
        }
        const twa_deg = normalize_deg_0_359(raw_value / 100);
        let html = make_line('TWA', String(twa_deg).padStart(3, '0'), '°', 'fmt_deg', false);
        if (typeof extra === 'number' && isFinite(extra)) {
            const awa_deg = normalize_deg_0_359(extra / 100);
            const diff = signed_deg_diff(awa_deg, twa_deg);
            const sign = diff > 0 ? '+' : '';
            html += `${sp}<span class="fmt_unit">(${sign}${diff}°)</span>`;
        }
        return html;
    }

    // TWS: muestra TWS <tws> kn (o --.- kn), y si hay AWS de telemetría (extra) añade (diff kn)
    if (key === 'TWS') {
        if (!is_valid_num) {
            return make_line('TWS', '--.-', 'kn');
        }
        const tws_kn = raw_value / 100;
        const tws_str = (Math.round(tws_kn * 10) / 10).toFixed(1);
        let html = make_line('TWS', tws_str, 'kn');
        if (typeof extra === 'number' && isFinite(extra)) {
            const aws_kn = extra / 100;
            const diff_kn = Number((aws_kn - tws_kn).toFixed(1));
            const sign = diff_kn > 0 ? '+' : '';
            html += `${sp}<span class="fmt_unit">(${sign}${diff_kn.toFixed(1)} kn)</span>`;
        }
        return html;
    }

    if (!is_valid_num) {
        switch (key) {
            case 'SOG':
                return make_line('SOG', '--.-', 'kn');
            case 'VMG':
                return make_line('VMG', '--.-', 'kn');
            case 'AWS':
                return make_line('AWS', '--.-', 'kn');
            case 'AWA':
                return make_line('AWA', '---', '°', 'fmt_deg', false);
            case 'COG':
                return make_line('COG', '---', '°', 'fmt_deg', false);
            case 'ALIADE':
                return make_line('BRG', '---', '°', 'fmt_deg', false);
            case 'ALIADE_LIVE':
                return make_line('CMP', '---', '°', 'fmt_deg', false);
            case 'ROLL':
                return make_line('HEEL', '---', '°', 'fmt_deg', false);
            case 'PITCH':
                return make_line('TRIM', '---', '°', 'fmt_deg', false);
            case 'HEADING':
                return make_line('HDG', '---', '°', 'fmt_deg', false);
            case 'LAT':
                return `<span class="fmt_val">-</span><span class="fmt_deg">°</span>${sp}<span class="fmt_val">--.-</span><span class="fmt_unit">'N</span>`;
            case 'LON':
                return `<span class="fmt_val">-</span><span class="fmt_deg">°</span>${sp}<span class="fmt_val">--.-</span><span class="fmt_unit">'E</span>`;
            case 'UNIX_TIME':
                return make_line('UTC', '--:--:--');
            case 'SECS_START':
                return make_line('START', '--:--:--');
            default:
                return make_line(key, '--');
        }
    }

    switch (key) {
        case 'SOG':
        case 'VMG':
        case 'AWS': {
            const knots = raw_value / 100;
            const rounded = (Math.round(knots * 10) / 10).toFixed(1);
            const neg = rounded.startsWith('-');
            const unsigned = neg ? rounded.slice(1) : rounded;
            const [int_part, dec_part] = unsigned.split('.');
            const padded = (neg ? '-' : '') + int_part.padStart(2, '0') + (dec_part ? '.' + dec_part : '');
            return make_line(key, padded, 'kn');
        }
        case 'COG':
        case 'AWA':
        case 'ALIADE_LIVE':
        case 'HEADING': {
            const label_map = { COG: 'COG', AWA: 'AWA', ALIADE_LIVE: 'CMP', HEADING: 'HDG' };
            const normalized_deg = normalize_deg_0_359(raw_value / 100);
            return make_line(label_map[key], String(normalized_deg).padStart(3, '0'), '°', 'fmt_deg', false);
        }
        case 'ALIADE': {
            const normalized_deg = normalize_deg_0_359(raw_value / 100);
            let base = make_line('BRG', String(normalized_deg).padStart(3, '0'), '°', 'fmt_deg', false);
            if (typeof extra === 'number' && isFinite(extra)) {
                const cog_deg = Math.round(extra / 100);
                const delta = signed_deg_diff(cog_deg, normalized_deg);
                const prefix = delta > 0 ? '+' : '';
                base += `${sp}<span class="fmt_unit">(${prefix}${delta}°)</span>`;
            }
            return base;
        }
        case 'ROLL': {
            const deg = Math.round(raw_value / 100);
            return make_line('HEEL', String(deg), '°', 'fmt_deg', false);
        }
        case 'PITCH': {
            const deg = Math.round(raw_value / 100);
            return make_line('TRIM', String(deg), '°', 'fmt_deg', false);
        }
        case 'LAT':
        case 'LON': {
            const is_lat = key === 'LAT';
            const deg = raw_value / 10000000;
            const hemi = is_lat ? (deg >= 0 ? 'N' : 'S') : (deg >= 0 ? 'E' : 'W');
            const abs_deg = Math.abs(deg);
            let whole_deg = Math.floor(abs_deg);
            let rounded_tenths = Math.round((abs_deg - whole_deg) * 600);
            if (rounded_tenths >= 600) {
                rounded_tenths = 0;
                whole_deg += 1;
            }
            const mins_str = String(Math.floor(rounded_tenths / 10)).padStart(2, '0') + '.' + (rounded_tenths % 10);
            return `<span class="fmt_val">${whole_deg}</span><span class="fmt_deg">°</span>${sp}<span class="fmt_val">${mins_str}</span><span class="fmt_unit">'${hemi}</span>`;
        }
        case 'UNIX_TIME': {
            if (raw_value <= 0) return make_line('UTC', '--:--:--');
            const d = new Date(raw_value * 1000);
            const hh = String(d.getUTCHours()).padStart(2, '0');
            const mm = String(d.getUTCMinutes()).padStart(2, '0');
            const ss = String(d.getUTCSeconds()).padStart(2, '0');
            return make_line('UTC', `${hh}:${mm}:${ss}`);
        }
        case 'SECS_START': {
            const sign = raw_value < 0 ? '-' : '+';
            const abs_secs = Math.floor(Math.abs(raw_value));
            const hh = String(Math.floor(abs_secs / 3600)).padStart(2, '0');
            const mm = String(Math.floor((abs_secs % 3600) / 60)).padStart(2, '0');
            const ss = String(abs_secs % 60).padStart(2, '0');
            return make_line('START', `${sign}${hh}:${mm}:${ss}`);
        }
        default:
            return make_line(key, String(raw_value));
    }
}

function format_target_lines(target_id = 0) {
    const sp = '<span class="fmt_space"></span>';
    const idx = (typeof target_id === 'number' && isFinite(target_id) && target_id >= 0 && target_id <= 5)
        ? Math.floor(target_id)
        : 0;
    const wp_name = get_waypoint_name(idx);
    const wp = get_waypoint_pair(idx);
    const { bearing_deg, dist_m } = compute_waypoint_bearing_and_distance(wp.lat, wp.lon);

    line_target_id_el.innerHTML = `<span class="fmt_lbl">T${idx}</span>${sp}<span class="fmt_val">${wp_name}</span>`;

    const brg_str = (typeof bearing_deg === 'number' && isFinite(bearing_deg))
        ? `${String(normalize_deg_0_359(bearing_deg)).padStart(3, '0')}°`
        : '---°';

    let dist_str = '--- m';
    if (typeof dist_m === 'number' && isFinite(dist_m) && dist_m >= 0) {
        if (dist_m >= 1000) {
            dist_str = `${(dist_m / 1000).toFixed(2)} km`;
        } else {
            dist_str = `${Math.round(dist_m)} m`;
        }
    }

    line_target_nav_el.innerHTML = `<span class="fmt_val">${brg_str}</span>${sp}<span class="fmt_unit">/ ${dist_str}</span>`;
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

// --- PANEL DE WAYPOINTS: CARGA, ALIDADA, TRIANGULACIÓN, SAVE Y SET TARGET ---
function write_e7_to_coord_inputs(lat_e7, lon_e7) {
    const has_coords = typeof lat_e7 === 'number' && typeof lon_e7 === 'number' &&
        isFinite(lat_e7) && isFinite(lon_e7) && !(lat_e7 === 0 && lon_e7 === 0);

    if (!has_coords) {
        if (wp_lat_deg_el) wp_lat_deg_el.value = '';
        if (wp_lat_min_el) wp_lat_min_el.value = '';
        if (wp_lon_deg_el) wp_lon_deg_el.value = '';
        if (wp_lon_min_el) wp_lon_min_el.value = '';
        return;
    }

    const lat_dm = e7_to_signed_deg_min(lat_e7, 3);
    const lon_dm = e7_to_signed_deg_min(lon_e7, 3);

    if (wp_lat_deg_el) wp_lat_deg_el.value = lat_dm.deg;
    if (wp_lat_min_el) wp_lat_min_el.value = lat_dm.min;
    if (wp_lon_deg_el) wp_lon_deg_el.value = lon_dm.deg;
    if (wp_lon_min_el) wp_lon_min_el.value = lon_dm.min;
}

function load_waypoint_into_editor(index, init_brg1 = true) {
    if (index < 0 || index > 5) return;
    selected_wp_index = index;

    const wp = get_waypoint_pair(index);
    write_e7_to_coord_inputs(wp.lat, wp.lon);

    // Resetear BRG2 al cambiar/recargar waypoint
    brg_state[2].locked = false;
    brg_state[2].deg = null;
    brg_state[2].lat_e7 = null;
    brg_state[2].lon_e7 = null;

    if (init_brg1) {
        const { bearing_deg, dist_m } = compute_waypoint_bearing_and_distance(wp.lat, wp.lon);
        if (typeof bearing_deg === 'number' && isFinite(bearing_deg)) {
            brg_state[1].locked = true;
            brg_state[1].deg = normalize_deg_0_359(bearing_deg);
            brg_state[1].lat_e7 = tel_state.lat;
            brg_state[1].lon_e7 = tel_state.lon;
        } else {
            brg_state[1].locked = false;
            brg_state[1].deg = null;
            brg_state[1].lat_e7 = null;
            brg_state[1].lon_e7 = null;
        }

        if (wp_dist_m_el) {
            wp_dist_m_el.value = (typeof dist_m === 'number' && isFinite(dist_m) && dist_m >= 0)
                ? String(Math.round(dist_m))
                : '';
        }
    }

    render_waypoints_panel();
}

function select_waypoint_slot(index) {
    if (index < 0 || index > 5) return;
    load_waypoint_into_editor(index, true);
}

function copy_current_gps_to_wp() {
    if (typeof tel_state.lat !== 'number' || typeof tel_state.lon !== 'number' ||
        !isFinite(tel_state.lat) || !isFinite(tel_state.lon)) {
        return;
    }
    write_e7_to_coord_inputs(tel_state.lat, tel_state.lon);
}

function toggle_lock_bearing(index) {
    const st = brg_state[index];
    if (!st) return;

    if (st.locked) {
        st.locked = false;
    } else {
        const current_deg = (typeof live_aliade_deg === 'number' && isFinite(live_aliade_deg))
            ? normalize_deg_0_359(live_aliade_deg)
            : null;
        if (current_deg === null) return;
        st.locked = true;
        st.deg = current_deg;
        st.lat_e7 = tel_state.lat;
        st.lon_e7 = tel_state.lon;
    }

    render_waypoints_panel();
}

function compute_dynamic_brg2_distance() {
    const b1 = brg_state[1];
    const b2 = brg_state[2];

    const brg2_deg = b2.locked
        ? b2.deg
        : ((typeof live_aliade_deg === 'number' && isFinite(live_aliade_deg))
            ? normalize_deg_0_359(live_aliade_deg)
            : null);

    const lat2_e7 = b2.locked ? b2.lat_e7 : tel_state.lat;
    const lon2_e7 = b2.locked ? b2.lon_e7 : tel_state.lon;

    if (!b1.locked || typeof b1.deg !== 'number' || !isFinite(b1.deg) ||
        typeof b1.lat_e7 !== 'number' || !isFinite(b1.lat_e7) ||
        typeof b1.lon_e7 !== 'number' || !isFinite(b1.lon_e7) ||
        typeof brg2_deg !== 'number' || !isFinite(brg2_deg) ||
        typeof lat2_e7 !== 'number' || !isFinite(lat2_e7) ||
        typeof lon2_e7 !== 'number' || !isFinite(lon2_e7)) {
        return null;
    }

    const hit = intersect_two_rays(
        b1.lat_e7, b1.lon_e7, b1.deg,
        lat2_e7, lon2_e7, brg2_deg
    );

    if (!hit || typeof hit.dist2_m !== 'number' || !isFinite(hit.dist2_m) || hit.dist2_m < 0) {
        return null;
    }
    return hit.dist2_m;
}

function estimate_wp_from_brg1() {
    const b1 = brg_state[1];
    const dist_m = parseFloat(wp_dist_m_el ? wp_dist_m_el.value : '');
    if (isNaN(dist_m) || dist_m < 0) return;

    const brg_deg = b1.locked
        ? b1.deg
        : ((typeof live_aliade_deg === 'number' && isFinite(live_aliade_deg))
            ? normalize_deg_0_359(live_aliade_deg)
            : null);

    const origin_lat = b1.locked ? b1.lat_e7 : tel_state.lat;
    const origin_lon = b1.locked ? b1.lon_e7 : tel_state.lon;

    if (typeof brg_deg !== 'number' || !isFinite(brg_deg) ||
        typeof origin_lat !== 'number' || !isFinite(origin_lat) ||
        typeof origin_lon !== 'number' || !isFinite(origin_lon)) {
        return;
    }

    const dest = destination_from_bearing_dist(origin_lat, origin_lon, brg_deg, dist_m);
    if (!dest) return;

    write_e7_to_coord_inputs(dest.lat_e7, dest.lon_e7);
}

function triangulate_wp() {
    const b1 = brg_state[1];
    const b2 = brg_state[2];

    const brg1_deg = b1.locked ? b1.deg : null;
    const brg2_deg = b2.locked
        ? b2.deg
        : ((typeof live_aliade_deg === 'number' && isFinite(live_aliade_deg))
            ? normalize_deg_0_359(live_aliade_deg)
            : null);

    const lat1_e7 = b1.locked ? b1.lat_e7 : null;
    const lon1_e7 = b1.locked ? b1.lon_e7 : null;
    const lat2_e7 = b2.locked ? b2.lat_e7 : tel_state.lat;
    const lon2_e7 = b2.locked ? b2.lon_e7 : tel_state.lon;

    const hit = intersect_two_rays(
        lat1_e7, lon1_e7, brg1_deg,
        lat2_e7, lon2_e7, brg2_deg
    );
    if (!hit) return;

    write_e7_to_coord_inputs(hit.lat_e7, hit.lon_e7);
}

function save_selected_waypoint() {
    const lat_e7 = signed_deg_min_to_e7(
        wp_lat_deg_el ? wp_lat_deg_el.value : '',
        wp_lat_min_el ? wp_lat_min_el.value : ''
    );
    const lon_e7 = signed_deg_min_to_e7(
        wp_lon_deg_el ? wp_lon_deg_el.value : '',
        wp_lon_min_el ? wp_lon_min_el.value : ''
    );

    if (lat_e7 === null || lon_e7 === null) return;

    ui_state[`wp${selected_wp_index}_lat`] = lat_e7 | 0;
    ui_state[`wp${selected_wp_index}_lon`] = lon_e7 | 0;

    render_waypoints_panel();
    render_dashboard();
    CliSendUI(ui_state, true);
}

function set_selected_waypoint_target() {
    ui_state.target_id = selected_wp_index;
    render_waypoints_panel();
    render_dashboard();
    CliSendUI(ui_state, true);
}

function render_waypoints_panel() {
    document.querySelectorAll('#panel_wayp .wp_btn').forEach((btn) => {
        btn.classList.toggle('active', Number(btn.dataset.wp) === selected_wp_index);
    });

    if (wp_selected_name_el) {
        wp_selected_name_el.textContent = `WP${selected_wp_index} ${get_waypoint_name(selected_wp_index)}`;
    }

    const live_deg = (typeof live_aliade_deg === 'number' && isFinite(live_aliade_deg))
        ? normalize_deg_0_359(live_aliade_deg)
        : null;

    // BRG1
    const b1 = brg_state[1];
    const show_brg1 = b1.locked ? b1.deg : live_deg;
    const fix1_lat = b1.locked ? b1.lat_e7 : tel_state.lat;
    const fix1_lon = b1.locked ? b1.lon_e7 : tel_state.lon;
    if (wp_brg1_val_el) {
        wp_brg1_val_el.textContent = (typeof show_brg1 === 'number' && isFinite(show_brg1))
            ? `${String(show_brg1).padStart(3, '0')}°`
            : '---°';
    }
    if (wp_brg1_fix_el) {
        wp_brg1_fix_el.textContent = format_fix_coords_text(fix1_lat, fix1_lon);
    }
    if (btn_lock_brg1_el) {
        btn_lock_brg1_el.textContent = b1.locked ? 'Unlock' : 'Lock';
        btn_lock_brg1_el.classList.toggle('active', b1.locked);
    }

    // BRG2
    const b2 = brg_state[2];
    const show_brg2 = b2.locked ? b2.deg : live_deg;
    const fix2_lat = b2.locked ? b2.lat_e7 : tel_state.lat;
    const fix2_lon = b2.locked ? b2.lon_e7 : tel_state.lon;
    if (wp_brg2_val_el) {
        wp_brg2_val_el.textContent = (typeof show_brg2 === 'number' && isFinite(show_brg2))
            ? `${String(show_brg2).padStart(3, '0')}°`
            : '---°';
    }
    if (wp_brg2_fix_el) {
        wp_brg2_fix_el.textContent = format_fix_coords_text(fix2_lat, fix2_lon);
    }
    if (btn_lock_brg2_el) {
        btn_lock_brg2_el.textContent = b2.locked ? 'Unlock' : 'Lock';
        btn_lock_brg2_el.classList.toggle('active', b2.locked);
    }

    // Distancia dinámica asociada a BRG2
    if (wp_brg2_dist_val_el) {
        const d2 = compute_dynamic_brg2_distance();
        wp_brg2_dist_val_el.textContent = (typeof d2 === 'number' && isFinite(d2))
            ? String(Math.round(d2))
            : '---';
    }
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
    line_aliade_live_el.innerHTML = format_line(live_aliade_deg !== null ? live_aliade_deg * 100 : null, 'ALIADE_LIVE');
    line_heading_el.innerHTML     = format_line(tel_state.heading, 'HEADING');

    if (active_view === 'wayp') {
        render_waypoints_panel();
    }
    if (active_view === 'map') {
        render_map_canvas();
    }
}

function update_slider_readout() {
    const val = parseFloat(slider_aws_el.value);
    if (!isNaN(val)) {
        slider_aws_readout_el.innerText = val.toFixed(1) + ' kn';
    }
}

function on_beaufort_change() {
    const force = Number(select_beaufort_el.value);
    const range = BEAUFORT_RANGES[force] || BEAUFORT_RANGES[4];
    slider_aws_el.min = String(range.min);
    slider_aws_el.max = String(range.max);
    const mid = Number(((range.min + range.max) / 2).toFixed(1));
    slider_aws_el.value = String(mid);
    slider_min_label_el.innerText = range.min.toFixed(1) + ' kn';
    slider_max_label_el.innerText = (force === 12 ? '≥' : '') + range.max.toFixed(1) + ' kn';
    update_slider_readout();
}

function update_live_twa_readout() {
    if (!live_twa_readout_el) return;
    if (typeof live_aliade_deg === 'number' && isFinite(live_aliade_deg)) {
        const norm = normalize_deg_0_359(live_aliade_deg);
        live_twa_readout_el.innerText = 'TWA ' + String(norm).padStart(3, '0') + '°';
    } else {
        live_twa_readout_el.innerText = 'TWA ---°';
    }
}

function format_sample_clock() {
    const unix_time = tel_state.unix_time || ui_state.unix_time;
    if (typeof unix_time === 'number' && isFinite(unix_time) && unix_time > 0) {
        const d = new Date(unix_time * 1000);
        const hh = String(d.getUTCHours()).padStart(2, '0');
        const mm = String(d.getUTCMinutes()).padStart(2, '0');
        const ss = String(d.getUTCSeconds()).padStart(2, '0');
        return `${hh}:${mm}:${ss}`;
    }
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
}

function render_wind_samples_table() {
    if (!wind_samples_tbody_el) return;
    if (!Array.isArray(wind_samples) || wind_samples.length === 0) {
        wind_samples_tbody_el.innerHTML = '';
        return;
    }
    const rows_html = wind_samples.map((s) => {
        const twa_str = (typeof s.twa_deg === 'number' && isFinite(s.twa_deg))
            ? `${String(s.twa_deg).padStart(3, '0')}°`
            : '---°';
        const tws_str = (typeof s.tws_kn === 'number' && isFinite(s.tws_kn))
            ? `${s.tws_kn.toFixed(1)} kn`
            : '--.- kn';
        const tack_label = s.tack === 1 ? 'PORT' : (s.tack === 2 ? 'STBD' : 'WIND');
        return `<tr><td>${s.time_str}</td><td>${twa_str}</td><td>${tws_str}</td><td>${tack_label}</td></tr>`;
    }).join('');
    wind_samples_tbody_el.innerHTML = rows_html;
}

function load_stored_wind_samples() {
    try {
        const raw_json = localStorage.getItem(WIND_SAMPLES_STORAGE_KEY);
        if (raw_json) {
            const parsed = JSON.parse(raw_json);
            if (Array.isArray(parsed)) {
                wind_samples = parsed.slice(0, MAX_WIND_SAMPLES);
            }
        }
    } catch (e) {
        wind_samples = [];
    }
    render_wind_samples_table();
}

function sample_wind(tack_code = 0, commit_true_wind = false) {
    const spd_val = parseFloat(slider_aws_el.value);
    const slider_tws_kn = !isNaN(spd_val) ? spd_val : null;
    const sensor_twa_deg = (typeof live_aliade_deg === 'number' && isFinite(live_aliade_deg))
        ? normalize_deg_0_359(live_aliade_deg)
        : null;

    if (commit_true_wind) {
        if (slider_tws_kn !== null) {
            ui_state.tws = Math.round(slider_tws_kn * 100);
        }
        if (sensor_twa_deg !== null) {
            ui_state.twa = sensor_twa_deg * 100;
        }
    }

    if (tack_code === 1 || tack_code === 2) {
        ui_state.tack_flags = (ui_state.tack_flags & ~TACK_MASK) | (tack_code & TACK_MASK);
    }

    const effective_twa_deg = commit_true_wind
        ? sensor_twa_deg
        : (typeof ui_state.twa === 'number' && isFinite(ui_state.twa)
            ? normalize_deg_0_359(ui_state.twa / 100)
            : sensor_twa_deg);

    const effective_tws_kn = commit_true_wind
        ? slider_tws_kn
        : (typeof ui_state.tws === 'number' && isFinite(ui_state.tws)
            ? Number((ui_state.tws / 100).toFixed(1))
            : slider_tws_kn);

    const sample_entry = {
        ts: Date.now(),
        time_str: format_sample_clock(),
        twa_deg: effective_twa_deg,
        tws_kn: effective_tws_kn,
        tack: tack_code
    };
    wind_samples = [sample_entry, ...wind_samples].slice(0, MAX_WIND_SAMPLES);
    try {
        localStorage.setItem(WIND_SAMPLES_STORAGE_KEY, JSON.stringify(wind_samples));
    } catch (e) {}
    render_wind_samples_table();

    if (commit_true_wind) {
        CliSendUI(ui_state, true);
    } else {
        render_dashboard();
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
        const norm = normalize_deg_0_359(heading);
        if (live_aliade_deg !== norm) {
            live_aliade_deg = norm;
            if (line_aliade_live_el) {
                line_aliade_live_el.innerHTML = format_line(live_aliade_deg * 100, 'ALIADE_LIVE');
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
