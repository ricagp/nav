/*
 * wind.js — Control de viento (Beaufort/AWS/TWA), historial de muestras y persistencia local.
 * Depende de navmath.js (abs_deg0, deg2_2_deg0, deg0_2_deg2, kn2_2_kn0, kn0_2_kn2).
 *
 * Lista de funciones:
 * - get_current_sample_date_key(): obtiene la clave de fecha YYYY-MM-DD (en UTC si hay unix_time válido en telemetría/UI, o en hora local en caso contrario).
 * - persist_wind_samples(date_key): guarda en localStorage las muestras de viento actuales asociadas a la fecha indicada (hasta MAX_WIND_SAMPLES).
 * - update_slider_readout(): actualiza el texto del lector de velocidad aparente (AWS) con el valor actual del slider en nudos.
 * - on_beaufort_change(): ajusta el rango mínimo/máximo y valor medio del slider de viento según la escala Beaufort seleccionada.
 * - update_live_twa_readout(): actualiza en el DOM el indicador en vivo de TWA normalizado (000°–359°) o 'TWA ---°' si no hay dato válido.
 * - render_wind_samples_table(): pinta en el tbody las filas de muestras de viento (hora, TWA, TWS y bordada/estado).
 * - load_stored_wind_samples(): carga desde localStorage las muestras del día actual (reiniciando si cambia la fecha o el formato es antiguo) y renderiza la tabla.
 * - sample_wind(tack_code, commit_true_wind): registra una muestra de viento, actualiza opcionalmente ui_state.tws/ui_state.twa y tack_flags, persiste, refresca la tabla y envía por CLI o redibuja el dashboard.
 */

const MAX_WIND_SAMPLES = 20;
const WIND_SAMPLES_STORAGE_KEY = 'isha_wind_samples_v1';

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

let wind_samples = [];

const select_beaufort_el    = document.getElementById('select_beaufort');
const slider_aws_el         = document.getElementById('slider_aws');
const slider_min_label_el   = document.getElementById('slider_min_label');
const slider_max_label_el   = document.getElementById('slider_max_label');
const slider_aws_readout_el = document.getElementById('slider_aws_readout');
const live_twa_readout_el   = document.getElementById('live_twa_readout') || document.getElementById('live_awa_readout');
const wind_samples_tbody_el = document.getElementById('wind_samples_tbody');

function get_current_sample_date_key() {
    const unix_time = (typeof tel_state !== 'undefined' && tel_state.unix_time) ||
        (typeof ui_state !== 'undefined' && ui_state.unix_time);

    if (typeof unix_time === 'number' && isFinite(unix_time) && unix_time > 0) {
        const d = new Date(unix_time * 1000);
        const yyyy = String(d.getUTCFullYear());
        const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
        const dd = String(d.getUTCDate()).padStart(2, '0');
        return `${yyyy}-${mm}-${dd}`;
    }

    const now = new Date();
    const yyyy = String(now.getFullYear());
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
}

function persist_wind_samples(date_key = get_current_sample_date_key()) {
    try {
        const payload = {
            date: date_key,
            samples: wind_samples.slice(0, MAX_WIND_SAMPLES)
        };
        localStorage.setItem(WIND_SAMPLES_STORAGE_KEY, JSON.stringify(payload));
    } catch (e) {}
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
        const norm = abs_deg0(live_aliade_deg);
        live_twa_readout_el.innerText = 'TWA ' + String(norm).padStart(3, '0') + '°';
    } else {
        live_twa_readout_el.innerText = 'TWA ---°';
    }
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
    const today_key = get_current_sample_date_key();
    try {
        const raw_json = localStorage.getItem(WIND_SAMPLES_STORAGE_KEY);
        if (raw_json) {
            const parsed = JSON.parse(raw_json);
            if (parsed && !Array.isArray(parsed) && typeof parsed === 'object') {
                if (parsed.date === today_key && Array.isArray(parsed.samples)) {
                    wind_samples = parsed.samples.slice(0, MAX_WIND_SAMPLES);
                } else {
                    wind_samples = [];
                    persist_wind_samples(today_key);
                }
            } else {
                // Formato antiguo sin fecha: reiniciar con la fecha actual
                wind_samples = [];
                persist_wind_samples(today_key);
            }
        } else {
            wind_samples = [];
            persist_wind_samples(today_key);
        }
    } catch (e) {
        wind_samples = [];
        persist_wind_samples(today_key);
    }
    render_wind_samples_table();
}

function sample_wind(tack_code = 0, commit_true_wind = false) {
    const today_key = get_current_sample_date_key();
    try {
        const raw_json = localStorage.getItem(WIND_SAMPLES_STORAGE_KEY);
        if (raw_json) {
            const parsed = JSON.parse(raw_json);
            if (parsed && !Array.isArray(parsed) && parsed.date && parsed.date !== today_key) {
                wind_samples = [];
            }
        }
    } catch (e) {}

    const spd_val = parseFloat(slider_aws_el.value);
    const slider_tws_kn0 = !isNaN(spd_val) ? spd_val : null;
    const sensor_twa_deg0 = (typeof live_aliade_deg === 'number' && isFinite(live_aliade_deg))
        ? abs_deg0(live_aliade_deg)
        : null;

    if (commit_true_wind) {
        if (slider_tws_kn0 !== null) {
            ui_state.tws = kn0_2_kn2(slider_tws_kn0);
        }
        if (sensor_twa_deg0 !== null) {
            ui_state.twa = deg0_2_deg2(sensor_twa_deg0);
        }
    }

    if (tack_code === 1 || tack_code === 2) {
        ui_state.tack_flags = (ui_state.tack_flags & ~TACK_MASK) | (tack_code & TACK_MASK);
    }

    const effective_twa_deg = commit_true_wind
        ? sensor_twa_deg0
        : (typeof ui_state.twa === 'number' && isFinite(ui_state.twa)
            ? abs_deg0(deg2_2_deg0(ui_state.twa))
            : sensor_twa_deg0);

    const effective_tws_kn = commit_true_wind
        ? slider_tws_kn0
        : (typeof ui_state.tws === 'number' && isFinite(ui_state.tws)
            ? Number(kn2_2_kn0(ui_state.tws).toFixed(1))
            : slider_tws_kn0);

    const sample_entry = {
        ts: Date.now(),
        time_str: format_sample_clock(),
        twa_deg: effective_twa_deg,
        tws_kn: effective_tws_kn,
        tack: tack_code
    };
    wind_samples = [sample_entry, ...wind_samples].slice(0, MAX_WIND_SAMPLES);
    persist_wind_samples(today_key);
    render_wind_samples_table();

    if (commit_true_wind) {
        CliSendUI(ui_state, true);
    } else {
        render_dashboard();
    }
}
