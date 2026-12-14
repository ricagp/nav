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

function format_fix_coords_text(lat_e7, lon_e7) {
    if (typeof lat_e7 !== 'number' || typeof lon_e7 !== 'number' ||
        !isFinite(lat_e7) || !isFinite(lon_e7)) {
        return '(-° --.-\'N · -° --.-\'E)';
    }
    const lat_str = format_line(lat_e7, 'LAT').replace(/<[^>]+>/g, '');
    const lon_str = format_line(lon_e7, 'LON').replace(/<[^>]+>/g, '');
    return `(${lat_str} · ${lon_str})`;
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
