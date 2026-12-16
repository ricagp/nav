/*
 * map.js — Plóter náutico en canvas (#map-canvas) y fondo cartográfico con Leaflet (#leaflet-map).
 * Depende de navmath.js, format.js y wayp.js.
 */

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

const map_canvas_el = document.getElementById('map-canvas');
const map_ctx       = map_canvas_el ? map_canvas_el.getContext('2d') : null;

function is_finite_num(val) {
    return typeof val === 'number' && isFinite(val);
}

function has_valid_e7(lat_e7, lon_e7) {
    return valid_latlon(deg7_2_deg0(lat_e7), deg7_2_deg0(lon_e7));
}
function get_configured_waypoints() {
    const cur_ui = (typeof ui_state !== 'undefined' && ui_state) ? ui_state : {};
    const target_idx = is_finite_num(cur_ui.target_id) ? clamp_wp_index(cur_ui.target_id) : 0;
    const list = [];

    for (let i = 0; i < 6; i++) {
        const pair = get_waypoint_pair(i);
        if (has_valid_e7(pair.lat, pair.lon)) {
            list.push({
                index: i,
                name: get_waypoint_name(i),
                lat_e7: pair.lat,
                lon_e7: pair.lon,
                is_target: i === target_idx
            });
        }
    }
    return list;
}

function ensure_map_center() {
    const cur_tel = (typeof tel_state !== 'undefined' && tel_state) ? tel_state : {};
    const has_boat = has_valid_e7(cur_tel.lat, cur_tel.lon);

    if (has_boat && !map_view_state.user_panned) {
        map_view_state.center_lat_e7 = cur_tel.lat;
        map_view_state.center_lon_e7 = cur_tel.lon;
        return;
    }

    if (!has_valid_e7(map_view_state.center_lat_e7, map_view_state.center_lon_e7)) {
        if (has_boat) {
            map_view_state.center_lat_e7 = cur_tel.lat;
            map_view_state.center_lon_e7 = cur_tel.lon;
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
}

function e7_to_canvas_xy(lat_e7, lon_e7, width_px, height_px) {
    return latlon_2_xy(
        deg7_2_deg0(lat_e7),
        deg7_2_deg0(lon_e7),
        deg7_2_deg0(map_view_state.center_lat_e7),
        deg7_2_deg0(map_view_state.center_lon_e7),
        map_view_state.zoom,
        width_px,
        height_px
    );
}

function canvas_xy_to_e7(x_px, y_px, width_px, height_px) {
    const pt = xy_2_latlon(
        x_px,
        y_px,
        deg7_2_deg0(map_view_state.center_lat_e7),
        deg7_2_deg0(map_view_state.center_lon_e7),
        map_view_state.zoom,
        width_px,
        height_px
    );
    return {
        lat_e7: deg0_2_deg7(pt.lat),
        lon_e7: deg0_2_deg7(pt.lon)
    };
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

function format_ring_label_nm(dist_nm) {
    return dist_nm < 1 ? `${dist_nm.toFixed(1)} NM` : `${dist_nm} NM`;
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
    const cur_tel = (typeof tel_state !== 'undefined' && tel_state) ? tel_state : {};
    const cur_live = (typeof live_aliade_deg !== 'undefined') ? live_aliade_deg : null;

    if (is_finite_num(cur_tel.heading)) return abs_deg0(deg2_2_deg0(cur_tel.heading));
    if (is_finite_num(cur_tel.cog))     return abs_deg0(deg2_2_deg0(cur_tel.cog));
    if (is_finite_num(cur_live))        return abs_deg0(cur_live);
    return 0;
}

function render_map_canvas() {
    if (!map_canvas_el || !map_ctx) return;
    if (active_view !== 'map') return;

    const cur_tel = (typeof tel_state !== 'undefined' && tel_state) ? tel_state : {};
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
    const scales = lat_2_m_per_deg(c_lat);

    const ctx = map_ctx;
    ctx.save();
    ctx.scale(dpr, dpr);

    // 1. Fondo del canvas
    ctx.clearRect(0, 0, width, height);
    if (!has_leaflet) {
        ctx.fillStyle = palette.bg;
        ctx.fillRect(0, 0, width, height);
    }

    // 2. Retícula geográfica (paralelos y meridianos)
    const top_left = canvas_xy_to_e7(0, 0, width, height);
    const bot_right = canvas_xy_to_e7(width, height, width, height);

    const min_lat = deg7_2_deg0(Math.min(top_left.lat_e7, bot_right.lat_e7));
    const max_lat = deg7_2_deg0(Math.max(top_left.lat_e7, bot_right.lat_e7));
    const min_lon = deg7_2_deg0(Math.min(top_left.lon_e7, bot_right.lon_e7));
    const max_lon = deg7_2_deg0(Math.max(top_left.lon_e7, bot_right.lon_e7));

    const lat_step = choose_grid_step_deg(scales.m_per_deg_lat, px_per_nm, 72);
    const lon_step = choose_grid_step_deg(scales.m_per_deg_lon, px_per_nm, 76);

    ctx.strokeStyle = palette.grid;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.font = '600 10px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillStyle = palette.muted;

    const first_lat = Math.floor(min_lat / lat_step) * lat_step;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    for (let lat_d = first_lat; lat_d <= max_lat + lat_step; lat_d += lat_step) {
        const pt = e7_to_canvas_xy(deg0_2_deg7(lat_d), map_view_state.center_lon_e7, width, height);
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
        const pt = e7_to_canvas_xy(map_view_state.center_lat_e7, deg0_2_deg7(lon_d), width, height);
        if (pt.x >= 28 && pt.x <= width - 28) {
            ctx.beginPath();
            ctx.moveTo(pt.x, 0);
            ctx.lineTo(pt.x, height);
            ctx.stroke();
            ctx.fillText(format_deg_min_axis(lon_d, false), pt.x, 4);
        }
    }
    ctx.setLineDash([]);

    // 3. Anillos concéntricos de distancia centrados en el barco (o en el centro del mapa)
    const has_boat = has_valid_e7(cur_tel.lat, cur_tel.lon);
    const ring_origin = has_boat
        ? e7_to_canvas_xy(cur_tel.lat, cur_tel.lon, width, height)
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
            ctx.fillText(format_ring_label_nm(dist_nm), label_x, label_y);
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
        const boat_pt = e7_to_canvas_xy(cur_tel.lat, cur_tel.lon, width, height);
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
        const scales = lat_2_m_per_deg(c_lat);
        const px_per_nm = NAVMATH_BASE_PX_PER_NM * map_view_state.zoom;

        const east_nm = -dx_px / px_per_nm;
        const north_nm = dy_px / px_per_nm;

        const new_lat = c_lat + (north_nm * NAVMATH_METERS_PER_NM) / scales.m_per_deg_lat;
        const new_lon = c_lon + (east_nm * NAVMATH_METERS_PER_NM) / scales.m_per_deg_lon;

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