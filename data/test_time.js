// Datos de prueba y simulación para la vista time (test_time.js)

(function () {
    const nowUtcSeconds = () => {
        const d = new Date();
        return d.getUTCHours() * 3600 + d.getUTCMinutes() * 60 + d.getUTCSeconds();
    };

    const initialUtcSec = nowUtcSeconds();

    // Timer inicial fijado en -02:15 (-135 s)
    window.testTimeInitialTimerSec = -135;

    // Waypoints coherentes con la estructura del sistema:
    // wp 1 = Comité, wp 2 = Pin, wp 3 = Baliza de barlovento (Windward)
    window.testTimeWaypoints = [
        { id: 0, name: 'Port',     lat: 36.7130, lon: -4.4172 },
        { id: 1, name: 'Cometee',  lat: 36.7155, lon: -4.4165 },
        { id: 2, name: 'Pin',      lat: 36.7132, lon: -4.4180 },
        { id: 3, name: 'Windward', lat: 36.7185, lon: -4.4145 },
        { id: 4, name: 'Gate',     lat: 36.7105, lon: -4.4148 },
        { id: 5, name: 'Aux',      lat: 36.7155, lon: -4.4125 }
    ];

    // Baliza de barlovento por defecto: wp 3
    window.testTimeWindwardIndex = 3;

    // Barco aproximándose a la línea desde el lado de pre-salida (oeste/sur de la línea Com-Pin)
    window.testTimeTelemetry = {
        lat: 36.7138,
        lon: -4.4198,
        cog: 55,
        sog: 6.20,
        utcSeconds: initialUtcSec,
        windSpd: 14.0,
        windDir: 35,
        heading: 58,
        yaw: 58
    };

    let tick = 0;
    window.setInterval(() => {
        tick += 1;
        const t = window.testTimeTelemetry;
        t.utcSeconds = (t.utcSeconds + 1) % 86400;
        t.sog = Math.max(0, Number((6.20 + Math.sin(tick * 0.3) * 0.35).toFixed(2)));
        t.cog = Math.round((((55 + Math.sin(tick * 0.18) * 6) % 360) + 360) % 360);
        t.heading = t.cog;
        t.yaw = t.cog;

        // Avance suave hacia la línea para probar TTG, Time to Burn y cruce de línea
        const rad = t.cog * (Math.PI / 180);
        const stepDeg = (t.sog * 0.514444) / 111111;
        t.lat += Math.cos(rad) * stepDeg;
        t.lon += (Math.sin(rad) * stepDeg) / Math.cos(t.lat * (Math.PI / 180));

        if (typeof window.onTimeTelemetryUpdate === 'function') {
            window.onTimeTelemetryUpdate(t);
        }
    }, 1000);
})();