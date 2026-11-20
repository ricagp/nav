// Lógica de la vista dash — Regatta (dash.js)

(function () {
    const EARTH_RADIUS_M = 6371000;
    const METERS_PER_NM = 1852;
    const DEG_TO_RAD = Math.PI / 180;
    const RAD_TO_DEG = 180 / Math.PI;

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
        startSeconds: null,
        windSpd: null,
        windDir: null,
        heading: null,
        yaw: null,
        pitch: null,
        roll: null,
        ax: null,
        ay: null,
        az: null,
        targetIndex: 0,
        waypoints: DEFAULT_WAYPOINTS.map((wp) => ({ ...wp }))
    };

    const els = {};

    function cacheDom() {
        els.utc = document.getElementById('dashUtc');
        els.start = document.getElementById('dashStart');
        els.lat = document.getElementById('dashLat');
        els.lon = document.getElementById('dashLon');
        els.cog = document.getElementById('dashCog');
        els.targetSelect = document.getElementById('dashTargetSelect');
        els.targetMetrics = document.getElementById('dashTargetMetrics');
        els.windSpd = document.getElementById('dashWindSpd');
        els.windDir = document.getElementById('dashWindDir');
        els.sog = document.getElementById('dashSog');
        els.vmg = document.getElementById('dashVmg');
        els.heel = document.getElementById('dashHeel');
        els.trim = document.getElementById('dashTrim');
    }

    function normalizeDeg(deg) {
        if (typeof deg !== 'number' || Number.isNaN(deg)) return null;
        return ((deg % 360) + 360) % 360;
    }

    function signedAngleDiffDeg(a, b) {
        let diff = ((a - b + 540) % 360) - 180;
        return diff;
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

    function formatSignedHms(diffSeconds) {
        if (typeof diffSeconds !== 'number' || Number.isNaN(diffSeconds)) {
            return '--:--:--';
        }
        const sign = diffSeconds < 0 ? '-' : '';
        const absSec = Math.floor(Math.abs(diffSeconds));
        const h = Math.floor(absSec / 3600);
        const m = Math.floor((absSec % 3600) / 60);
        const s = absSec % 60;
        return `${sign}${pad2(h)}:${pad2(m)}:${pad2(s)}`;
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

    function formatKnots(val) {
        if (typeof val !== 'number' || Number.isNaN(val)) return '--.-- kn';
        return `${val.toFixed(2)} kn`;
    }

    function formatSignedDeg(val) {
        if (typeof val !== 'number' || Number.isNaN(val)) return '--°';
        const rounded = Math.round(val);
        const sign = rounded > 0 ? '+' : '';
        return `${sign}${rounded}°`;
    }

    function computeDistanceAndBearing(lat1, lon1, lat2, lon2) {
        if ([lat1, lon1, lat2, lon2].some((v) => typeof v !== 'number' || Number.isNaN(v))) {
            return { bearing: null, distanceM: null, distanceNm: null };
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
        const distanceNm = distanceM / METERS_PER_NM;

        const y = Math.sin(Δλ) * Math.cos(φ2);
        const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
        const bearing = normalizeDeg(Math.atan2(y, x) * RAD_TO_DEG);

        return { bearing, distanceM, distanceNm };
    }

    function computeHeelAndTrim() {
        let heel = typeof state.roll === 'number' && !Number.isNaN(state.roll) ? state.roll : null;
        let trim = typeof state.pitch === 'number' && !Number.isNaN(state.pitch) ? state.pitch : null;

        if ((heel === null || trim === null) &&
            [state.ax, state.ay, state.az].every((v) => typeof v === 'number' && !Number.isNaN(v))) {
            if (heel === null) {
                heel = Math.atan2(state.ay, Math.hypot(state.ax, state.az)) * RAD_TO_DEG;
            }
            if (trim === null) {
                trim = Math.atan2(-state.ax, Math.hypot(state.ay, state.az)) * RAD_TO_DEG;
            }
        }
        return { heel, trim };
    }

    function render() {
        if (!els.utc) return;

        els.utc.textContent = formatUtcHms(state.utcSeconds);

        let startDiff = null;
        if (typeof state.startSeconds === 'number' && !Number.isNaN(state.startSeconds)) {
            if (typeof state.utcSeconds === 'number' && !Number.isNaN(state.utcSeconds)) {
                startDiff = state.utcSeconds - state.startSeconds;
            } else {
                startDiff = state.startSeconds;
            }
        }
        els.start.textContent = formatSignedHms(startDiff);
        els.start.classList.toggle('dash-value--negative', typeof startDiff === 'number' && startDiff < 0);

        els.lat.textContent = formatCoord(state.lat, true);
        els.lon.textContent = formatCoord(state.lon, false);
        els.cog.textContent = formatDeg3(state.cog);

        const wp = state.waypoints[state.targetIndex] || DEFAULT_WAYPOINTS[0];
        const { bearing, distanceM, distanceNm } = computeDistanceAndBearing(
            state.lat,
            state.lon,
            wp.lat,
            wp.lon
        );

        if (bearing === null || distanceNm === null || distanceM === null) {
            els.targetMetrics.textContent = '---°, --- NM (--- m)';
        } else {
            const nmText = distanceNm < 10 ? distanceNm.toFixed(2) : distanceNm.toFixed(1);
            const mText = Math.round(distanceM);
            els.targetMetrics.textContent = `${formatDeg3(bearing)}, ${nmText} NM (${mText} m)`;
        }

        els.windSpd.textContent = typeof state.windSpd === 'number' && !Number.isNaN(state.windSpd)
            ? `${state.windSpd.toFixed(1)} kn`
            : '--.- kn';
        els.windDir.textContent = formatDeg3(state.windDir);

        els.sog.textContent = formatKnots(state.sog);

        let vmg = null;
        const courseRef = normalizeDeg(state.cog) ?? normalizeDeg(state.heading);
        if (typeof state.sog === 'number' && !Number.isNaN(state.sog) && courseRef !== null && bearing !== null) {
            const angleRad = signedAngleDiffDeg(bearing, courseRef) * DEG_TO_RAD;
            vmg = state.sog * Math.cos(angleRad);
        }
        els.vmg.textContent = formatKnots(vmg);

        const { heel, trim } = computeHeelAndTrim();
        els.heel.textContent = formatSignedDeg(heel);
        els.trim.textContent = formatSignedDeg(trim);
    }

    function applyTelemetry(data = {}) {
        if (typeof data.lat === 'number') state.lat = data.lat;
        if (typeof data.lon === 'number') state.lon = data.lon;
        if (typeof data.cog === 'number') state.cog = data.cog;
        if (typeof data.sog === 'number') state.sog = data.sog;
        if (typeof data.utcSeconds === 'number') state.utcSeconds = data.utcSeconds;
        if (typeof data.startSeconds === 'number') state.startSeconds = data.startSeconds;
        if (typeof data.windSpd === 'number') state.windSpd = data.windSpd;
        if (typeof data.spd === 'number' && typeof data.windSpd !== 'number') state.windSpd = data.spd;
        if (typeof data.windDir === 'number') state.windDir = data.windDir;
        if (typeof data.dir === 'number' && typeof data.windDir !== 'number') state.windDir = data.dir;
        if (typeof data.heading === 'number') state.heading = data.heading;
        if (typeof data.yaw === 'number') state.yaw = data.yaw;
        if (typeof data.pitch === 'number') state.pitch = data.pitch;
        if (typeof data.roll === 'number') state.roll = data.roll;
        if (typeof data.ax === 'number') state.ax = data.ax;
        if (typeof data.ay === 'number') state.ay = data.ay;
        if (typeof data.az === 'number') state.az = data.az;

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

        render();
    }

    function initTargetSelector() {
        if (!els.targetSelect) return;
        els.targetSelect.innerHTML = '';
        for (let i = 0; i < 6; i += 1) {
            const opt = document.createElement('option');
            opt.value = String(i);
            const wpName = state.waypoints[i]?.name;
            opt.textContent = wpName ? `Target ${i} (${wpName})` : `Target ${i}`;
            els.targetSelect.appendChild(opt);
        }
        els.targetSelect.value = String(state.targetIndex);
        els.targetSelect.addEventListener('change', (ev) => {
            const idx = Number(ev.target.value);
            if (idx >= 0 && idx <= 5) {
                state.targetIndex = idx;
                render();
            }
        });
    }

    function init() {
        cacheDom();

        if (Array.isArray(window.testDashWaypoints)) {
            window.testDashWaypoints.forEach((wp, idx) => {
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

        if (typeof window.testDashStartSeconds === 'number') {
            state.startSeconds = window.testDashStartSeconds;
        }

        initTargetSelector();

        window.onDashTelemetryUpdate = applyTelemetry;
        window.dashSetStartSeconds = (sec) => {
            state.startSeconds = sec;
            render();
        };

        if (window.testDashTelemetry) {
            applyTelemetry(window.testDashTelemetry);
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