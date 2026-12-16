/*
 * app.js — Control de vistas, brújula, waypoints y plóter canvas/Leaflet.
 * Depende de navmath.js, format.js y comm.js.
 *
 * Lista de funciones:
 * - toggle_theme_menu(event): abre o cierra el menú desplegable de temas.
 * - set_theme(mode): aplica el tema visual, marca el botón activo, guarda la preferencia y redibuja el mapa si está activo.
 * - toggle_view(target_view): alterna entre la vista principal ('main') y una subvista ('map', 'wayp', 'wind', 'time').
 * - render_view_state(): muestra u oculta widgets y paneles según active_view y redimensiona/pinta el mapa o waypoints.
 * - get_waypoint_name(index): devuelve el nombre configurado para un índice de waypoint (0..5) o 'WP<idx>'.
 * - get_waypoint_pair(index): devuelve { lat, lon } en escala deg7 desde ui_state para el waypoint indicado.
 * - get_configured_waypoints(): devuelve la lista de waypoints (0..5) con coordenadas válidas y marca cuál es target.
 * - ensure_map_center(): asegura un centro válido en deg7 para el mapa (posición del barco, waypoint objetivo o fallback).
 * - zoom_factor_to_leaflet_zoom(zoom_factor): convierte el factor de zoom del canvas a nivel de zoom de Leaflet.
 * - leaflet_zoom_to_zoom_factor(leaflet_z): convierte un nivel de zoom de Leaflet al factor de zoom del canvas.
 * - init_leaflet_background_map(): inicializa el mapa base de Leaflet y sincroniza cambios manuales hacia el canvas.
 * - sync_leaflet_with_canvas_view(width_px, height_px): alinea centro, zoom y escalado de tiles de Leaflet con la vista del canvas.
 * - choose_grid_step_deg(m_per_deg, px_per_nm, min_px_spacing): elige el paso en grados de la retícula según la escala en pantalla.
 * - choose_ring_step_nm(px_per_nm, min_px_spacing): elige el paso en millas náuticas de los anillos concéntricos de distancia.
 * - get_map_palette(): lee los colores del tema actual desde las variables CSS.
 * - get_boat_heading_deg(): obtiene el rumbo/proa del barco en grados (0..359) desde heading, cog o brújula viva.
 * - render_map_canvas(): dibuja fondo/retícula, anillos de distancia, indicador Norte, waypoints y barco en el canvas.
 * - init_map_canvas_interactions(): registra eventos de arrastrar (pan), rueda, pellizco táctil y redimensionado sobre el mapa.
 * - compute_waypoint_bearing_and_distance(wp_lat_e7, wp_lon_e7): calcula marcación y distancia desde la posición actual del barco a un waypoint.
 * - write_e7_to_coord_inputs(lat_e7, lon_e7): escribe latitud y longitud (deg7) en los campos de grados y minutos del editor de waypoints.
 * - load_waypoint_into_editor(index, init_brg1): carga un waypoint en el editor, reinicia BRG2 y opcionalmente inicializa BRG1.
 * - select_waypoint_slot(index): selecciona un slot de waypoint (0..5) y lo carga en el editor.
 * - copy_current_gps_to_wp(): copia la posición GPS actual de telemetría a los campos de entrada del waypoint.
 * - toggle_lock_bearing(index): bloquea o desbloquea la marcación 1 o 2 usando la lectura actual de la brújula y el fix GPS.
 * - compute_dynamic_brg2_distance(): calcula la distancia dinámica (m) asociada al segundo rayo de triangulación.
 * - estimate_wp_from_brg1(): estima coordenadas de waypoint a partir de BRG1 y la distancia introducida en metros.
 * - triangulate_wp(): calcula las coordenadas de waypoint por intersección de BRG1 y BRG2.
 * - save_selected_waypoint(): lee los campos del editor, guarda el waypoint en ui_state, refresca UI y envía por BLE.
 * - set_selected_waypoint_target(): marca el waypoint seleccionado como target_id activo, refresca UI y envía por BLE.
 * - render_waypoints_panel(): actualiza botones de slot, BRG1/BRG2, coordenadas de fix, botones Lock/Unlock y distancia dinámica.
 * - update_ble_ui(state_label): actualiza el texto de estado BLE y el botón de conectar/desconectar.
 * - render_dashboard(): actualiza todos los widgets del dashboard y refresca el panel o mapa activo.
 * - handle_orientation(event, is_abs_listener): procesa eventos de orientación del dispositivo referenciados al norte magnético.
 * - handle_std_orientation(event): callback para el evento estándar deviceorientation.
 * - handle_abs_orientation(event): callback para el evento deviceorientationabsolute.
 * - init_compass_sensor(): solicita permiso si es necesario (iOS) y registra los listeners de orientación.
 */

let active_view = 'main'; // 'main' | 'map' | 'wayp' | 'wind' | 'time'

const WAYPOINT_NAMES = [
    'Port',
    'Cometee',
    'Pin',
    'Winward',
    'Gate',
    'Aux'
];

// Variables auxiliares locales de interfaz
let selected_wp_index = 0;
let live_aliade_deg   = null;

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

