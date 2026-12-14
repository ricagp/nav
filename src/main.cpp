#include <Arduino.h>
#include <cstdio>
#include <cstring>

#include "sd/e32driver_sd.h"
#include "flash/e32driver_flash.h"
//#include "gps/e32driver_gps_bz181.h"
#include "gps/e32driver_gps_neo6m.h"
#include "display/e32driver_display_ssd1306.h"
#include "imu/e32driver_imu_lsm303.h"
#if defined(USE_COMMS_BLE)
  #include "comms/e32driver_comms_ble.h"
#else
  #include "comms/e32driver_comms_wifi.h"
#endif

#include "NavManager.h"

//--- Instancias de drivers y gestores
DriverSd sd(5, SPI, 2000UL); // intervalo de 2s para comprobar si la SD está presente y montada
DriverFlash flash;
DriverImuLsm303 imuLsm303(Wire);
DriverImu& imu = imuLsm303;
//DriverGpsBz181 gpsBz181(Serial2, 100UL, 5U); // 100ms, 5 muestras para filtrar la posición
//DriverGps& gps = gpsBz181;
DriverGpsNeo6m gpsNeo6m(Serial2, 1000UL, 2U); // 1segundo, 2 muestras para filtrar la posición
DriverGps& gps = gpsNeo6m;

DriverDisplaySsd1306 oled(0x3C, 250UL); // intervalo de refresco de 250ms

#if defined(USE_COMMS_BLE)
  DriverCommsBle bleComms;
  DriverComms& comms = bleComms;
#else
  DriverCommsWifi wifiComms;
  DriverComms& comms = wifiComms;
#endif

Driver* const kDrivers[] = {&flash, &sd, &imu, &gps, &comms, &oled};

constexpr size_t kDriverCount = sizeof(kDrivers) / sizeof(kDrivers[0]);

static bool sendBinaryToClients(const uint8_t* data, size_t length) {
    if (data == nullptr || length == 0) {
        return false;
    }
    return comms.sendBinary(data, length);
}

NavManager navManager(&sendBinaryToClients, sd, &gps, &imu);

void EspRecvMsg(const uint8_t* data, size_t length) {
    if (data == nullptr || length < sizeof(uint32_t)) {
        Serial.printf("[ERR][COMMS] Trama vacia o demasiado corta (len=%u)\n",
                      static_cast<unsigned>(length));
        return;
    }

    uint32_t msgId = 0u;
    std::memcpy(&msgId, data, sizeof(msgId));

    if (is_msg_ui(msgId)) {
        if (length != sizeof(MsgUI)) {
            Serial.printf("[ERR][COMMS] MsgUI con tamano inadecuado: %u bytes (esperados %u)\n",
                          static_cast<unsigned>(length),
                          static_cast<unsigned>(sizeof(MsgUI)));
            return;
        }
        navManager.SrvRecvUI(data, length);
    } else if (is_msg_tel(msgId)) {
        Serial.printf("[ERR][COMMS] Mensaje de telemetria no esperado desde cliente (len=%u)\n",
                      static_cast<unsigned>(length));
    } else {
        Serial.printf("[ERR][COMMS] msg_id no reconocido: 0x%08X (len=%u)\n",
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

void logDriversStatus() {
    static bool firstTime = true;
    static unsigned int lastErr[kDriverCount] = {0u};
    static char lastStatus0[kDriverCount][32] = {{'\0'}};
    static char lastStatus1[kDriverCount][32] = {{'\0'}};
    static char lastStatus2[kDriverCount][32] = {{'\0'}};

    for (size_t i = 0; i < kDriverCount; ++i) {
        const Driver* drv = kDrivers[i];
        if (drv == nullptr) {
            continue;
        }

        const unsigned int err = drv->getError();

        const char* s0 = drv->getStatus(0);
        const char* s1 = drv->getStatus(1);
        const char* s2 = drv->getStatus(2);
        if (s0 == nullptr) s0 = "";
        if (s1 == nullptr) s1 = "";
        if (s2 == nullptr) s2 = "";

        const bool statusChanged = (std::strcmp(lastStatus0[i], s0) != 0) ||
                                   (std::strcmp(lastStatus1[i], s1) != 0) ||
                                   (std::strcmp(lastStatus2[i], s2) != 0);

        if (firstTime || lastErr[i] != err || statusChanged) {
            lastErr[i] = err;
            std::snprintf(lastStatus0[i], sizeof(lastStatus0[i]), "%s", s0);
            std::snprintf(lastStatus1[i], sizeof(lastStatus1[i]), "%s", s1);
            std::snprintf(lastStatus2[i], sizeof(lastStatus2[i]), "%s", s2);

            Serial.printf("[DRV] #%u type='%s' model='%s' s0='%s' s1='%s' s2='%s' err=%u (%s)\n",
                          static_cast<unsigned>(i),
                          drv->getType(),
                          drv->getModel(),
                          lastStatus0[i],
                          lastStatus1[i],
                          lastStatus2[i],
                          err,
                          drv->decodeError());
        }
    }

    firstTime = false;
    char buf[48];
    char latStr[20];
    char lonStr[20];

    //gps.getLat(latStr, sizeof(latStr));
    //gps.getLon(lonStr, sizeof(lonStr));

    std::snprintf(buf, sizeof(buf), "%s %s %s", sd.getType(), sd.decodeError(), sd.getStatus()); oled.setLine(0, buf);
    std::snprintf(buf, sizeof(buf), "%s %s %s", comms.getType(), comms.decodeError(), comms.getStatus()); oled.setLine(1, buf);
    std::snprintf(buf, sizeof(buf), "%s %s %s", gps.getType(), gps.decodeError(), gps.getStatus()); oled.setLine(2, buf);
    std::snprintf(buf, sizeof(buf), "%s %s %s", imuLsm303.getType(), imuLsm303.decodeError(), imuLsm303.getStatus()); oled.setLine(3, buf);
    
}
}



void updateDisplayTelemetry() {
    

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

    if (imu.begin()) {
        imu.calibrate();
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

    //gpsBz181.setup(16, 17, DriverGpsBz181::DEFAULT_BAUD_RATE);
    //if (gpsBz181.begin()) {
        //gpsNeo6m.configure(false);
    //}
    gpsNeo6m.setup(16,17);
    gpsNeo6m.begin();
    
    oled.setLine(0, "Sistema Listo");
    oled.setLine(1, sd.decodeError());
    oled.flush();
    logDriversStatus();

    Serial.println("--- SISTEMA LISTO Y EN BUCLE DE ADQUISICIÓN ---\n");
}

//------------------------------

void loop() {
    for (size_t i = 0; i < kDriverCount; ++i) {
        Driver* drv = kDrivers[i];
        if (drv != nullptr) {
            drv->loop();
        }
    }

    navManager.loop();
    logDriversStatus();
}