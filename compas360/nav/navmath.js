/*
 * navmath.js — Funciones matemáticas puras de navegación, escalas y coordenadas (sin acceso al DOM).
 *
 * Lista de funciones revisadas:
 *
 * Escalas y conversiones:
 * - deg2_2_deg0 (antes raw_value / 100 en ángulos): convierte un valor en grados escalado por 10^2 a grados sin escalar (_deg0).
 * - deg0_2_deg2 (sin nombre previo): convierte un valor en grados sin escalar (_deg0) a grados escalados por 10^2.
 * - deg7_2_deg0 (antes val_e7 / 10000000): convierte un valor en escala 10^7 a grados sin escalar (_deg0).
 * - deg0_2_deg7 (sin nombre previo): convierte un valor en grados sin escalar (_deg0) a escala 10^7.
 * - deg0_2_rad (antes to_rad): convierte un ángulo en grados (_deg0) a radianes.
 * - rad_2_deg0 (antes to_deg): convierte un ángulo en radianes a grados (_deg0).
 * - kn2_2_kn0 (antes raw_value / 100 en velocidades): convierte nudos escalados por 10^2 (centésimas) a nudos sin escalar (_kn0).
 * - kn0_2_kn2 (antes Math.round(val * 100) en velocidades): convierte nudos sin escalar (_kn0) a nudos escalados por 10^2.
 * - kn0_2_ms (sin nombre previo): convierte una velocidad en nudos (_kn0) a metros por segundo.
 * - ms_2_kn0 (sin nombre previo): convierte una velocidad en metros por segundo a nudos (_kn0).
 * - kn0_2_kmh (sin nombre previo): convierte una velocidad en nudos (_kn0) a kilómetros por hora.
 * - kmh_2_kn0 (sin nombre previo): convierte una velocidad en kilómetros por hora a nudos (_kn0).
 * - nm_2_m (sin nombre previo): convierte una distancia en millas náuticas a metros.
 * - m_2_nm (sin nombre previo): convierte una distancia en metros a millas náuticas.
 *
 * Ángulos:
 * - abs_deg0 (antes normalize_deg_0_359): normaliza un ángulo (o diferencia angular) a grados absolutos enteros (0 a 359).
 * - rel_deg0 (antes signed_deg_diff): calcula un ángulo relativo (o diferencia angular) entero con signo en el rango -180 a +180 grados.
 *
 * Validación:
 * - valid_latlon (antes has_valid_e7_coords): comprueba si una coordenada/par latlon es válido y distinto de cero.
 *
 * Coordenadas (latlon y degmin):
 * - latlon_2_degmin (antes e7_to_signed_deg_min, ahora en grados decimales): convierte un valor en grados decimales a grados enteros con signo y minutos decimales.
 * - degmin_2_latlon (antes signed_deg_min_to_e7, ahora hacia grados decimales): convierte grados con signo y minutos decimales a grados decimales.
 *
 * Proyección en canvas (xy):
 * - latlon_2_xy (antes e7_to_canvas_xy, ahora en grados decimales): proyecta una coordenada latlon a coordenadas (x, y) en el canvas.
 * - xy_2_latlon (antes canvas_xy_to_e7, ahora hacia grados decimales): convierte coordenadas (x, y) del canvas a una coordenada latlon.
 */

const NAVMATH_METERS_PER_NM = 1852;
const NAVMATH_KNOTS_TO_MS = 0.514444;
const NAVMATH_KNOTS_TO_KMH = 1.852;
const NAVMATH_E7_SCALE = 10000000;
const NAVMATH_CENTI_SCALE = 100;
const NAVMATH_BASE_PX_PER_NM = 90;

// --- ESCALAS Y CONVERSIONES ---

function deg2_2_deg0(val_deg2) {
    if (typeof val_deg2 !== 'number' || !isFinite(val_deg2)) return null;
    return val_deg2 / NAVMATH_CENTI_SCALE;
}

function deg0_2_deg2(val_deg0) {
    if (typeof val_deg0 !== 'number' || !isFinite(val_deg0)) return null;
    return Math.round(val_deg0 * NAVMATH_CENTI_SCALE);
}

function deg7_2_deg0(val_deg7) {
    if (typeof val_deg7 !== 'number' || !isFinite(val_deg7)) return null;
    return val_deg7 / NAVMATH_E7_SCALE;
}

function deg0_2_deg7(val_deg0) {
    if (typeof val_deg0 !== 'number' || !isFinite(val_deg0)) return null;
    return Math.round(val_deg0 * NAVMATH_E7_SCALE);
}

function deg0_2_rad(val_deg0) {
    if (typeof val_deg0 !== 'number' || !isFinite(val_deg0)) return null;
    return (val_deg0 * Math.PI) / 180;
}

function rad_2_deg0(val_rad) {
    if (typeof val_rad !== 'number' || !isFinite(val_rad)) return null;
    return (val_rad * 180) / Math.PI;
}

function kn2_2_kn0(val_kn2) {
    if (typeof val_kn2 !== 'number' || !isFinite(val_kn2)) return null;
    return val_kn2 / NAVMATH_CENTI_SCALE;
}

function kn0_2_kn2(val_kn0) {
    if (typeof val_kn0 !== 'number' || !isFinite(val_kn0)) return null;
    return Math.round(val_kn0 * NAVMATH_CENTI_SCALE);
}

