#include <Arduino.h>
//#include <math.h>
#include <string.h>
//#include "SensorTypes.h"

//NavState g_NavState;

//#include "MicroSdManager.h"
#include "sd/e32driver_sd.h"
//#include "NavStorage.h"
//#include "ImuManager.h"
#include "ImuManagerLsm303.h"
//#include "GpsManagerNeo6m.h"
// Cabeceras y objetos
#include "gps/e32driver_gps_neo6m.h"


#include "Ssd1306Manager.h"
// #include "WebServerManager.h"
#include "BleManager.h"
#include "NavManager.h"

//---
DriverSd sd(5);
//NavStorage navStorage(sd);
Lsm303Manager imuLsm303(Wire);
ImuManager& imuManager = imuLsm303;
//GpsManagerNeo6m gpsNeo6m(Serial2);
//GpsManager& gpsManager = gpsNeo6m;
DriverGpsNeo6m gpsNeo6m(Serial2);
DriverGps& gpsManager = gpsNeo6m;

Ssd1306Manager oled(0x3C);
// WebServerManager webServerManager;
BleManager bleManager;

static bool sendBinaryToClients(const uint8_t* data, size_t length) {
    if (data == nullptr || length == 0) {
        return false;
    }
    // webServerManager.broadcastBinary(data, length);
    // return true;
    return bleManager.sendBinary(data, length);
}

NavManager navManager(&sendBinaryToClients, sd);

void EspRecvMsg(const uint8_t* data, size_t length) {
    if (data == nullptr || length < sizeof(uint32_t)) {
        Serial.printf("[ERR][BLE] Trama vacia o demasiado corta (len=%u)\n",
                      static_cast<unsigned>(length));
        return;
    }

    uint32_t msgId = 0u;
    std::memcpy(&msgId, data, sizeof(msgId));

    if (is_msg_ui(msgId)) {
        if (length != sizeof(MsgUI)) {
            Serial.printf("[ERR][BLE] MsgUI con tamano inadecuado: %u bytes (esperados %u)\n",
                          static_cast<unsigned>(length),
                          static_cast<unsigned>(sizeof(MsgUI)));
            return;
        }
        navManager.SrvRecvUI(data, length);
    } else if (is_msg_tel(msgId)) {
        Serial.printf("[ERR][BLE] Mensaje de telemetria no esperado desde cliente (len=%u)\n",
                      static_cast<unsigned>(length));
    } else {
        Serial.printf("[ERR][BLE] msg_id no reconocido: 0x%08X (len=%u)\n",
                      static_cast<unsigned>(msgId),
                      static_cast<unsigned>(length));
    }
}

//------------------------------- fichero de configuracion

#include <LittleFS.h>
#include <cctype>
#include <cstdlib>
#include <cstring>

namespace { // namespace anónimo: visible solo dentro de este .cpp

enum class Section {
    None,
    WebServer,
    Waypoints
};

void trimInPlace(char* str) {
    if (!str) return;

    char* start = str;
    while (*start && std::isspace(static_cast<unsigned char>(*start))) {
        ++start;
    }
    if (start != str) {
        std::memmove(str, start, std::strlen(start) + 1);
    }

    size_t len = std::strlen(str);
    while (len > 0 && std::isspace(static_cast<unsigned char>(str[len - 1]))) {
        str[--len] = '\0';
    }
}

int32_t parseInt32(const char* val) {
    return static_cast<int32_t>(std::strtol(val, nullptr, 10));
}

} // namespace

