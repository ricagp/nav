/*
 * wayp.js — Gestión de waypoints (0..5), alidada (BRG1/BRG2), estimación, triangulación y UI del panel.
 * Depende de navmath.js y format.js.
 */

const WAYPOINT_NAMES = [
    'Port',
    'Cometee',
    'Pin',
    'Winward',
    'Gate',
    'Aux'
];

let selected_wp_index = 0;
let wayp_panel_opened = false;

const brg_state = {
    1: { locked: false, deg: null, lat_e7: null, lon_e7: null },
    2: { locked: false, deg: null, lat_e7: null, lon_e7: null }
};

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

function clamp_wp_index(index) {
    return (typeof index === 'number' && isFinite(index) && index >= 0 && index <= 5)
        ? Math.floor(index)
        : 0;
}

function get_live_heading_deg0() {
    if (typeof live_aliade_deg === 'number' && isFinite(live_aliade_deg)) {
        return abs_deg0(live_aliade_deg);
    }
    return null;
}

function format_brg_deg3_text(deg_val) {
    return (typeof deg_val === 'number' && isFinite(deg_val))
        ? `${String(abs_deg0(deg_val)).padStart(3, '0')}°`
        : '---°';
}

function format_meters_int_text(dist_m) {
    return (typeof dist_m === 'number' && isFinite(dist_m) && dist_m >= 0)
        ? String(Math.round(dist_m))
        : '---';
}

function get_waypoint_name(index) {
    const idx = clamp_wp_index(index);
    return WAYPOINT_NAMES[idx] || `WP${idx}`;
}

function get_waypoint_pair(index) {
    const idx = clamp_wp_index(index);
    const cur_ui = (typeof ui_state !== 'undefined' && ui_state) ? ui_state : {};
    return {
        lat: cur_ui[`wp${idx}_lat`] ?? 0,
        lon: cur_ui[`wp${idx}_lon`] ?? 0
    };
}

function write_e7_to_coord_inputs(lat_e7, lon_e7) {
    if (!has_valid_e7(lat_e7, lon_e7)) {
        if (wp_lat_deg_el) wp_lat_deg_el.value = '';
        if (wp_lat_min_el) wp_lat_min_el.value = '';
        if (wp_lon_deg_el) wp_lon_deg_el.value = '';
        if (wp_lon_min_el) wp_lon_min_el.value = '';
        return;
    }

    const lat_dm = latlon_2_degmin(deg7_2_deg0(lat_e7), 3);
    const lon_dm = latlon_2_degmin(deg7_2_deg0(lon_e7), 3);

    if (wp_lat_deg_el) wp_lat_deg_el.value = lat_dm.deg;
    if (wp_lat_min_el) wp_lat_min_el.value = lat_dm.min;
    if (wp_lon_deg_el) wp_lon_deg_el.value = lon_dm.deg;
    if (wp_lon_min_el) wp_lon_min_el.value = lon_dm.min;
}

function compute_waypoint_bearing_and_distance(wp_lat_e7, wp_lon_e7) {
    const cur_tel = (typeof tel_state !== 'undefined' && tel_state) ? tel_state : {};
    return latlon_2_brg_dist(
        deg7_2_deg0(cur_tel.lat),
        deg7_2_deg0(cur_tel.lon),
        deg7_2_deg0(wp_lat_e7),
        deg7_2_deg0(wp_lon_e7)
    );
}