function kn0_2_ms(val_kn0) {
    if (typeof val_kn0 !== 'number' || !isFinite(val_kn0)) return null;
    return val_kn0 * NAVMATH_KNOTS_TO_MS;
}

function ms_2_kn0(val_ms) {
    if (typeof val_ms !== 'number' || !isFinite(val_ms)) return null;
    return val_ms / NAVMATH_KNOTS_TO_MS;
}

function kn0_2_kmh(val_kn0) {
    if (typeof val_kn0 !== 'number' || !isFinite(val_kn0)) return null;
    return val_kn0 * NAVMATH_KNOTS_TO_KMH;
}

function kmh_2_kn0(val_kmh) {
    if (typeof val_kmh !== 'number' || !isFinite(val_kmh)) return null;
    return val_kmh / NAVMATH_KNOTS_TO_KMH;
}

function nm_2_m(val_nm) {
    if (typeof val_nm !== 'number' || !isFinite(val_nm)) return null;
    return val_nm * NAVMATH_METERS_PER_NM;
}

function m_2_nm(val_m) {
    if (typeof val_m !== 'number' || !isFinite(val_m)) return null;
    return val_m / NAVMATH_METERS_PER_NM;
}

// --- ÁNGULOS ---

function abs_deg0(deg0) {
    if (typeof deg0 !== 'number' || !isFinite(deg0)) return null;
    return ((Math.round(deg0) % 360) + 360) % 360;
}

function rel_deg0(angle_deg0) {
    if (typeof angle_deg0 !== 'number' || !isFinite(angle_deg0)) return null;
    let diff = Math.round(angle_deg0);
    while (diff > 180) diff -= 360;
    while (diff < -180) diff += 360;
    return diff;
}

// --- VALIDACIÓN ---

function valid_latlon(lat_deg0, lon_deg0) {
    return typeof lat_deg0 === 'number' &&
        typeof lon_deg0 === 'number' &&
        isFinite(lat_deg0) &&
        isFinite(lon_deg0) &&
        Math.abs(lat_deg0) <= 90 &&
        Math.abs(lon_deg0) <= 180 &&
        !(lat_deg0 === 0 && lon_deg0 === 0);
}

// --- COORDENADAS (latlon y degmin) ---

function latlon_2_degmin(val_deg0, min_decimals = 3) {
    if (typeof val_deg0 !== 'number' || !isFinite(val_deg0)) {
        return { deg: '', min: '' };
    }
    const sign = val_deg0 < 0 ? -1 : 1;
    const abs_deg = Math.abs(val_deg0);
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

function degmin_2_latlon(deg_raw, min_raw) {
    const deg_num = parseFloat(deg_raw);
    const min_num = parseFloat(min_raw);
    if (isNaN(deg_num) && isNaN(min_num)) return null;
    const d = isNaN(deg_num) ? 0 : Math.trunc(deg_num);
    const m = isNaN(min_num) ? 0 : Math.abs(min_num);
    const sign = (d < 0 || Object.is(Math.trunc(deg_num), -0)) ? -1 : 1;
    return sign * (Math.abs(d) + (m / 60));
}

// --- PROYECCIÓN EN CANVAS (xy) ---

function latlon_2_xy(lat_deg0, lon_deg0, center_lat_deg0, center_lon_deg0, zoom, width_px, height_px) {
    const lat_rad = deg0_2_rad(center_lat_deg0);
    const m_per_deg_lat = 111132.92 - 559.82 * Math.cos(2 * lat_rad) + 1.175 * Math.cos(4 * lat_rad);
    const m_per_deg_lon = Math.max(1, Math.abs(111412.84 * Math.cos(lat_rad) - 93.5 * Math.cos(3 * lat_rad)));

    const north_nm = ((lat_deg0 - center_lat_deg0) * m_per_deg_lat) / NAVMATH_METERS_PER_NM;
    const east_nm = ((lon_deg0 - center_lon_deg0) * m_per_deg_lon) / NAVMATH_METERS_PER_NM;

    const px_per_nm = NAVMATH_BASE_PX_PER_NM * zoom;
    return {
        x: (width_px * 0.5) + (east_nm * px_per_nm),
        y: (height_px * 0.5) - (north_nm * px_per_nm)
    };
}

function xy_2_latlon(x_px, y_px, center_lat_deg0, center_lon_deg0, zoom, width_px, height_px) {
    const lat_rad = deg0_2_rad(center_lat_deg0);
    const m_per_deg_lat = 111132.92 - 559.82 * Math.cos(2 * lat_rad) + 1.175 * Math.cos(4 * lat_rad);
    const m_per_deg_lon = Math.max(1, Math.abs(111412.84 * Math.cos(lat_rad) - 93.5 * Math.cos(3 * lat_rad)));

    const px_per_nm = NAVMATH_BASE_PX_PER_NM * zoom;
    const east_nm = (x_px - width_px * 0.5) / px_per_nm;
    const north_nm = (height_px * 0.5 - y_px) / px_per_nm;

    return {
        lat: center_lat_deg0 + (north_nm * NAVMATH_METERS_PER_NM) / m_per_deg_lat,
        lon: center_lon_deg0 + (east_nm * NAVMATH_METERS_PER_NM) / m_per_deg_lon
    };
}