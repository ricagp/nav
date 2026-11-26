#include <Arduino.h>
#include <math.h>
#include <string.h>
#include "SensorTypes.h"

WebServerConfig g_webServerConfig;
MsgUserInput g_userInput;

#include "MicroSdManager.h"
#include "NavStorage.h"
#include "ImuManager.h"
#include "ImuManagerLsm303.h"
#include "GpsManagerNeo6m.h"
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
ImuManagerLsm303 imuLsm303(Wire);
ImuManager& imuManager = imuLsm303;
GpsManagerNeo6m gpsNeo6m(Serial2);
GpsManager& gpsManager = gpsNeo6m;
Ssd1306Manager oled(0x3C);
WebServerManager webServerManager;

MsgTelemetry currentTelemetry = {};

unsigned long lastDisplayMillis = 0;
bool sdMounted = false;
uint32_t recordedPackets = 0;
uint32_t recordedMinutes = 0;
int32_t secsStart = 0;

void buildTelemetryMsg(MsgTelemetry& out,
                       const GpsManager& gps,
                       const ImuManager& imu,
                       uint16_t txId) {
    memset(&out, 0, sizeof(MsgTelemetry));

    out.msg_id     = make_msg_id(MSG_TYPE_TELEMETRY, txId);
    out.secs_start = secsStart;

    // Vuelca unix_time, lat (×1e7), lon (×1e7), sog (×100), cog (×100) y gps_flags
    gps.toTelemetry(out);

    // Vuelca orientación (grados ×100) y giroscopio (°/s ×100)
    imu.toTelemetry(out);

    //out.awd   = 0;
    //out.wind_spd   = 0;
}

namespace { // namespace anónimo: visible solo dentro de este .cpp

enum class Section {
    None,
    WebServer,
    Waypoints
};

void trimInPlace(char* str) {
    if (!str) return;

    char* start = str;
    while (*start && isspace(static_cast<unsigned char>(*start))) {
        ++start;
    }
    if (start != str) {
        memmove(str, start, strlen(start) + 1);
    }

    size_t len = strlen(str);
    while (len > 0 && isspace(static_cast<unsigned char>(str[len - 1]))) {
        str[--len] = '\0';
    }
}

int32_t parseInt32(const char* val) {
    return static_cast<int32_t>(strtol(val, nullptr, 10));
}

} // namespace

