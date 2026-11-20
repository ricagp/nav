(() => {
    const MSG_TELEMETRY = 1;
    const MSG_WIND_CONFIG = 20;

    // Constantes físicas y de navegación compartidas
    const EARTH_RADIUS_M = 6371000;
    const METERS_PER_NM = 1852;
    const DEG_TO_RAD = Math.PI / 180;
    const RAD_TO_DEG = 180 / Math.PI;
    const KNOTS_TO_MPS = 0.514444;

    const DEFAULT_WAYPOINTS = [
        { id: 0, name: 'Port',     symbol: 'square', lat: 0, lon: 0 },
        { id: 1, name: 'Cometee',  symbol: 'boat',   lat: 0, lon: 0 },
        { id: 2, name: 'Pin',      symbol: 'flag',   lat: 0, lon: 0 },
        { id: 3, name: 'Windward', symbol: 'circle', lat: 0, lon: 0 },
        { id: 4, name: 'Gate',     symbol: 'ring',   lat: 0, lon: 0 },
        { id: 5, name: 'Aux',      symbol: 'cross',  lat: 0, lon: 0 }
    ];

    function getDefaultWaypoints() {
        return DEFAULT_WAYPOINTS.map((wp) => ({ ...wp }));
    }

    const state = {
        lastGlobalTxId: 0,
        lastEspAckTxId: 0,
        wsConnected: false,
        esp32: {
            lat: null,
            lon: null,
            sog: null,
            cog: null,
            heading: null
        },
        gps: {
            lat: null,
            lon: null
        },
        wind: {
            dir: null,
            spd: null
        },
        wayp: {
            selectedId: 2,
            orientation: {
                heading: null,
                available: false
            },
            waypoints: getDefaultWaypoints(),
            triangleSeed: {
                obs1: null,
                obs2: null
            }
        }
    };

    const listeners = {
        wsStatus: [],
        telemetry: [],
        windUpdate: [],
        waypointsUpdate: [],
        ackUpdate: []
    };

    let ws = null;
    let retryTimer = null;
    let activeSync = null; // { txId, fields, onRetry, onConfirmed }

    // --- Event Bus & WebSocket ---

    function on(eventName, callback) {
        if (!listeners[eventName]) {
            listeners[eventName] = [];
        }
        listeners[eventName].push(callback);
    }

    function emit(eventName, payload) {
        (listeners[eventName] || []).forEach(fn => {
            try {
                fn(payload);
            } catch (err) {
                console.error(`[core.js] Error in ${eventName} listener:`, err);
            }
        });
    }

    function setGlobalTxId(txId) {
        if (typeof txId === 'number' && !isNaN(txId) && txId > state.lastGlobalTxId) {
            state.lastGlobalTxId = txId;
        }
    }

    function getNextTxId() {
        return Math.max(state.lastGlobalTxId, state.lastEspAckTxId) + 1;
    }

    function sendInt32Packet(fields) {
        if (!Array.isArray(fields) || fields.length === 0) return false;
        if (!ws || ws.readyState !== WebSocket.OPEN) return false;

        const buffer = new ArrayBuffer(fields.length * 4);
        const view = new DataView(buffer);

        fields.forEach((val, idx) => {
            view.setInt32(idx * 4, Number(val) | 0, true);
        });

        ws.send(buffer);
        return true;
    }

    function stopRetryLoop() {
        if (retryTimer !== null) {
            clearInterval(retryTimer);
            retryTimer = null;
        }
    }

    function checkEspAck(espTxId, payload = {}) {
        if (typeof espTxId !== 'number' || isNaN(espTxId)) return;

        if (espTxId > state.lastEspAckTxId) {
            state.lastEspAckTxId = espTxId;
        }
        setGlobalTxId(espTxId);

        emit('ackUpdate', {
            espTxId,
            lastEspAckTxId: state.lastEspAckTxId,
            ...payload
        });

        if (activeSync && espTxId >= activeSync.txId) {
            const syncRef = activeSync;
            activeSync = null;
            stopRetryLoop();
            if (typeof syncRef.onConfirmed === 'function') {
                syncRef.onConfirmed({
                    txId: syncRef.txId,
                    espTxId,
                    ...payload
                });
            }
        }
    }

    function startSyncWithRetry(txId, fields, callbacks = {}) {
        stopRetryLoop();
        activeSync = {
            txId,
            fields,
            onRetry: callbacks.onRetry || null,
            onConfirmed: callbacks.onConfirmed || null
        };

        const sentNow = sendInt32Packet(fields);

        retryTimer = setInterval(() => {
            if (!activeSync) {
                stopRetryLoop();
                return;
            }
            if (state.lastEspAckTxId >= activeSync.txId) {
                checkEspAck(state.lastEspAckTxId);
                return;
            }
            const res = sendInt32Packet(activeSync.fields);
            if (typeof activeSync.onRetry === 'function') {
                activeSync.onRetry({
                    txId: activeSync.txId,
                    sent: res,
                    espTxId: state.lastEspAckTxId
                });
            }
        }, 1000);

        return sentNow;
    }

    function sendWindConfig(dirDeg, spdVal, callbacks = {}) {
        const txId = getNextTxId();
        setGlobalTxId(txId);

        const normalizedDir = ((Math.round(Number(dirDeg) || 0) % 360) + 360) % 360;
        const normalizedSpd = (isNaN(Number(spdVal)) || Number(spdVal) < 0) ? -1 : Math.round(Number(spdVal));
        const fields = [MSG_WIND_CONFIG, txId, normalizedDir, normalizedSpd];

        const sent = startSyncWithRetry(txId, fields, callbacks);

        return {
            sent,
            txId,
            dir: normalizedDir,
            spd: normalizedSpd
        };
    }

    function handleBinaryMessage(arrayBuffer) {
        if (!(arrayBuffer instanceof ArrayBuffer)) return;
        const view = new DataView(arrayBuffer);
        if (view.byteLength < 8) return;

        const msgType = view.getInt32(0, true);
        const txId = view.getInt32(4, true);

        if (msgType === MSG_TELEMETRY && view.byteLength >= 36) {
            const lat = view.getInt32(20, true) / 1e7;
            const lon = view.getInt32(24, true) / 1e7;
            const wDir = view.getInt32(view.byteLength - 8, true);
            const wSpd = view.getInt32(view.byteLength - 4, true);

            state.esp32.lat = lat;
            state.esp32.lon = lon;
            state.gps.lat = lat;
            state.gps.lon = lon;
            state.wind.dir = wDir;
            state.wind.spd = wSpd;

            emit('telemetry', {
                txId,
                lat,
                lon,
                windDir: wDir,
                windSpd: wSpd
            });

            checkEspAck(txId, {
                lat,
                lon,
                dir: wDir,
                spd: wSpd
            });

            emit('windUpdate', {
                txId,
                lat,
                lon,
                dir: wDir,
                spd: wSpd
            });
        }
    }

    function connectWebSocket(url) {
        const targetUrl = url || 'ws://192.168.4.1:81/';
        if (!targetUrl) {
            state.wsConnected = false;
            emit('wsStatus', { connected: false, text: 'WS: Local file' });
            return;
        }

        try {
            ws = new WebSocket(targetUrl);
            ws.binaryType = 'arraybuffer';

            ws.onopen = () => {
                state.wsConnected = true;
                emit('wsStatus', { connected: true, text: 'WS: Online' });
            };

            ws.onclose = () => {
                state.wsConnected = false;
                emit('wsStatus', { connected: false, text: 'WS: Offline' });
            };

            ws.onerror = () => {
                state.wsConnected = false;
                emit('wsStatus', { connected: false, text: 'WS: Error' });
            };

            ws.onmessage = (event) => {
                handleBinaryMessage(event.data);
            };
        } catch (_) {
            state.wsConnected = false;
            emit('wsStatus', { connected: false, text: 'WS: Unavailable' });
        }
    }

    // --- Utilidades compartidas: Validación y Ángulos ---

    function isFiniteNum(v) {
        return typeof v === 'number' && Number.isFinite(v);
    }

    function clamp(val, min, max) {
        return Math.min(max, Math.max(min, val));
    }

    function normalizeDeg(deg, fallback = null) {
        if (!isFiniteNum(deg)) return fallback;
        return ((deg % 360) + 360) % 360;
    }

    function signedAngleDiffDeg(targetDeg, currentDeg) {
        if (!isFiniteNum(targetDeg) || !isFiniteNum(currentDeg)) return null;
        return ((targetDeg - currentDeg + 540) % 360) - 180;
    }

    // --- Utilidades compartidas: Formateo ---

    function pad2(n) {
        return String(Math.floor(Math.abs(n))).padStart(2, '0');
    }

    function formatUtcHms(input) {
        if (input instanceof Date) {
            if (Number.isNaN(input.getTime())) return '--:--:--';
            return input.toISOString().slice(11, 19);
        }
        if (!isFiniteNum(input)) {
            return '--:--:--';
        }
        const sec = ((Math.floor(input) % 86400) + 86400) % 86400;
        const h = Math.floor(sec / 3600);
        const m = Math.floor((sec % 3600) / 60);
        const s = sec % 60;
        return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
    }

    function formatSignedHms(diffSeconds, fallback = '--:--:--') {
        if (!isFiniteNum(diffSeconds)) {
            return fallback;
        }
        const sign = diffSeconds < 0 ? '-' : '';
        const absSec = Math.floor(Math.abs(diffSeconds));
        const h = Math.floor(absSec / 3600);
        const m = Math.floor((absSec % 3600) / 60);
        const s = absSec % 60;
        return `${sign}${pad2(h)}:${pad2(m)}:${pad2(s)}`;
    }

    function formatTimer(secVal) {
        if (!isFiniteNum(secVal)) {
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
        if (!isFiniteNum(secVal) || secVal < 0) {
            return '--:--';
        }
        const total = Math.round(secVal);
        const m = Math.floor(total / 60);
        const s = total % 60;
        return `${pad2(m)}:${pad2(s)}`;
    }

    function formatDeg3(deg, fallback = '---°') {
        const norm = normalizeDeg(deg, null);
        if (norm === null) return fallback;
        return `${String(Math.round(norm) % 360).padStart(3, '0')}°`;
    }

    function formatSignedDeg(val, fallback = '--°') {
        if (!isFiniteNum(val)) return fallback;
        const rounded = Math.round(val);
        const sign = rounded > 0 ? '+' : '';
        return `${sign}${rounded}°`;
    }

    function formatKnots(val, decimals = 2) {
        if (!isFiniteNum(val)) {
            return decimals === 1 ? '--.- kn' : '--.-- kn';
        }
        return `${val.toFixed(decimals)} kn`;
    }

    function formatCoordDmm(deg, isLat, fallback) {
        if (!isFiniteNum(deg)) {
            if (fallback !== undefined) return fallback;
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

    function formatLatLonDmm(lat, lon, fallback = '—, —') {
        if (!isFiniteNum(lat) || !isFiniteNum(lon)) return fallback;
        return `${formatCoordDmm(lat, true, '—')}, ${formatCoordDmm(lon, false, '—')}`;
    }

    function parseCoordinateInput(raw, isLat) {
        if (typeof raw !== 'string') return null;
        const trimmed = raw.trim().toUpperCase();
        if (!trimmed) return null;

        const plainNum = Number(trimmed.replace(',', '.'));
        if (Number.isFinite(plainNum)) {
            const limit = isLat ? 90 : 180;
            return Math.abs(plainNum) <= limit ? plainNum : null;
        }

        const hemiMatch = trimmed.match(/[NSEW]$/);
        const hemi = hemiMatch ? hemiMatch[0] : null;
        const body = hemi ? trimmed.slice(0, -1).trim() : trimmed;
        const parts = body.split(/[^0-9.]+/).filter(Boolean);

        if (parts.length === 0) return null;
        const deg = Number(parts[0]);
        const min = parts.length > 1 ? Number(parts[1]) : 0;
        if (!Number.isFinite(deg) || !Number.isFinite(min) || min < 0 || min >= 60) {
            return null;
        }

        let value = Math.abs(deg) + min / 60;
        if (hemi === 'S' || hemi === 'W') {
            value = -value;
        } else if (!hemi && deg < 0) {
            value = -value;
        }

        const limit = isLat ? 90 : 180;
        return Math.abs(value) <= limit ? value : null;
    }

    // --- Utilidades compartidas: Conversión y Geometría Náutica ---

    function toMeters(value, unit = 'NM') {
        if (!isFiniteNum(value) || value <= 0) return null;
        switch (unit) {
            case 'km':
                return value * 1000;
            case 'm':
                return value;
            case 'NM':
            default:
                return value * METERS_PER_NM;
        }
    }

    function toLocalMeters(lat, lon, refLat, refLon) {
        const dLat = (lat - refLat) * DEG_TO_RAD;
        const dLon = (lon - refLon) * DEG_TO_RAD;
        const meanLat = ((lat + refLat) * 0.5) * DEG_TO_RAD;
        const x = dLon * EARTH_RADIUS_M * Math.cos(meanLat);
        const y = dLat * EARTH_RADIUS_M;
        return { x, y };
    }

    function toLatLon(x, y, refLat, refLon) {
        const lat = refLat + (y / EARTH_RADIUS_M) * RAD_TO_DEG;
        const meanLat = ((lat + refLat) * 0.5) * DEG_TO_RAD;
        const lon = refLon + (x / (EARTH_RADIUS_M * Math.cos(meanLat))) * RAD_TO_DEG;
        return { lat, lon };
    }

    function computeBearingAndDistance(lat1, lon1, lat2, lon2) {
        if (!isFiniteNum(lat1) || !isFiniteNum(lon1) || !isFiniteNum(lat2) || !isFiniteNum(lon2)) {
            return {
                bearing: null,
                bearingDeg: null,
                distanceM: null,
                distanceNm: null,
                distanceKm: null
            };
        }

        const phi1 = lat1 * DEG_TO_RAD;
        const phi2 = lat2 * DEG_TO_RAD;
        const dPhi = (lat2 - lat1) * DEG_TO_RAD;
        const dLambda = (lon2 - lon1) * DEG_TO_RAD;

        const sinDPhi = Math.sin(dPhi * 0.5);
        const sinDLambda = Math.sin(dLambda * 0.5);
        const a = sinDPhi * sinDPhi + Math.cos(phi1) * Math.cos(phi2) * sinDLambda * sinDLambda;
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
        const distanceM = EARTH_RADIUS_M * c;

        const y = Math.sin(dLambda) * Math.cos(phi2);
        const x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
        const bearingDeg = normalizeDeg(Math.atan2(y, x) * RAD_TO_DEG, 0);

        return {
            bearing: bearingDeg,
            bearingDeg,
            distanceM,
            distanceNm: distanceM / METERS_PER_NM,
            distanceKm: distanceM / 1000
        };
    }

    function destinationPoint(lat, lon, bearingDeg, distanceM) {
        if (!isFiniteNum(lat) || !isFiniteNum(lon) || !isFiniteNum(bearingDeg) || !isFiniteNum(distanceM)) {
            return null;
        }
        const delta = distanceM / EARTH_RADIUS_M;
        const theta = normalizeDeg(bearingDeg, 0) * DEG_TO_RAD;
        const phi1 = lat * DEG_TO_RAD;
        const lambda1 = lon * DEG_TO_RAD;

        const sinPhi2 = Math.sin(phi1) * Math.cos(delta) +
            Math.cos(phi1) * Math.sin(delta) * Math.cos(theta);
        const phi2 = Math.asin(Math.max(-1, Math.min(1, sinPhi2)));

        const y = Math.sin(theta) * Math.sin(delta) * Math.cos(phi1);
        const x = Math.cos(delta) - Math.sin(phi1) * Math.sin(phi2);
        const lambda2 = lambda1 + Math.atan2(y, x);

        let lonDeg = lambda2 * RAD_TO_DEG;
        lonDeg = ((lonDeg + 540) % 360) - 180;

        return {
            lat: phi2 * RAD_TO_DEG,
            lon: lonDeg
        };
    }

    window.navCore = {
        // Protocolo y constantes
        MSG_TELEMETRY,
        MSG_WIND_CONFIG,
        EARTH_RADIUS_M,
        METERS_PER_NM,
        DEG_TO_RAD,
        RAD_TO_DEG,
        KNOTS_TO_MPS,
        DEFAULT_WAYPOINTS,
        getDefaultWaypoints,

        // Estado y comunicación WS
        state,
        on,
        emit,
        setGlobalTxId,
        getNextTxId,
        sendInt32Packet,
        startSyncWithRetry,
        stopRetryLoop,
        checkEspAck,
        sendWindConfig,
        connectWebSocket,

        // Validación y ángulos
        isFiniteNum,
        clamp,
        normalizeDeg,
        normalizeAngle: (deg) => normalizeDeg(deg, 0),
        signedAngleDiffDeg,

        // Formateo y parsing
        pad2,
        formatUtcHms,
        formatSignedHms,
        formatTimer,
        formatDurationMmSs,
        formatDeg3,
        formatSignedDeg,
        formatKnots,
        formatCoord: formatCoordDmm,
        formatCoordDmm,
        formatLatLonDmm,
        parseCoordinateInput,

        // Conversión y geometría náutica
        toMeters,
        toLocalMeters,
        toLatLon,
        computeBearingAndDistance,
        destinationPoint
    };

    connectWebSocket();
})();