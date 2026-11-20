// Lógica de la vista time — Regatta (time.js)

(function () {
    const EARTH_RADIUS_M = 6371000;
    const DEG_TO_RAD = Math.PI / 180;
    const RAD_TO_DEG = 180 / Math.PI;
    const KNOTS_TO_MPS = 0.514444;

    const DEFAULT_WAYPOINTS = [
        { id: 0, name: 'Port',     lat: 0, lon: 0 },
        { id: 1, name: 'Cometee',  lat: 0, lon: 0 },
        { id: 2, name: 'Pin',      lat: 0, lon: 0 },
        { id: 3, name: 'Windward', lat: 0, lon: 0 },
        { id: 4, name: 'Gate',     lat: 0, lon: 0 },
        { id: 5, name: 'Aux',      lat: 0, lon: 0 }
    ];

    const state = {
        lat: null,
        lon: null,
        cog: null,
        sog: null,
        utcSeconds: null,
        // Cronómetro en segundos (negativo antes de la salida, 0 en la salida, positivo después)
        timerSeconds: null,
        windSpd: null,
        windDir: null,
        heading: null,
        yaw: null,
        windwardIndex: 3,
        vmgLineFiltered: null,
        waypoints: DEFAULT_WAYPOINTS.map((wp) => ({ ...wp }))
    };

    const els = {};

    function cacheDom() {
        els.resetButtons = Array.from(document.querySelectorAll('.time-reset-btn[data-reset-sec]'));
        els.timer = document.getElementById('timeTimer');
        els.utc = document.getElementById('timeUtc');
        els.lineRow = document.getElementById('timeLineRow');
        els.ttgLine = document.getElementById('timeTtgLine');
        els.burnLine = document.getElementById('timeBurnLine');
        els.lineRef = document.getElementById('timeLineRef');
        els.ttgPin = document.getElementById('timeTtgPin');
        els.burnPin = document.getElementById('timeBurnPin');
        els.pinRef = document.getElementById('timePinRef');
        els.ttgCom = document.getElementById('timeTtgCom');
        els.burnCom = document.getElementById('timeBurnCom');
        els.comRef = document.getElementById('timeComRef');
        els.sog = document.getElementById('timeSog');
        els.vmgLine = document.getElementById('timeVmgLine');
        els.lat = document.getElementById('timeLat');
        els.lon = document.getElementById('timeLon');
    }

    function normalizeDeg(deg) {
        if (typeof deg !== 'number' || Number.isNaN(deg)) return null;
        return ((deg % 360) + 360) % 360;
    }

    function signedAngleDiffDeg(targetDeg, courseDeg) {
        return ((targetDeg - courseDeg + 540) % 360) - 180;
    }

    function pad2(n) {
        return String(Math.floor(Math.abs(n))).padStart(2, '0');
    }

    function formatUtcHms(totalSeconds) {
        if (typeof totalSeconds !== 'number' || Number.isNaN(totalSeconds)) {
            return '--:--:--';
        }
        const sec = ((Math.floor(totalSeconds) % 86400) + 86400) % 86400;
        const h = Math.floor(sec / 3600);
        const m = Math.floor((sec % 3600) / 60);
        const s = sec % 60;
        return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
    }

    function formatTimer(secVal) {
        if (typeof secVal !== 'number' || Number.isNaN(secVal)) {
            return '--:--';
        }
        const sign = secVal < 0 ? '-' : '';
        const abs = Math.floor(Math.abs(secVal));
        if (abs >= 3600) {
            const h = Math.floor(abs / 3600);
            const m = Math.floor((abs % 3600) / 60);
            const s = abs % 60;
            return `${sign}${pad2(h)}:${pad2(m)}:${pad2(s)}`;
        }
        const m = Math.floor(abs / 60);
        const s = abs % 60;
        return `${sign}${pad2(m)}:${pad2(s)}`;
    }

    function formatDurationMmSs(secVal) {
        if (typeof secVal !== 'number' || Number.isNaN(secVal) || !Number.isFinite(secVal) || secVal < 0) {
            return '--:--';
        }
        const total = Math.round(secVal);
        const m = Math.floor(total / 60);
        const s = total % 60;
        return `${pad2(m)}:${pad2(s)}`;
    }

    function formatSignedBurn(burnSec) {
        if (typeof burnSec !== 'number' || Number.isNaN(burnSec) || !Number.isFinite(burnSec)) {
            return '(--:--)';
        }
        const sign = burnSec < 0 ? '-' : '+';
        const abs = Math.round(Math.abs(burnSec));
        const m = Math.floor(abs / 60);
        const s = abs % 60;
        return `(${sign}${pad2(m)}:${pad2(s)})`;
    }

    function formatCoord(deg, isLat) {
        if (typeof deg !== 'number' || Number.isNaN(deg)) {
            return isLat ? "--°--.-'N" : "---°--.-'W";
        }
        const hemi = isLat ? (deg >= 0 ? 'N' : 'S') : (deg >= 0 ? 'E' : 'W');
        const absDeg = Math.abs(deg);
        let d = Math.floor(absDeg);
        let min = (absDeg - d) * 60;
        if (min >= 59.95) {
            min = 0;
            d += 1;
        }
        const degStr = isLat ? String(d).padStart(2, '0') : String(d).padStart(3, '0');
        const minStr = min.toFixed(1).padStart(4, '0');
        return `${degStr}°${minStr}'${hemi}`;
    }

    function formatDeg3(deg) {
        const norm = normalizeDeg(deg);
        if (norm === null) return '---°';
        return `${String(Math.round(norm) % 360).padStart(3, '0')}°`;
    }

    function toLocalMeters(lat, lon, refLat, refLon) {
        const x = (lon - refLon) * DEG_TO_RAD * EARTH_RADIUS_M * Math.cos(refLat * DEG_TO_RAD);
        const y = (lat - refLat) * DEG_TO_RAD * EARTH_RADIUS_M;
        return { x, y };
    }

    function toLatLon(x, y, refLat, refLon) {
        const lat = refLat + (y / EARTH_RADIUS_M) * RAD_TO_DEG;
        const lon = refLon + (x / (EARTH_RADIUS_M * Math.cos(refLat * DEG_TO_RAD))) * RAD_TO_DEG;
        return { lat, lon };
    }

    function bearingAndDistanceM(lat1, lon1, lat2, lon2) {
        if ([lat1, lon1, lat2, lon2].some((v) => typeof v !== 'number' || Number.isNaN(v))) {
            return { bearing: null, distanceM: null };
        }
        const φ1 = lat1 * DEG_TO_RAD;
        const φ2 = lat2 * DEG_TO_RAD;
        const Δφ = (lat2 - lat1) * DEG_TO_RAD;
        const Δλ = (lon2 - lon1) * DEG_TO_RAD;

        const sinΔφ = Math.sin(Δφ / 2);
        const sinΔλ = Math.sin(Δλ / 2);
        const a = sinΔφ * sinΔφ + Math.cos(φ1) * Math.cos(φ2) * sinΔλ * sinΔλ;
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        const distanceM = EARTH_RADIUS_M * c;

        const y = Math.sin(Δλ) * Math.cos(φ2);
        const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
        const bearing = normalizeDeg(Math.atan2(y, x) * RAD_TO_DEG);

        return { bearing, distanceM };
    }

    // Punto más cercano de la línea (segmento Com - Pin): pie de perpendicular si cae dentro,
    // o extremo más cercano (Pin o Com) si cae fuera. También evalúa si está pasado usando
    // la baliza de barlovento (wp windwardIndex).
    function computeLineClosestPointAndSide() {
        const com = state.waypoints[1];
        const pin = state.waypoints[2];
        const windward = state.waypoints[state.windwardIndex] || state.waypoints[3];

        if (
            typeof state.lat !== 'number' || typeof state.lon !== 'number' ||
            !com || !pin ||
            (com.lat === 0 && com.lon === 0) || (pin.lat === 0 && pin.lon === 0)
        ) {
            return { targetLat: null, targetLon: null, isOverLine: false };
        }

        const pBoat = toLocalMeters(state.lat, state.lon, state.lat, state.lon);
        const pCom = toLocalMeters(com.lat, com.lon, state.lat, state.lon);
        const pPin = toLocalMeters(pin.lat, pin.lon, state.lat, state.lon);

        const vx = pPin.x - pCom.x;
        const vy = pPin.y - pCom.y;
        const segLenSq = vx * vx + vy * vy;

        let closestLocal;
        if (segLenSq > 1e-6) {
            const t = ((pBoat.x - pCom.x) * vx + (pBoat.y - pCom.y) * vy) / segLenSq;
            const clampedT = Math.max(0, Math.min(1, t));
            closestLocal = {
                x: pCom.x + clampedT * vx,
                y: pCom.y + clampedT * vy
            };
        } else {
            closestLocal = pCom;
        }

        const closestLatLon = toLatLon(closestLocal.x, closestLocal.y, state.lat, state.lon);

        // Detección de lado usando la baliza de barlovento:
        // Producto cruzado 2D respecto al vector Com -> Pin
        let isOverLine = false;
        if (windward && !(windward.lat === 0 && windward.lon === 0) && segLenSq > 1e-6) {
            const pWw = toLocalMeters(windward.lat, windward.lon, state.lat, state.lon);
            const crossBoat = vx * (pBoat.y - pCom.y) - vy * (pBoat.x - pCom.x);
            const crossWw = vx * (pWw.y - pCom.y) - vy * (pWw.x - pCom.x);
            if (Math.abs(crossWw) > 1e-3 && crossBoat * crossWw > 0) {
                isOverLine = true;
            }
        }

        return {
            targetLat: closestLatLon.lat,
            targetLon: closestLatLon.lon,
            isOverLine
        };
    }

    function computeTtgAndBurn(distanceM, vmgKnots) {
        if (
            typeof distanceM !== 'number' || Number.isNaN(distanceM) ||
            typeof vmgKnots !== 'number' || Number.isNaN(vmgKnots) ||
            vmgKnots <= 0.05
        ) {
            return { ttgSec: null, burnSec: null };
        }
        const vmgMps = vmgKnots * KNOTS_TO_MPS;
        const ttgSec = distanceM / vmgMps;

        let burnSec = null;
        if (typeof state.timerSeconds === 'number' && !Number.isNaN(state.timerSeconds)) {
            // En cuenta atrás (timerSeconds < 0), el tiempo disponible hasta 0 es |timerSeconds|
            const availableSec = state.timerSeconds < 0 ? Math.abs(state.timerSeconds) : 0;
            burnSec = availableSec - ttgSec;
        }
        return { ttgSec, burnSec };
    }

    function applyBurnStyle(el, burnSec) {
        el.classList.remove('time-burn--ok', 'time-burn--tight', 'time-burn--late');
        if (typeof burnSec !== 'number' || Number.isNaN(burnSec)) return;
        if (burnSec < 0) {
            el.classList.add('time-burn--late');
        } else if (burnSec <= 15) {
            el.classList.add('time-burn--tight');
        } else {
            el.classList.add('time-burn--ok');
        }
    }

    function renderTargetRow(ttgEl, burnEl, refEl, distM, bearingDeg, vmgKnots, isOverLine = false) {
        if (typeof distM !== 'number' || Number.isNaN(distM) || bearingDeg === null) {
            ttgEl.textContent = '--:--';
            burnEl.textContent = '(--:--)';
            applyBurnStyle(burnEl, null);
            refEl.textContent = '---m ---°';
            return;
        }

        const { ttgSec, burnSec } = computeTtgAndBurn(distM, vmgKnots);
        ttgEl.textContent = formatDurationMmSs(ttgSec);
        burnEl.textContent = formatSignedBurn(burnSec);
        applyBurnStyle(burnEl, burnSec);

        const metersRounded = Math.round(distM);
        const ocsTag = isOverLine ? ' OCS' : '';
        refEl.textContent = `${metersRounded}m ${formatDeg3(bearingDeg)}${ocsTag}`;
    }

    function render() {
        if (!els.timer) return;

        els.timer.textContent = formatTimer(state.timerSeconds);
        els.timer.classList.toggle(
            'time-value--negative',
            typeof state.timerSeconds === 'number' && state.timerSeconds < 0
        );
        els.utc.textContent = formatUtcHms(state.utcSeconds);

        const lineInfo = computeLineClosestPointAndSide();
        const lineMetric = bearingAndDistanceM(
            state.lat,
            state.lon,
            lineInfo.targetLat,
            lineInfo.targetLon
        );

        const com = state.waypoints[1];
        const pin = state.waypoints[2];
        const comMetric = bearingAndDistanceM(state.lat, state.lon, com?.lat, com?.lon);
        const pinMetric = bearingAndDistanceM(state.lat, state.lon, pin?.lat, pin?.lon);

        const courseRef = normalizeDeg(state.cog) ?? normalizeDeg(state.heading) ?? normalizeDeg(state.yaw);
        const hasSog = typeof state.sog === 'number' && !Number.isNaN(state.sog);

        let vmgLine = null;
        if (hasSog && courseRef !== null && lineMetric.bearing !== null) {
            const rawVmgLine = state.sog * Math.cos(signedAngleDiffDeg(lineMetric.bearing, courseRef) * DEG_TO_RAD);
            state.vmgLineFiltered = state.vmgLineFiltered === null
                ? rawVmgLine
                : 0.45 * rawVmgLine + 0.55 * state.vmgLineFiltered;
            vmgLine = state.vmgLineFiltered;
        }

        const vmgPin = (hasSog && courseRef !== null && pinMetric.bearing !== null)
            ? state.sog * Math.cos(signedAngleDiffDeg(pinMetric.bearing, courseRef) * DEG_TO_RAD)
            : null;

        const vmgCom = (hasSog && courseRef !== null && comMetric.bearing !== null)
            ? state.sog * Math.cos(signedAngleDiffDeg(comMetric.bearing, courseRef) * DEG_TO_RAD)
            : null;

        const isOcsBeforeStart = lineInfo.isOverLine && typeof state.timerSeconds === 'number' && state.timerSeconds < 0;
        els.lineRow.classList.toggle('time-row--ocs', isOcsBeforeStart);
        els.lineRef.classList.toggle('time-value--ocs', lineInfo.isOverLine);

        renderTargetRow(
            els.ttgLine,
            els.burnLine,
            els.lineRef,
            lineMetric.distanceM,
            lineMetric.bearing,
            vmgLine,
            lineInfo.isOverLine
        );

        renderTargetRow(
            els.ttgPin,
            els.burnPin,
            els.pinRef,
            pinMetric.distanceM,
            pinMetric.bearing,
            vmgPin,
            false
        );

        renderTargetRow(
            els.ttgCom,
            els.burnCom,
            els.comRef,
            comMetric.distanceM,
            comMetric.bearing,
            vmgCom,
            false
        );

        els.sog.textContent = hasSog ? `${state.sog.toFixed(2)} kn` : '--.-- kn';
        els.vmgLine.textContent = (typeof vmgLine === 'number' && !Number.isNaN(vmgLine))
            ? `${vmgLine.toFixed(2)} kn`
            : '--.-- kn';

        els.lat.textContent = formatCoord(state.lat, true);
        els.lon.textContent = formatCoord(state.lon, false);
    }

    function setTimerSeconds(sec) {
        state.timerSeconds = sec;
        render();
    }

    function applyTelemetry(data = {}) {
        const prevUtc = state.utcSeconds;

        if (typeof data.lat === 'number') state.lat = data.lat;
        if (typeof data.lon === 'number') state.lon = data.lon;
        if (typeof data.cog === 'number') state.cog = data.cog;
        if (typeof data.sog === 'number') state.sog = data.sog;
        if (typeof data.utcSeconds === 'number') state.utcSeconds = data.utcSeconds;
        if (typeof data.timerSeconds === 'number') state.timerSeconds = data.timerSeconds;
        if (typeof data.windSpd === 'number') state.windSpd = data.windSpd;
        if (typeof data.spd === 'number' && typeof data.windSpd !== 'number') state.windSpd = data.spd;
        if (typeof data.windDir === 'number') state.windDir = data.windDir;
        if (typeof data.dir === 'number' && typeof data.windDir !== 'number') state.windDir = data.dir;
        if (typeof data.heading === 'number') state.heading = data.heading;
        if (typeof data.yaw === 'number') state.yaw = data.yaw;
        if (typeof data.windwardIndex === 'number' && data.windwardIndex >= 0 && data.windwardIndex <= 5) {
            state.windwardIndex = data.windwardIndex;
        }

        if (Array.isArray(data.wpLat) && data.wpLat.length === 6) {
            data.wpLat.forEach((latVal, idx) => {
                if (typeof latVal === 'number') state.waypoints[idx].lat = latVal;
            });
        }
        if (Array.isArray(data.wpLon) && data.wpLon.length === 6) {
            data.wpLon.forEach((lonVal, idx) => {
                if (typeof lonVal === 'number') state.waypoints[idx].lon = lonVal;
            });
        }

        // Si el crono está inicializado, avanza al compás de utcSeconds
        if (
            typeof state.timerSeconds === 'number' &&
            typeof prevUtc === 'number' &&
            typeof state.utcSeconds === 'number'
        ) {
            let delta = state.utcSeconds - prevUtc;
            if (delta < -43200) delta += 86400;
            if (delta > 0 && delta < 3600) {
                state.timerSeconds += delta;
            }
        }

        render();
    }

    function initControls() {
        els.resetButtons.forEach((btn) => {
            btn.addEventListener('click', () => {
                const sec = Number(btn.getAttribute('data-reset-sec'));
                if (!Number.isNaN(sec)) {
                    setTimerSeconds(sec);
                }
            });
        });
    }

    function init() {
        cacheDom();

        if (Array.isArray(window.testTimeWaypoints)) {
            window.testTimeWaypoints.forEach((wp, idx) => {
                if (idx >= 0 && idx < 6 && wp) {
                    state.waypoints[idx] = {
                        id: idx,
                        name: wp.name || DEFAULT_WAYPOINTS[idx].name,
                        lat: typeof wp.lat === 'number' ? wp.lat : 0,
                        lon: typeof wp.lon === 'number' ? wp.lon : 0
                    };
                }
            });
        }

        if (typeof window.testTimeWindwardIndex === 'number') {
            state.windwardIndex = window.testTimeWindwardIndex;
        }

        if (typeof window.testTimeInitialTimerSec === 'number') {
            state.timerSeconds = window.testTimeInitialTimerSec;
        }

        initControls();

        window.onTimeTelemetryUpdate = applyTelemetry;
        window.timeSetTimerSeconds = setTimerSeconds;

        if (window.testTimeTelemetry) {
            applyTelemetry(window.testTimeTelemetry);
        } else {
            render();
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();