// bool loadConfigFile(const char* path, WebServerManager& webServerManager, NavManager& navManager) {
bool loadConfigFile(const char* path, BleManager& bleManager, NavManager& navManager) {
    (void)bleManager;
    File file = LittleFS.open(path, "r");
    if (!file) {
        return false;
    }

    Section currentSection = Section::None;
    char lineBuffer[128];

    int32_t wpLat[6] = {0};
    int32_t wpLon[6] = {0};
    bool wpSet[6]    = {false};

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
            char* endBracket = std::strchr(lineBuffer, ']');
            if (endBracket != nullptr) {
                *endBracket = '\0';
                char* secName = lineBuffer + 1;
                trimInPlace(secName);

                if (std::strcmp(secName, "WebServer") == 0) {
                    currentSection = Section::WebServer;
                } else if (std::strcmp(secName, "Waypoints") == 0) {
                    currentSection = Section::Waypoints;
                } else {
                    currentSection = Section::None;
                }
            }
            continue;
        }

        char* eq = std::strchr(lineBuffer, '=');
        if (eq == nullptr) {
            continue;
        }

        *eq = '\0';
        char* key = lineBuffer;
        char* val = eq + 1;
        trimInPlace(key);
        trimInPlace(val);

        if (currentSection == Section::WebServer) {
            // if (std::strcmp(key, "ssid") == 0) {
            //     std::strncpy(webServerManager.ssid, val, sizeof(webServerManager.ssid) - 1);
            //     webServerManager.ssid[sizeof(webServerManager.ssid) - 1] = '\0';
            // } else if (std::strcmp(key, "password") == 0) {
            //     std::strncpy(webServerManager.password, val, sizeof(webServerManager.password) - 1);
            //     webServerManager.password[sizeof(webServerManager.password) - 1] = '\0';
            // } else if (std::strcmp(key, "tx_power") == 0) {
            //     webServerManager.txPower = std::atoi(val);
            // } else if (std::strcmp(key, "ip") == 0) {
            //     std::strncpy(webServerManager.ip, val, sizeof(webServerManager.ip) - 1);
            //     webServerManager.ip[sizeof(webServerManager.ip) - 1] = '\0';
            // } else if (std::strcmp(key, "gateway") == 0) {
            //     std::strncpy(webServerManager.gateway, val, sizeof(webServerManager.gateway) - 1);
            //     webServerManager.gateway[sizeof(webServerManager.gateway) - 1] = '\0';
            // } else if (std::strcmp(key, "subnet") == 0) {
            //     std::strncpy(webServerManager.subnet, val, sizeof(webServerManager.subnet) - 1);
            //     webServerManager.subnet[sizeof(webServerManager.subnet) - 1] = '\0';
            // }
        } else if (currentSection == Section::Waypoints) {
            if (std::strcmp(key, "wp0_lat") == 0)      { wpLat[0] = parseInt32(val); wpSet[0] = true; }
            else if (std::strcmp(key, "wp0_lon") == 0) { wpLon[0] = parseInt32(val); wpSet[0] = true; }
            else if (std::strcmp(key, "wp1_lat") == 0) { wpLat[1] = parseInt32(val); wpSet[1] = true; }
            else if (std::strcmp(key, "wp1_lon") == 0) { wpLon[1] = parseInt32(val); wpSet[1] = true; }
            else if (std::strcmp(key, "wp2_lat") == 0) { wpLat[2] = parseInt32(val); wpSet[2] = true; }
            else if (std::strcmp(key, "wp2_lon") == 0) { wpLon[2] = parseInt32(val); wpSet[2] = true; }
            else if (std::strcmp(key, "wp3_lat") == 0) { wpLat[3] = parseInt32(val); wpSet[3] = true; }
            else if (std::strcmp(key, "wp3_lon") == 0) { wpLon[3] = parseInt32(val); wpSet[3] = true; }
            else if (std::strcmp(key, "wp4_lat") == 0) { wpLat[4] = parseInt32(val); wpSet[4] = true; }
            else if (std::strcmp(key, "wp4_lon") == 0) { wpLon[4] = parseInt32(val); wpSet[4] = true; }
            else if (std::strcmp(key, "wp5_lat") == 0) { wpLat[5] = parseInt32(val); wpSet[5] = true; }
            else if (std::strcmp(key, "wp5_lon") == 0) { wpLon[5] = parseInt32(val); wpSet[5] = true; }
        }
    }

    for (uint8_t i = 0; i < 6; ++i) {
        if (wpSet[i]) {
            navManager.setWaypoint(i, wpLat[i], wpLon[i]);
        }
    }

    file.close();
    return true;
}