function load_waypoint_into_editor(index, init_brg1 = true) {
    if (typeof index !== 'number' || !isFinite(index) || index < 0 || index > 5) return;
    const idx = Math.floor(index);
    selected_wp_index = idx;

    const cur_tel = (typeof tel_state !== 'undefined' && tel_state) ? tel_state : {};
    const wp = get_waypoint_pair(idx);
    write_e7_to_coord_inputs(wp.lat, wp.lon);

    brg_state[2].locked = false;
    brg_state[2].deg = null;
    brg_state[2].lat_e7 = null;
    brg_state[2].lon_e7 = null;

    if (init_brg1) {
        const { bearing_deg, dist_m } = compute_waypoint_bearing_and_distance(wp.lat, wp.lon);
        if (typeof bearing_deg === 'number' && isFinite(bearing_deg)) {
            brg_state[1].locked = true;
            brg_state[1].deg = abs_deg0(bearing_deg);
            brg_state[1].lat_e7 = cur_tel.lat ?? null;
            brg_state[1].lon_e7 = cur_tel.lon ?? null;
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
    if (typeof index !== 'number' || !isFinite(index) || index < 0 || index > 5) return;
    load_waypoint_into_editor(Math.floor(index), true);
}

function copy_current_gps_to_wp() {
    const cur_tel = (typeof tel_state !== 'undefined' && tel_state) ? tel_state : {};
    if (!has_valid_e7(cur_tel.lat, cur_tel.lon)) {
        return;
    }
    write_e7_to_coord_inputs(cur_tel.lat, cur_tel.lon);
}

function toggle_lock_bearing(index) {
    const st = brg_state[index];
    if (!st) return;

    if (st.locked) {
        st.locked = false;
    } else {
        const current_deg = get_live_heading_deg0();
        if (current_deg === null) return;
        const cur_tel = (typeof tel_state !== 'undefined' && tel_state) ? tel_state : {};
        st.locked = true;
        st.deg = current_deg;
        st.lat_e7 = cur_tel.lat ?? null;
        st.lon_e7 = cur_tel.lon ?? null;
    }

    render_waypoints_panel();
}

function compute_dynamic_brg2_distance() {
    const cur_tel = (typeof tel_state !== 'undefined' && tel_state) ? tel_state : {};
    const b1 = brg_state[1];
    const b2 = brg_state[2];

    const brg2_deg = b2.locked ? b2.deg : get_live_heading_deg0();
    const lat2_e7 = b2.locked ? b2.lat_e7 : cur_tel.lat;
    const lon2_e7 = b2.locked ? b2.lon_e7 : cur_tel.lon;

    if (!b1.locked || typeof b1.deg !== 'number' || !isFinite(b1.deg) ||
        !has_valid_e7(b1.lat_e7, b1.lon_e7) ||
        typeof brg2_deg !== 'number' || !isFinite(brg2_deg) ||
        !has_valid_e7(lat2_e7, lon2_e7)) {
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
    const cur_tel = (typeof tel_state !== 'undefined' && tel_state) ? tel_state : {};
    const b1 = brg_state[1];
    const dist_m = parseFloat(wp_dist_m_el ? wp_dist_m_el.value : '');
    if (isNaN(dist_m) || dist_m < 0) return;

    const brg_deg = b1.locked ? b1.deg : get_live_heading_deg0();
    const origin_lat_e7 = b1.locked ? b1.lat_e7 : cur_tel.lat;
    const origin_lon_e7 = b1.locked ? b1.lon_e7 : cur_tel.lon;

    if (typeof brg_deg !== 'number' || !isFinite(brg_deg) ||
        !has_valid_e7(origin_lat_e7, origin_lon_e7)) {
        return;
    }

    const dest = ray_dist_2_latlon(
        deg7_2_deg0(origin_lat_e7),
        deg7_2_deg0(origin_lon_e7),
        brg_deg,
        dist_m
    );
    if (!dest) return;

    write_e7_to_coord_inputs(deg0_2_deg7(dest.lat), deg0_2_deg7(dest.lon));
}

function triangulate_wp() {
    const cur_tel = (typeof tel_state !== 'undefined' && tel_state) ? tel_state : {};
    const b1 = brg_state[1];
    const b2 = brg_state[2];

    const brg1_deg = b1.locked ? b1.deg : null;
    const brg2_deg = b2.locked ? b2.deg : get_live_heading_deg0();

    const lat1_e7 = b1.locked ? b1.lat_e7 : null;
    const lon1_e7 = b1.locked ? b1.lon_e7 : null;
    const lat2_e7 = b2.locked ? b2.lat_e7 : cur_tel.lat;
    const lon2_e7 = b2.locked ? b2.lon_e7 : cur_tel.lon;

    if (!has_valid_e7(lat1_e7, lon1_e7) || !has_valid_e7(lat2_e7, lon2_e7)) {
        return;
    }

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

    if (lat_deg0 === null || lon_deg0 === null || !valid_latlon(lat_deg0, lon_deg0)) return;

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

    const cur_tel = (typeof tel_state !== 'undefined' && tel_state) ? tel_state : {};
    const live_deg = get_live_heading_deg0();

    const b1 = brg_state[1];
    const show_brg1 = b1.locked ? b1.deg : live_deg;
    const fix1_lat = b1.locked ? b1.lat_e7 : cur_tel.lat;
    const fix1_lon = b1.locked ? b1.lon_e7 : cur_tel.lon;
    if (wp_brg1_val_el) {
        wp_brg1_val_el.textContent = format_brg_deg3_text(show_brg1);
    }
    if (wp_brg1_fix_el) {
        wp_brg1_fix_el.textContent = format_fix_coords_text(fix1_lat, fix1_lon);
    }
    if (btn_lock_brg1_el) {
        btn_lock_brg1_el.textContent = b1.locked ? 'Unlock' : 'Lock';
        btn_lock_brg1_el.classList.toggle('active', b1.locked);
    }

    const b2 = brg_state[2];
    const show_brg2 = b2.locked ? b2.deg : live_deg;
    const fix2_lat = b2.locked ? b2.lat_e7 : cur_tel.lat;
    const fix2_lon = b2.locked ? b2.lon_e7 : cur_tel.lon;
    if (wp_brg2_val_el) {
        wp_brg2_val_el.textContent = format_brg_deg3_text(show_brg2);
    }
    if (wp_brg2_fix_el) {
        wp_brg2_fix_el.textContent = format_fix_coords_text(fix2_lat, fix2_lon);
    }
    if (btn_lock_brg2_el) {
        btn_lock_brg2_el.textContent = b2.locked ? 'Unlock' : 'Lock';
        btn_lock_brg2_el.classList.toggle('active', b2.locked);
    }

    if (wp_brg2_dist_val_el) {
        wp_brg2_dist_val_el.textContent = format_meters_int_text(compute_dynamic_brg2_distance());
    }
}