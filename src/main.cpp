#include <Arduino.h>
#include <cmath>
#include <cstdio>
#include <cstring>

#include "sd/e32driver_sd.h"
#include "flash/e32driver_flash.h"
// #include "gps/e32driver_gps_neo6m.h"
#include "gps/e32driver_gps_bz181.h"
#include "display/e32driver_display_Ssd1306.h"
#include "imu/e32driver_imu_lsm303.h"
#if defined(USE_COMMS_BLE)
  #include "comms/e32driver_comms_ble.h"
#else
  #include "comms/e32driver_comms_wifi.h"
#endif

#include "NavManager.h"

//--- Instancias de drivers y gestores
#ifndef SD_CHECK_INTERVAL_MS
#define SD_CHECK_INTERVAL_MS 2000UL
#endif

DriverSd sd(5, SPI, static_cast<uint32_t>(SD_CHECK_INTERVAL_MS));
DriverFlash flash;
DriverImuLsm303 imuLsm303(Wire);
DriverImu& imuManager = imuLsm303;

#ifndef GPS_SAMPLE_COUNT
#define GPS_SAMPLE_COUNT 5U
#endif

// DriverGpsNeo6m gpsNeo6m(Serial2, 0UL, static_cast<uint8_t>(GPS_SAMPLE_COUNT));
DriverGpsBz181 gpsBz181(Serial2, 0UL, static_cast<uint8_t>(GPS_SAMPLE_COUNT));
// DriverGps& gpsManager = gpsNeo6m;
DriverGps& gpsManager = gpsBz181;

#ifndef DISPLAY_INTERVAL_MS
#define DISPLAY_INTERVAL_MS 250UL
#endif

DriverDisplaySsd1306 oled(0x3C, static_cast<uint32_t>(DISPLAY_INTERVAL_MS));

#if defined(USE_COMMS_BLE)
  DriverCommsBle bleComms;
  DriverComms& comms = bleComms;
#else
  DriverCommsWifi wifiComms;
  DriverComms& comms = wifiComms;
#endif