//------------------------------ setup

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
        // if (loadConfigFile("/config.ini", webServerManager, navManager)) {
        if (loadConfigFile("/config.ini", bleManager, navManager)) {
            Serial.println("[CFG] Configuración cargada desde /config.ini.");
        } else {
            Serial.println("[WARN] No se pudo leer /config.ini; se usan valores por defecto.");
        }
        // LittleFS.end(); // Descomentar si se desea desmontar el FS tras leer la configuración
    }

    sd.begin();

    if (!imuManager.begin()) {
        Serial.println("[ERROR] No se pudo detectar el sensor LSM303.");
    } else {
        Serial.println("[IMU] Sensor LSM303 inicializado y calibrado correctamente.");
    }

    // webServerManager.setOnBinaryReceive(EspRecvMsg);
    // if (!webServerManager.begin()) {
    //     Serial.println("[ERROR] Fallo al iniciar WebServerManager / LittleFS.");
    // }

    bleManager.setOnBinaryReceive(EspRecvMsg);
    if (!bleManager.begin()) {
        Serial.println("[ERROR] Fallo al iniciar BleManager.");
    }

    //gpsManager.begin(16, 17, 9600);
    //Serial.println("[GPS] GpsManager iniciado. Esperando cobertura de satélites...");
    gpsManager.setup(16, 17, 9600);
    if (!gpsManager.begin()) {
        Serial.println("[ERROR] Fallo al iniciar DriverGpsNeo6m.");
    } else {
        Serial.println("[GPS] DriverGpsNeo6m iniciado. Esperando cobertura de satélites...");
    }

    oled.setLine(0, "Sistema Listo");
    oled.setLine(1, sd.isMounted() ? "Buscando GPS..." : "Error tarjeta SD");
    oled.update();

    Serial.println("--- SISTEMA LISTO Y EN BUCLE DE ADQUISICIÓN ---\n");
}

//------------------------------

#ifndef DISPLAY_INTERVAL_MS
#define DISPLAY_INTERVAL_MS 250UL
#endif

#ifndef DEBUG_GPS
#define DEBUG_GPS 0
#endif

namespace {
constexpr unsigned long REFRESH_INTERVAL_MS = static_cast<unsigned long>(DISPLAY_INTERVAL_MS);
unsigned long lastDisplayMillis = 0UL;
} // namespace

void loop() {
    const uint32_t currentMillis = millis();

    // webServerManager.update();
    bleManager.update();
    // En loop():
    if (gpsManager.loop()) {
        if (gpsManager.hasFix() && gpsManager.unixTime > 0u) {
            navManager.SetDate(gpsManager.unixTime);
        }

        navManager.setGpsData(currentMillis, gpsManager);
    }

    //if (gpsManager.update()) {
    //    if (gpsManager.hasFix() && gpsManager.unixTime > 0u) {
    //        navManager.SetDate(gpsManager.unixTime);
    //    }
    //    navManager.setGpsData(currentMillis, gpsManager);


    if (imuManager.update()) {
        navManager.setImuData(currentMillis, imuManager);
    }

    navManager.loop(currentMillis);

    if (currentMillis - lastDisplayMillis >= REFRESH_INTERVAL_MS) {
        lastDisplayMillis = currentMillis;

        char buf[32];

        if (gpsManager.hasFix()) {
            const float latDeg = static_cast<float>(gpsManager.latE7) / 10000000.0f;
            const float lonDeg = static_cast<float>(gpsManager.lonE7) / 10000000.0f;

            const char ns = (latDeg >= 0.0f) ? 'N' : 'S';
            const char ew = (lonDeg >= 0.0f) ? 'E' : 'W';

            const float latMin = std::fabs(latDeg - static_cast<float>(static_cast<int>(latDeg))) * 60.0f;
            const float lonMin = std::fabs(lonDeg - static_cast<float>(static_cast<int>(lonDeg))) * 60.0f;

            std::snprintf(buf, sizeof(buf), "%s %.1f%c %.1f%c", sd.status(), latMin, ns, lonMin, ew);
        } else {
            std::snprintf(buf, sizeof(buf), "%s, NO FIX", sd.status());
        }
        oled.setLine(0, buf);

        const float gpsHeading = static_cast<float>(gpsManager.cogCentis) / 100.0f;
        const float gpsSpeed = static_cast<float>(gpsManager.sogCentis) / 100.0f;
        std::snprintf(buf, sizeof(buf), "Rumbo:%.1f Vel:%.1f", gpsHeading, gpsSpeed);
        oled.setLine(1, buf);

        // const float uncompHeading = imuManager.getHeadingDeg(false);
        // const float compHeading = imuManager.getHeadingDeg(true);
        // std::snprintf(buf, sizeof(buf), "Unc:%.1f Comp:%.1f", uncompHeading, compHeading);
        // oled.setLine(2, buf);

        // std::snprintf(buf, sizeof(buf), "Roll:%.1f P:%.1f",
        //               imuManager.getRollDeg(true), imuManager.getPitchDeg(true));
        // oled.setLine(3, buf);

        oled.update();
    }
}