const theme_menu               = document.getElementById('theme_menu');
const ble_status_text_el       = document.getElementById('ble_status_text');
const btn_ble_connect_el       = document.getElementById('btn_ble_connect');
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

const map_canvas_el = document.getElementById('map-canvas');
const map_ctx       = map_canvas_el ? map_canvas_el.getContext('2d') : null;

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

function get_configured_waypoints() {
    const list = [];
    for (let i = 0; i < 6; i++) {
        const pair = get_waypoint_pair(i);
        if (valid_latlon(deg7_2_deg0(pair.lat), deg7_2_deg0(pair.lon))) {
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
    const has_boat = valid_latlon(deg7_2_deg0(tel_state.lat), deg7_2_deg0(tel_state.lon));
    if (has_boat && !map_view_state.user_panned) {
        map_view_state.center_lat_e7 = tel_state.lat;
        map_view_state.center_lon_e7 = tel_state.lon;
        return;
    }

    if (!valid_latlon(deg7_2_deg0(map_view_state.center_lat_e7), deg7_2_deg0(map_view_state.center_lon_e7))) {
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
                map_view_state.center_lat_e7 = deg0_2_deg7(36.7227167);
                map_view_state.center_lon_e7 = deg0_2_deg7(-4.3632);
            }
        }
    }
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
    const start_lat = deg7_2_deg0(map_view_state.center_lat_e7);
    const start_lon = deg7_2_deg0(map_view_state.center_lon_e7);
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
        const next_lat_e7 = deg0_2_deg7(c.lat);
        const next_lon_e7 = deg0_2_deg7(c.lng);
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

    const c_lat = deg7_2_deg0(map_view_state.center_lat_e7);
    const c_lon = deg7_2_deg0(map_view_state.center_lon_e7);
    const px_per_nm = NAVMATH_BASE_PX_PER_NM * map_view_state.zoom;
    const { m_per_deg_lat, m_per_deg_lon } = lat_2_m_per_deg(c_lat);

    // Elegir nivel de zoom entero de Leaflet cuya escala en m/px sea cercana a la escala del canvas
    const canvas_m_per_px = NAVMATH_METERS_PER_NM / Math.max(1, px_per_nm);
    const meters_per_px_z0 = 156543.03392 * Math.cos(deg0_2_rad(c_lat));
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

function choose_grid_step_deg(m_per_deg, px_per_nm, min_px_spacing = 68) {
    const deg_per_nm = NAVMATH_METERS_PER_NM / m_per_deg;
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
        return abs_deg0(deg2_2_deg0(tel_state.heading));
    }
    if (typeof tel_state.cog === 'number' && isFinite(tel_state.cog)) {
        return abs_deg0(deg2_2_deg0(tel_state.cog));
    }
    if (typeof live_aliade_deg === 'number' && isFinite(live_aliade_deg)) {
        return abs_deg0(live_aliade_deg);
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
    const px_per_nm = NAVMATH_BASE_PX_PER_NM * map_view_state.zoom;
    const c_lat = deg7_2_deg0(map_view_state.center_lat_e7);
    const c_lon = deg7_2_deg0(map_view_state.center_lon_e7);
    const { m_per_deg_lat, m_per_deg_lon } = lat_2_m_per_deg(c_lat);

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
    const top_left = xy_2_latlon(0, 0, c_lat, c_lon, map_view_state.zoom, width, height);
    const bot_right = xy_2_latlon(width, height, c_lat, c_lon, map_view_state.zoom, width, height);

    const min_lat = Math.min(top_left.lat, bot_right.lat);
    const max_lat = Math.max(top_left.lat, bot_right.lat);
    const min_lon = Math.min(top_left.lon, bot_right.lon);
    const max_lon = Math.max(top_left.lon, bot_right.lon);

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
        const pt = latlon_2_xy(lat_d, c_lon, c_lat, c_lon, map_view_state.zoom, width, height);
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
        const pt = latlon_2_xy(c_lat, lon_d, c_lat, c_lon, map_view_state.zoom, width, height);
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
    const boat_lat0 = deg7_2_deg0(tel_state.lat);
    const boat_lon0 = deg7_2_deg0(tel_state.lon);
    const has_boat = valid_latlon(boat_lat0, boat_lon0);
    const ring_origin = has_boat
        ? latlon_2_xy(boat_lat0, boat_lon0, c_lat, c_lon, map_view_state.zoom, width, height)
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
        const pt = latlon_2_xy(
            deg7_2_deg0(wp.lat_e7),
            deg7_2_deg0(wp.lon_e7),
            c_lat,
            c_lon,
            map_view_state.zoom,
            width,
            height
        );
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
        const boat_pt = latlon_2_xy(boat_lat0, boat_lon0, c_lat, c_lon, map_view_state.zoom, width, height);
        const heading_rad = deg0_2_rad(get_boat_heading_deg());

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

        const c_lat = deg7_2_deg0(map_view_state.center_lat_e7);
        const c_lon = deg7_2_deg0(map_view_state.center_lon_e7);
        const { m_per_deg_lat, m_per_deg_lon } = lat_2_m_per_deg(c_lat);
        const px_per_nm = NAVMATH_BASE_PX_PER_NM * map_view_state.zoom;

        const east_nm = -dx_px / px_per_nm;
        const north_nm = dy_px / px_per_nm;

        const new_lat = c_lat + (north_nm * NAVMATH_METERS_PER_NM) / m_per_deg_lat;
        const new_lon = c_lon + (east_nm * NAVMATH_METERS_PER_NM) / m_per_deg_lon;

        map_view_state.center_lat_e7 = deg0_2_deg7(new_lat);
        map_view_state.center_lon_e7 = deg0_2_deg7(new_lon);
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

function compute_waypoint_bearing_and_distance(wp_lat_e7, wp_lon_e7) {
    return latlon_2_brg_dist(
        deg7_2_deg0(tel_state.lat),
        deg7_2_deg0(tel_state.lon),
        deg7_2_deg0(wp_lat_e7),
        deg7_2_deg0(wp_lon_e7)
    );
}

// --- PANEL DE WAYPOINTS: CARGA, ALIDADA, TRIANGULACIÓN, SAVE Y SET TARGET ---
function write_e7_to_coord_inputs(lat_e7, lon_e7) {
    const lat_deg0 = deg7_2_deg0(lat_e7);
    const lon_deg0 = deg7_2_deg0(lon_e7);

    if (!valid_latlon(lat_deg0, lon_deg0)) {
        if (wp_lat_deg_el) wp_lat_deg_el.value = '';
        if (wp_lat_min_el) wp_lat_min_el.value = '';
        if (wp_lon_deg_el) wp_lon_deg_el.value = '';
        if (wp_lon_min_el) wp_lon_min_el.value = '';
        return;
    }

    const lat_dm = latlon_2_degmin(lat_deg0, 3);
    const lon_dm = latlon_2_degmin(lon_deg0, 3);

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
            brg_state[1].deg = abs_deg0(bearing_deg);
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
            ? abs_deg0(live_aliade_deg)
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
            ? abs_deg0(live_aliade_deg)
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

    const hit = rays_2_latlon(
        deg7_2_deg0(b1.lat_e7), deg7_2_deg0(b1.lon_e7), b1.deg,
        deg7_2_deg0(lat2_e7), deg7_2_deg0(lon2_e7), brg2_deg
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
            ? abs_deg0(live_aliade_deg)
            : null);

    const origin_lat = b1.locked ? b1.lat_e7 : tel_state.lat;
    const origin_lon = b1.locked ? b1.lon_e7 : tel_state.lon;

    if (typeof brg_deg !== 'number' || !isFinite(brg_deg) ||
        typeof origin_lat !== 'number' || !isFinite(origin_lat) ||
        typeof origin_lon !== 'number' || !isFinite(origin_lon)) {
        return;
    }

    const dest = ray_dist_2_latlon(
        deg7_2_deg0(origin_lat),
        deg7_2_deg0(origin_lon),
        brg_deg,
        dist_m
    );
    if (!dest) return;

    write_e7_to_coord_inputs(deg0_2_deg7(dest.lat), deg0_2_deg7(dest.lon));
}

function triangulate_wp() {
    const b1 = brg_state[1];
    const b2 = brg_state[2];

    const brg1_deg = b1.locked ? b1.deg : null;
    const brg2_deg = b2.locked
        ? b2.deg
        : ((typeof live_aliade_deg === 'number' && isFinite(live_aliade_deg))
            ? abs_deg0(live_aliade_deg)
            : null);

    const lat1_e7 = b1.locked ? b1.lat_e7 : null;
    const lon1_e7 = b1.locked ? b1.lon_e7 : null;
    const lat2_e7 = b2.locked ? b2.lat_e7 : tel_state.lat;
    const lon2_e7 = b2.locked ? b2.lon_e7 : tel_state.lon;

    const hit = rays_2_latlon(
        deg7_2_deg0(lat1_e7), deg7_2_deg0(lon1_e7), brg1_deg,
        deg7_2_deg0(lat2_e7), deg7_2_deg0(lon2_e7), brg2_deg
    );
    if (!hit) return;

    write_e7_to_coord_inputs(deg0_2_deg7(hit.lat), deg0_2_deg7(hit.lon));
}

function save_selected_waypoint() {
    const lat_deg0 = degmin_2_latlon(
        wp_lat_deg_el ? wp_lat_deg_el.value : '',
        wp_lat_min_el ? wp_lat_min_el.value : ''
    );
    const lon_deg0 = degmin_2_latlon(
        wp_lon_deg_el ? wp_lon_deg_el.value : '',
        wp_lon_min_el ? wp_lon_min_el.value : ''
    );

    if (lat_deg0 === null || lon_deg0 === null) return;

    ui_state[`wp${selected_wp_index}_lat`] = deg0_2_deg7(lat_deg0) | 0;
    ui_state[`wp${selected_wp_index}_lon`] = deg0_2_deg7(lon_deg0) | 0;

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
        ? abs_deg0(live_aliade_deg)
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