let active_view = 'main'; // 'main' | 'map' | 'wayp' | 'wind' | 'time'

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

// Variable auxiliar local de orientación del móvil
let live_aliade_deg = null;

const theme_menu               = document.getElementById('theme_menu');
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