bool loadConfigFile(const char* path, WebServerConfig& webCfg, MsgUserInput& userInput) {
    // Misma lógica de lectura de [WebServer] y [Waypoints]
    File file = LittleFS.open(path, "r");
    if (!file) {
        return false;
    }

    Section currentSection = Section::None;
    char lineBuffer[128];

    while (file.available()) {
        int len = file.readBytesUntil('\n', lineBuffer, sizeof(lineBuffer) - 1);
        if (len < 0) len = 0;
        lineBuffer[len] = '\0';

        if (len > 0 && lineBuffer[len - 1] == '\r') {
            lineBuffer[--len] = '\0';
        }

        trimInPlace(lineBuffer);
        if (lineBuffer[0] == '\0' || lineBuffer[0] == '#' || lineBuffer[0] == ';') {
            continue;
        }

        if (lineBuffer[0] == '[') {
            char* endBracket = strchr(lineBuffer, ']');
            if (endBracket != nullptr) {
                *endBracket = '\0';
                char* secName = lineBuffer + 1;
                trimInPlace(secName);

                if (strcmp(secName, "WebServer") == 0) {
                    currentSection = Section::WebServer;
                } else if (strcmp(secName, "Waypoints") == 0) {
                    currentSection = Section::Waypoints;
                } else {
                    currentSection = Section::None;
                }
            }
            continue;
        }

        char* eq = strchr(lineBuffer, '=');
        if (eq == nullptr) {
            continue;
        }

        *eq = '\0';
        char* key = lineBuffer;
        char* val = eq + 1;
        trimInPlace(key);
        trimInPlace(val);

        if (currentSection == Section::WebServer) {
            if (strcmp(key, "ssid") == 0) {
                strncpy(webCfg.ssid, val, sizeof(webCfg.ssid) - 1);
                webCfg.ssid[sizeof(webCfg.ssid) - 1] = '\0';
            } else if (strcmp(key, "password") == 0) {
                strncpy(webCfg.password, val, sizeof(webCfg.password) - 1);
                webCfg.password[sizeof(webCfg.password) - 1] = '\0';
            } else if (strcmp(key, "tx_power") == 0) {
                webCfg.txPower = atoi(val);
            } else if (strcmp(key, "ip") == 0) {
                strncpy(webCfg.ip, val, sizeof(webCfg.ip) - 1);
                webCfg.ip[sizeof(webCfg.ip) - 1] = '\0';
            } else if (strcmp(key, "gateway") == 0) {
                strncpy(webCfg.gateway, val, sizeof(webCfg.gateway) - 1);
                webCfg.gateway[sizeof(webCfg.gateway) - 1] = '\0';
            } else if (strcmp(key, "subnet") == 0) {
                strncpy(webCfg.subnet, val, sizeof(webCfg.subnet) - 1);
                webCfg.subnet[sizeof(webCfg.subnet) - 1] = '\0';
            }
        } else if (currentSection == Section::Waypoints) {
            if (strcmp(key, "wp0_lat") == 0)      userInput.wp0_lat = parseInt32(val);
            else if (strcmp(key, "wp0_lon") == 0) userInput.wp0_lon = parseInt32(val);
            else if (strcmp(key, "wp1_lat") == 0) userInput.wp1_lat = parseInt32(val);
            else if (strcmp(key, "wp1_lon") == 0) userInput.wp1_lon = parseInt32(val);
            else if (strcmp(key, "wp2_lat") == 0) userInput.wp2_lat = parseInt32(val);
            else if (strcmp(key, "wp2_lon") == 0) userInput.wp2_lon = parseInt32(val);
            else if (strcmp(key, "wp3_lat") == 0) userInput.wp3_lat = parseInt32(val);
            else if (strcmp(key, "wp3_lon") == 0) userInput.wp3_lon = parseInt32(val);
            else if (strcmp(key, "wp4_lat") == 0) userInput.wp4_lat = parseInt32(val);
            else if (strcmp(key, "wp4_lon") == 0) userInput.wp4_lon = parseInt32(val);
            else if (strcmp(key, "wp5_lat") == 0) userInput.wp5_lat = parseInt32(val);
            else if (strcmp(key, "wp5_lon") == 0) userInput.wp5_lon = parseInt32(val);
        }
    }

    file.close();
    return true;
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

    if (!LittleFS.begin()) {
        Serial.println("[WARN] No se pudo montar LittleFS.");
    } else {
        if (loadConfigFile("/config.ini", g_webServerConfig, g_userInput)) {
            Serial.println("[CFG] Configuración cargada desde /config.ini.");
        } else {
            Serial.println("[WARN] No se pudo leer /config.ini; se usan valores por defecto.");
        }
        // LittleFS.end(); // Descomentar si se desea desmontar el FS tras leer la configuración
    }

    sd.begin();
    // sdMounted = sd.begin();
    // if (!sdMounted) {
    //     Serial.println("[SD] Error: No se pudo inicializar la tarjeta SD (Comprobar inserción).");
    // } else {
    //     if (navStorage.beginSession("/telemetria")) {
    //         Serial.println("[SD] Fichero de registro de sesión preparado para escritura.");
    //     } else {
    //         Serial.println("[ERROR] No se pudo abrir el archivo de log en la SD.");
    //     }
    // }

    if (!imuManager.begin()) {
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
    //oled.setLine(1, sdMounted ? "Buscando GPS..." : "Error tarjeta SD");
    oled.setLine(1, sd.isMounted() ? "Buscando GPS..." : "Error tarjeta SD");
    oled.update();

    Serial.println("--- SISTEMA LISTO Y EN BUCLE DE ADQUISICIÓN ---\n");
}

void loop() {
    unsigned long currentMillis = millis();

    webServerManager.update();
    imuManager.update();

    if (gpsManager.update()) {
        // navStorage.updateDateFromNmea(gpsManager.lastNmeaDate());

        buildTelemetryMsg(currentTelemetry, gpsManager, imuManager, navStorage.currentTxId());
        navStorage.setDate(1795564800U); // 25Nov2026
        size_t written = navStorage.recordTelemetry(currentTelemetry);
        if (written == sizeof(MsgTelemetry)) {
            recordedPackets++;
            recordedMinutes += 1;
        }


        // size_t written = navStorage.logTelemetry(currentTelemetry);
        // if (written == sizeof(MsgTelemetry)) {
        //     recordedPackets++;
        //     recordedMinutes += 1;
        // }

#if DEBUG_GPS
        Serial.printf("[LOG] GPS Trama recibida | Hora cs: %u | Estado: %c\n",
                      gpsManager.lastGpsTimeCentis(), gpsManager.hasFix() ? 'A' : 'V');
#endif
    }

    if (currentMillis - lastDisplayMillis >= REFRESH_INTERVAL_MS) {
        lastDisplayMillis = currentMillis;

        MsgTelemetry txMsg;
        buildTelemetryMsg(txMsg, gpsManager, imuManager, navStorage.currentTxId());
        
        webServerManager.broadcastBinary(reinterpret_cast<const uint8_t*>(&txMsg), sizeof(MsgTelemetry));

        char buf[22];
        uint32_t blockCount = recordedMinutes / 60;
        //unsigned currentFileNum = (sd.fileIndex > 0) ? (unsigned)sd.fileIndex : 0U;

        // if (!sdMounted) {
        //     snprintf(buf, sizeof(buf), "NO SD %02u#%02u",
        //              currentFileNum, static_cast<unsigned>(blockCount));
        // } else if (gpsManager.hasFix()) {
        if (gpsManager.hasFix()) {
            float latDeg = static_cast<float>(txMsg.lat) / 10000000.0f;
            float lonDeg = static_cast<float>(txMsg.lon) / 10000000.0f;

            char ns = (latDeg >= 0.0f) ? 'N' : 'S';
            char ew = (lonDeg >= 0.0f) ? 'E' : 'W';

            float latMin = fabsf(latDeg - static_cast<float>(static_cast<int>(latDeg))) * 60.0f;
            float lonMin = fabsf(lonDeg - static_cast<float>(static_cast<int>(lonDeg))) * 60.0f;

            // snprintf(buf, sizeof(buf), "%02u#%02u %.1f%c %.1f%c",
            //          currentFileNum, static_cast<unsigned>(blockCount),
            //          latMin, ns, lonMin, ew);
            snprintf(buf, sizeof(buf), "%s %.1f%c %.1f%c", sd.status(), latMin, ns, lonMin, ew);

        } else {
            // snprintf(buf, sizeof(buf), "%02u#%02u NOFIX",
            //          currentFileNum, static_cast<unsigned>(blockCount));
            snprintf(buf, sizeof(buf), "%s, NO FIX", sd.status());
        }
        oled.setLine(0, buf);

        float gpsHeading = static_cast<float>(txMsg.cog) / 100.0f;
        float gpsSpeed = static_cast<float>(txMsg.sog) / 100.0f;
        snprintf(buf, sizeof(buf), "Rumbo:%.1f Vel:%.1f", gpsHeading, gpsSpeed);
        oled.setLine(1, buf);

        float uncompHeading = imuManager.getHeadingDeg(false);
        float compHeading = imuManager.getHeadingDeg(true);
        snprintf(buf, sizeof(buf), "Unc:%.1f Comp:%.1f", uncompHeading, compHeading);
        oled.setLine(2, buf);

        snprintf(buf, sizeof(buf), "Roll:%.1f P:%.1f",
                 imuManager.getRollDeg(true), imuManager.getPitchDeg(true));
        oled.setLine(3, buf);

        oled.update();
    }
}