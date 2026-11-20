// Datos de prueba y simulación para la vista dash (test_dash.js)

(function () {
    const nowUtcSeconds = () => {
        const d = new Date();
        return d.getUTCHours() * 3600 + d.getUTCMinutes() * 60 + d.getUTCSeconds();
    };

    const initialUtcSec = nowUtcSeconds();

    // Hora de salida fijada 3 minutos y 20 segundos por delante de la hora inicial
    // para probar fácilmente tiempos negativos (ej. -00:03:20 -> 00:00:00 -> +00:00:10)
    window.testDashStartSeconds = initialUtcSec + 200;

    window.testDashWaypoints = [
        { id: 0, name: 'Port',     lat: 36.7130, lon: -4.4172 },
        { id: 1, name: 'Cometee',  lat: 36.7145, lon: -4.4175 },
        { id: 2, name: 'Pin',      lat: 36.7120, lon: -4.4162 },
        { id: 3, name: 'Windward', lat: 36.7185, lon: -4.4152 },
        { id: 4, name: 'Gate',     lat: 36.7105, lon: -4.4148 },
        { id: 5, name: 'Aux',      lat: 36.7155, lon: -4.4125 }
    ];

    window.testDashTelemetry = {
        lat: 36.7142,
        lon: -4.4158,
        cog: 68,
        sog: 6.45,
        utcSeconds: initialUtcSec,
        windSpd: 14.2,
        windDir: 45,
        heading: 72,
        yaw: 72,
        pitch: -3,
        roll: 14,
        ax: 0.24,
        ay: -1.85,
        az: 9.61
    };

    // Actualización periódica ligera para probar lectura en vivo y valores negativos de Start
    let tick = 0;
    window.setInterval(() => {
        tick += 1;
        const t = window.testDashTelemetry;
        t.utcSeconds = (t.utcSeconds + 1) % 86400;
        t.sog = Math.max(0, Number((6.45 + Math.sin(tick * 0.35) * 0.45).toFixed(2)));
        t.cog = Math.round((((68 + Math.sin(tick * 0.2) * 5) % 360) + 360) % 360);
        t.heading = Math.round((((72 + Math.sin(tick * 0.25) * 6) % 360) + 360) % 360);
        t.yaw = t.heading;
        t.windSpd = Math.max(0, Number((14.2 + Math.cos(tick * 0.18) * 1.1).toFixed(1)));
        t.windDir = Math.round((((45 + Math.sin(tick * 0.12) * 4) % 360) + 360) % 360);
        t.roll = Math.round(14 + Math.sin(tick * 0.5) * 3);
        t.pitch = Math.round(-3 + Math.cos(tick * 0.4) * 2);

        // Pequeño avance simulado hacia el rumbo actual
        const rad = t.cog * (Math.PI / 180);
        const stepDeg = (t.sog * 0.514444) / 111111;
        t.lat += Math.cos(rad) * stepDeg;
        t.lon += Math.sin(rad) * stepDeg / Math.cos(t.lat * (Math.PI / 180));

        if (typeof window.onDashTelemetryUpdate === 'function') {
            window.onDashTelemetryUpdate(t);
        }
    }, 1000);
})();