static bool sendBinaryToClients(const uint8_t* data, size_t length) {
    if (data == nullptr || length == 0) {
        return false;
    }
    return comms.sendBinary(data, length);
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

namespace {

void applyWaypointsFromFlash(const DriverFlash& cfg, NavManager& nav) {
    char latKey[16];
    char lonKey[16];

    for (uint8_t i = 0; i < 6; ++i) {
        std::snprintf(latKey, sizeof(latKey), "wp%u_lat", static_cast<unsigned>(i));
        std::snprintf(lonKey, sizeof(lonKey), "wp%u_lon", static_cast<unsigned>(i));

        const bool hasLat = cfg.hasKey("Waypoints", latKey);
        const bool hasLon = cfg.hasKey("Waypoints", lonKey);
        if (hasLat || hasLon) {
            const int32_t lat = cfg.getInt32("Waypoints", latKey, 0);
            const int32_t lon = cfg.getInt32("Waypoints", lonKey, 0);
            nav.setWaypoint(i, lat, lon);
        }
    }
}

void logSdStatus() {
    static int lastStatus = -1;
    const int currentStatus = sd.getStatusCode();

    if (currentStatus == lastStatus) {
        return;
    }
    lastStatus = currentStatus;

    if (sd.hasError()) {
        Serial.printf("[SD] Estado='%s' Tipo='%s' Error=%u (%s)\n",
                      sd.getStatus(0),
                      sd.getStatus(1),
                      sd.getError(),
                      sd.decodeError());
    } else {
        Serial.printf("[SD] Estado='%s' Tipo='%s'\n",
                      sd.getStatus(0),
                      sd.getStatus(1));
    }
}

void logGpsErrorIfChanged() {
    static DriverGps::ErrorCode lastErr = DriverGps::GPS_ERR_OK;
    const DriverGps::ErrorCode currentErr = gpsManager.getGpsError();

    if (currentErr == lastErr) {
        return;
    }
    lastErr = currentErr;

    if (currentErr != DriverGps::GPS_ERR_OK) {
        Serial.printf("[GPS][ERR] Codigo=%u (%s)\n",
                      static_cast<unsigned>(currentErr),
                      gpsManager.getGpsErrorLiteral());
    }
}

void updateDisplayTelemetry() {
    char buf[48];
    char latStr[20];
    char lonStr[20];

    gpsManager.getLat(latStr, sizeof(latStr));
    gpsManager.getLon(lonStr, sizeof(lonStr));

    std::snprintf(buf, sizeof(buf), "%s %s %s", sd.getStatus(), latStr, lonStr);
    oled.setLine(0, buf);

    const float gpsHeading = static_cast<float>(gpsManager.cogCentis) / 100.0f;
    const float gpsSpeed = static_cast<float>(gpsManager.sogCentis) / 100.0f;
    std::snprintf(buf, sizeof(buf), "Rumbo:%.1f Vel:%.1f", gpsHeading, gpsSpeed);
    oled.setLine(1, buf);
}

} // namespace

//------------------------------ setup

void setup() {
    Serial.begin(115200);
    Wire.begin();
    delay(1000);
    Serial.println("\n--- INICIANDO SISTEMA DE TELEMETRÍA MARINA ESP32 ---");

    if (!oled.begin()) {
        Serial.println("[WARN] No se pudo inicializar DriverDisplaySsd1306.");
    } else {
        oled.setLine(0, "Iniciando sistema...");
        oled.setLine(1, "Espere por favor...");
        oled.flush();
    }

    bool configLoaded = false;
    if (!flash.begin()) {
        Serial.println("[WARN] No se pudo montar LittleFS mediante DriverFlash.");
    } else if (!flash.loadIni("/config.ini")) {
        Serial.println("[WARN] No se pudo leer /config.ini desde DriverFlash.");
    } else {
        applyWaypointsFromFlash(flash, navManager);
        configLoaded = true;
        Serial.printf("[CFG] Configuración cargada desde /config.ini (%u entradas).\n",
                      static_cast<unsigned>(flash.entryCount()));
    }

    sd.begin();
    logSdStatus();

    if (!imuManager.begin()) {
        Serial.println("[ERROR] No se pudo detectar el sensor LSM303.");
    } else if (!imuManager.calibrate()) {
        Serial.println("[WARN] Sensor LSM303 inicializado, pero falló la calibración.");
    } else {
        Serial.println("[IMU] Sensor LSM303 inicializado y calibrado correctamente.");
    }

    if (configLoaded) {
#if defined(USE_COMMS_BLE)
        const char* bleName = flash.hasKey("Ble", "device_name")
                                  ? flash.getString("Ble", "device_name", "")
                                  : nullptr;
        const char* bleSvcUuid = flash.hasKey("Ble", "service_uuid")
                                     ? flash.getString("Ble", "service_uuid", "")
                                     : nullptr;
        const char* bleNotifyUuid = flash.hasKey("Ble", "notify_uuid")
                                        ? flash.getString("Ble", "notify_uuid", "")
                                        : nullptr;
        const char* bleWriteUuid = flash.hasKey("Ble", "write_uuid")
                                       ? flash.getString("Ble", "write_uuid", "")
                                       : nullptr;
        const int bleTxPower = static_cast<int>(flash.getInt32("Ble", "tx_power_dbm", 3));

        if (!bleComms.setup(bleName, bleSvcUuid, bleNotifyUuid, bleWriteUuid, bleTxPower)) {
            Serial.println("[ERROR] Configuración BLE inválida o incompleta en /config.ini.");
        } else {
            comms.setOnBinaryReceive(EspRecvMsg);
            if (!comms.begin()) {
                Serial.println("[ERROR] Fallo al iniciar DriverCommsBle.");
            }
        }
#else
        const char* wifiSsid   = flash.getString("WebServer", "ssid", "");
        const char* wifiPass   = flash.getString("WebServer", "password", "");
        const int wifiTxPwr    = static_cast<int>(flash.getInt32("WebServer", "tx_power", 0));
        const char* wifiIp     = flash.getString("WebServer", "ip", "");
        const char* wifiGw     = flash.getString("WebServer", "gateway", "");
        const char* wifiSubnet = flash.getString("WebServer", "subnet", "");

        Serial.println("[CFG][WiFi] Configuración cargada:");
        Serial.printf("  SSID     : '%s'\n", wifiSsid);
        Serial.printf("  Password : '%s'\n", wifiPass);
        Serial.printf("  TX Power : %d\n", wifiTxPwr);
        Serial.printf("  IP       : %s\n", wifiIp);
        Serial.printf("  Gateway  : %s\n", wifiGw);
        Serial.printf("  Subnet   : %s\n", wifiSubnet);

        if (!wifiComms.setup(wifiSsid, wifiPass, wifiTxPwr, wifiIp, wifiGw, wifiSubnet)) {
            Serial.println("[ERROR] Configuración WiFi inválida o incompleta en /config.ini.");
        } else {
            comms.setOnBinaryReceive(EspRecvMsg);
            if (!comms.begin()) {
                Serial.println("[ERROR] Fallo al iniciar DriverCommsWifi.");
            }
        }
#endif
    }

    // gpsManager.setup(16, 17, 9600);
    // if (!gpsManager.begin()) {
    //     Serial.printf("[ERROR] Fallo al iniciar DriverGpsNeo6m: %u (%s)\n",
    //                   static_cast<unsigned>(gpsManager.getGpsError()),
    //                   gpsManager.getGpsErrorLiteral());
    // } else {
    //     Serial.printf("[GPS] DriverGpsNeo6m iniciado (muestras=%u). Esperando cobertura...\n",
    //                   static_cast<unsigned>(gpsManager.getSampleCount()));
    // }

    gpsBz181.setup(16, 17, DriverGpsBz181::DEFAULT_BAUD_RATE);
    if (!gpsBz181.begin()) {
        Serial.printf("[ERROR] Fallo al iniciar DriverGpsBz181: %u (%s)\n",
                      static_cast<unsigned>(gpsBz181.getGpsError()),
                      gpsBz181.getGpsErrorLiteral());
    } else if (!gpsBz181.configure(false)) {
        Serial.printf("[WARN] DriverGpsBz181 iniciado, pero falló configure(false): %u (%s)\n",
                      static_cast<unsigned>(gpsBz181.getGpsError()),
                      gpsBz181.getGpsErrorLiteral());
    } else {
        Serial.printf("[GPS] DriverGpsBz181 iniciado y configurado en RAM (muestras=%u). Esperando cobertura...\n",
                      static_cast<unsigned>(gpsBz181.getSampleCount()));
    }

    oled.setLine(0, "Sistema Listo");
    if (sd.isMounted()) {
        char sdLine[32];
        std::snprintf(sdLine, sizeof(sdLine), "SD: %s (%s)", sd.getStatus(0), sd.getStatus(1));
        oled.setLine(1, sdLine);
    } else {
        oled.setLine(1, sd.decodeError());
    }
    oled.flush();

    Serial.println("--- SISTEMA LISTO Y EN BUCLE DE ADQUISICIÓN ---\n");
}

//------------------------------

void loop() {
    const uint32_t currentMillis = millis();

    sd.loop();
    logSdStatus();

    comms.loop();

    if (gpsManager.loop()) {
        if (gpsManager.hasFix() && gpsManager.unixTime > 0u) {
            navManager.SetDate(gpsManager.unixTime);
        }
        navManager.setGpsData(currentMillis, gpsManager);
    }
    logGpsErrorIfChanged();

    if (imuManager.update()) {
        navManager.setImuData(currentMillis, imuManager);
    }

    navManager.loop(currentMillis);

    updateDisplayTelemetry();
    oled.loop();
}