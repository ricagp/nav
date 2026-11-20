// Datos de prueba para la vista exclusiva de mapa (map.html / map.js)
// Sin dependencias externas: los símbolos de waypoints y muestras se dibujan en Canvas.

(() => {
    const mockBoatTelemetry = {
        lat: 36.7142,
        lon: -4.4158,
        heading: 68,   // Rumbo / COG actual del barco (0..359)
        cog: 68,
        sog: 6.4       // Velocidad sobre el fondo en nudos
    };

    const mockWind = {
        dir: 45,       // Dirección del viento actual (0..359)
        spd: 12        // Intensidad del viento actual en nudos (-1 si no hay anemómetro)
    };

    // 6 waypoints fijos (id 0..5)
    // symbol: 'square' | 'boat' | 'flag' | 'circle' | 'ring' | 'cross'
    const waypoints = [
        { id: 0, name: 'Port',     symbol: 'square', lat: 36.7130, lon: -4.4185 },
        { id: 1, name: 'Cometee',  symbol: 'boat',   lat: 36.7145, lon: -4.4180 },
        { id: 2, name: 'Pin',      symbol: 'flag',   lat: 36.7122, lon: -4.4170 },
        { id: 3, name: 'Windward', symbol: 'circle', lat: 36.7185, lon: -4.4160 },
        { id: 4, name: 'Gate',     symbol: 'ring',   lat: 36.7105, lon: -4.4150 },
        { id: 5, name: 'Aux',      symbol: 'cross',  lat: 36.7155, lon: -4.4125 }
    ];

    // Muestras recogidas al inicio de cada bordo:
    // - cog: dirección del barco en el momento de la muestra (orienta el triángulo)
    // - dir: dirección del viento (orienta la línea de dirección del viento)
    // - spd: fuerza del viento en nudos (determina el color de la línea; -1 = sin anemómetro)
    const windSamples = [
        { txId: 1, lat: 36.7120, lon: -4.4190, cog: 52,  dir: 40, spd: 6,  utc: '14:05:10' },
        { txId: 2, lat: 36.7128, lon: -4.4178, cog: 295, dir: 44, spd: 11, utc: '14:09:40' },
        { txId: 3, lat: 36.7135, lon: -4.4167, cog: 64,  dir: 46, spd: 16, utc: '14:14:15' },
        { txId: 4, lat: 36.7141, lon: -4.4159, cog: 302, dir: 48, spd: 22, utc: '14:19:05' },
        { txId: 5, lat: 36.7146, lon: -4.4152, cog: 68,  dir: 45, spd: -1, utc: '14:23:30' }
    ];

    const cloneWaypoints = (list) => list.map((wp) => ({ ...wp }));
    const cloneSamples = (list) => list.map((sample) => ({ ...sample }));

    // Globales de prueba para compatibilidad con scripts existentes
    window.testMapBoat = { ...mockBoatTelemetry };
    window.testMapWind = { ...mockWind };
    window.testMapWaypoints = cloneWaypoints(waypoints);
    window.testMapWindSamples = cloneSamples(windSamples);

    const navCore = window.navCore;
    if (navCore && navCore.state) {
        const navState = navCore.state;
        const isFiniteNum = typeof navCore.isFiniteNum === 'function'
            ? navCore.isFiniteNum
            : (v) => typeof v === 'number' && Number.isFinite(v);

        // Telemetría / barco (sin pisar datos numéricos reales ya recibidos)
        navState.esp32 = {
            ...(navState.esp32 || {}),
            lat: isFiniteNum(navState.esp32?.lat) ? navState.esp32.lat : mockBoatTelemetry.lat,
            lon: isFiniteNum(navState.esp32?.lon) ? navState.esp32.lon : mockBoatTelemetry.lon,
            cog: isFiniteNum(navState.esp32?.cog) ? navState.esp32.cog : mockBoatTelemetry.cog,
            sog: isFiniteNum(navState.esp32?.sog) ? navState.esp32.sog : mockBoatTelemetry.sog,
            heading: isFiniteNum(navState.esp32?.heading) ? navState.esp32.heading : mockBoatTelemetry.heading,
            isMockTelemetry: true
        };

        if (navState.gps) {
            if (!isFiniteNum(navState.gps.lat)) navState.gps.lat = mockBoatTelemetry.lat;
            if (!isFiniteNum(navState.gps.lon)) navState.gps.lon = mockBoatTelemetry.lon;
            if (!isFiniteNum(navState.gps.cog)) navState.gps.cog = mockBoatTelemetry.cog;
            if (!isFiniteNum(navState.gps.sog)) navState.gps.sog = mockBoatTelemetry.sog;
        }

        // Viento (sin pisar valores numéricos existentes)
        navState.wind = {
            ...(navState.wind || {}),
            dir: isFiniteNum(navState.wind?.dir) ? navState.wind.dir : mockWind.dir,
            spd: isFiniteNum(navState.wind?.spd) ? navState.wind.spd : mockWind.spd
        };

        // Waypoints y muestras de prueba para la vista de mapa
        const baseWayp = navState.wayp || {};
        navState.wayp = {
            ...baseWayp,
            selectedId: typeof baseWayp.selectedId === 'number' ? baseWayp.selectedId : 2,
            orientation: {
                ...(baseWayp.orientation || {}),
                heading: isFiniteNum(baseWayp.orientation?.heading)
                    ? baseWayp.orientation.heading
                    : mockBoatTelemetry.heading,
                available: typeof baseWayp.orientation?.available === 'boolean'
                    ? baseWayp.orientation.available
                    : true
            },
            waypoints: Array.isArray(baseWayp.waypoints) && baseWayp.waypoints.length > 0
                ? cloneWaypoints(baseWayp.waypoints)
                : cloneWaypoints(waypoints),
            triangleSeed: baseWayp.triangleSeed || { obs1: null, obs2: null },
            isMockData: true
        };

        navState.map = {
            ...(navState.map || {}),
            windSamples: cloneSamples(windSamples),
            isMockData: true
        };

        if (typeof navCore.emit === 'function') {
            navCore.emit('mapTestSeed', {
                esp32: navState.esp32,
                wind: navState.wind,
                wayp: navState.wayp,
                windSamples: navState.map.windSamples
            });
        }
    }
})();