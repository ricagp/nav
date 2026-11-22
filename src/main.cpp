#include <Arduino.h>
#include <math.h>
#include "SensorTypes.h"
#include "MicroSdManager.h"
#include "NavStorage.h"
#include "Lsm303Manager.h"
#include "GpsManager.h"
#include "Ssd1306Manager.h"
#include "WebServerManager.h"

#ifndef DISPLAY_INTERVAL_MS
#define DISPLAY_INTERVAL_MS 250
#endif
const unsigned long REFRESH_INTERVAL_MS = DISPLAY_INTERVAL_MS;

#ifndef DEBUG_GPS
#define DEBUG_GPS 0
#endif

static const uint16_t MSG_TYPE_TELEMETRY = 0;

MicroSdManager sd(5);
NavStorage navStorage(sd);
Lsm303Manager lsm303Manager;
GpsManager gpsManager;
Ssd1306Manager oled(0x3C);
WebServerManager webServerManager;

GpsRmcPacket gpsPacket;
MsgTelemetry currentTelemetry = {};

unsigned long lastDisplayMillis = 0;
uint32_t recordedPackets = 0;
uint32_t recordedMinutes = 0;
uint32_t currentUnixTime = 0;
int32_t secsToStart = 0;
uint32_t navFlagsVar = 0;

void buildTelemetryMsg(MsgTelemetry& out,
                       const GpsRmcPacket& gps,
                       const Lsm303FloatData& imuFloat,
                       uint16_t txId) {
    memset(&out, 0, sizeof(MsgTelemetry));

    out.msg_id        = make_msg_id(MSG_TYPE_TELEMETRY, txId);
    out.unix_time     = currentUnixTime;
    out.secs_to_start = secsToStart;

    out.lat           = gps.lat;
    out.lon           = gps.lon;
    out.sog           = static_cast<int32_t>(gps.speed);
    out.cog           = static_cast<int32_t>(gps.course);
    out.nav_flags_var = navFlagsVar;

    out.heading       = static_cast<int32_t>(lroundf(imuFloat.heading * 10.0f));
    out.roll          = static_cast<int32_t>(lroundf(imuFloat.roll * 10.0f));
    out.pitch         = static_cast<int32_t>(lroundf(imuFloat.pitch * 10.0f));
    out.gyro_x        = 0;
    out.gyro_y        = 0;
    out.gyro_z        = 0;

    out.wind_dir      = 0;
    out.wind_spd      = 0;
}

void setup() {
    Serial.begin(115200);
    Wire.begin();
    delay(1000);
    Serial.println("\n--- INICIANDO SISTEMA DE TELEMETRÍA MARINA ESP32 ---");

    oled.begin();
    oled.setLine(0, "Iniciando sistema...");
    oled.setLine(1, "Espere por favor...");
    oled.update();

    if (!sd.begin()) {
        Serial.println("[SD] Error: No se pudo inicializar la tarjeta SD (Comprobar inserción).");
    } else {
        if (navStorage.beginSession("/telemetria")) {
            Serial.println("[SD] Fichero de registro de sesión preparado para escritura.");
        } else {
            Serial.println("[ERROR] No se pudo abrir el archivo de log en la SD.");
        }
    }

    if (!lsm303Manager.begin()) {
        Serial.println("[ERROR] No se pudo detectar el sensor LSM303.");
    } else {
        Serial.println("[IMU] Sensor LSM303 inicializado y calibrado correctamente.");
    }

    if (!webServerManager.begin()) {
        Serial.println("[ERROR] Fallo al iniciar WebServerManager / LittleFS.");
    }

    gpsManager.begin(16, 17, 9600);
    Serial.println("[GPS] GpsManager iniciado. Esperando cobertura de satélites...");

    oled.setLine(0, "Sistema Listo");
    oled.setLine(1, "Buscando GPS...");
    oled.update();

    Serial.println("--- SISTEMA LISTO Y EN BUCLE DE ADQUISICIÓN ---\n");
}

void loop() {
    unsigned long currentMillis = millis();

    webServerManager.update();
    lsm303Manager.update();

    if (gpsManager.update(gpsPacket)) {
        navStorage.updateDateFromNmea(gpsPacket.date);

        Lsm303FloatData imuFloat = lsm303Manager.getRawDataFloat();
        buildTelemetryMsg(currentTelemetry, gpsPacket, imuFloat, navStorage.currentTxId());

        size_t written = navStorage.logTelemetry(currentTelemetry);
        if (written == sizeof(MsgTelemetry)) {
            recordedPackets++;
            recordedMinutes += 1;
        }

#if DEBUG_GPS
        Serial.printf("[LOG] GPS Trama recibida | Hora: %u | Estado: %c\n",
                      gpsPacket.gpsTime, gpsPacket.valid ? 'A' : 'V');
#endif
    }

    if (currentMillis - lastDisplayMillis >= REFRESH_INTERVAL_MS) {
        lastDisplayMillis = currentMillis;

        Lsm303FloatData floatData = lsm303Manager.getRawDataFloat();

        MsgTelemetry txMsg;
        buildTelemetryMsg(txMsg, gpsPacket, floatData, navStorage.currentTxId());
        webServerManager.broadcastBinary(reinterpret_cast<const uint8_t*>(&txMsg), sizeof(MsgTelemetry));

        char buf[22];
        uint32_t blockCount = recordedMinutes / 60;
        unsigned currentFileNum = (sd.fileIndex > 0) ? (unsigned)sd.fileIndex : 0U;

        if (gpsPacket.valid == 1) {
            float latDeg = (float)gpsPacket.lat / 10000000.0f;
            float lonDeg = (float)gpsPacket.lon / 10000000.0f;

            char ns = (latDeg >= 0.0f) ? 'N' : 'S';
            char ew = (lonDeg >= 0.0f) ? 'E' : 'W';

            float latMin = fabsf(latDeg - (float)(int)latDeg) * 60.0f;
            float lonMin = fabsf(lonDeg - (float)(int)lonDeg) * 60.0f;

            snprintf(buf, sizeof(buf), "%02u#%02u %.1f%c %.1f%c",
                     currentFileNum, (unsigned)blockCount,
                     latMin, ns, lonMin, ew);
        } else {
            snprintf(buf, sizeof(buf), "%02u#%02u NOFIX",
                     currentFileNum, (unsigned)blockCount);
        }
        oled.setLine(0, buf);

        float gpsHeading = (float)gpsPacket.course / 10.0f;
        float gpsSpeed = (float)gpsPacket.speed / 10.0f;
        snprintf(buf, sizeof(buf), "Rumbo:%.1f Vel:%.1f", gpsHeading, gpsSpeed);
        oled.setLine(1, buf);

        float uncompHeading = lsm303Manager.getRawDataFloat().heading;
        float compHeading = lsm303Manager.getCompensatedDataFloat().heading;
        snprintf(buf, sizeof(buf), "Unc:%.1f Comp:%.1f", uncompHeading, compHeading);
        oled.setLine(2, buf);

        snprintf(buf, sizeof(buf), "Roll:%.1f P:%.1f", floatData.roll, floatData.pitch);
        oled.setLine(3, buf);

        oled.update();
    }
}