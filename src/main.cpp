#include <Arduino.h>
#include <NimBLEDevice.h>
#include <stdint.h>
#include <string>
#include <string.h>

// UUIDs de prueba (mantén los mismos que en el index.html)
static constexpr const char* SERVICE_UUID     = "4fafc201-1fb5-459e-8fcc-c5c9c331914b";
static constexpr const char* NOTIFY_CHAR_UUID = "beb5483e-36e1-4688-b7f5-ea07361b26a8"; // ESP32 -> Móvil
static constexpr const char* WRITE_CHAR_UUID  = "1c95d5e3-d8f7-413a-bf3d-7a2e5d7be87e"; // Móvil -> ESP32
static constexpr const char* DEVICE_NAME      = "ISHA_BLE_PoC";

static NimBLEServer*         g_server        = nullptr;
static NimBLECharacteristic* g_notifyChar    = nullptr;
static NimBLECharacteristic* g_writeChar     = nullptr;
static volatile bool      g_deviceConnected = false;
static volatile bool      g_oldConnected  = false;
static uint32_t           g_counter       = 0;
static unsigned long      g_lastNotifyMs  = 0;

class PoCServerCallbacks : public NimBLEServerCallbacks {
    void onConnect(NimBLEServer* pServer, NimBLEConnInfo& connInfo) override {
        (void)pServer;
        (void)connInfo;
        g_deviceConnected = true;
        Serial.println("[BLE][NimBLE] Cliente conectado");
    }

    void onDisconnect(NimBLEServer* pServer, NimBLEConnInfo& connInfo, int reason) override {
        (void)pServer;
        (void)connInfo;
        (void)reason;
        g_deviceConnected = false;
        Serial.println("[BLE][NimBLE] Cliente desconectado");
    }
};

class PoCWriteCallbacks : public NimBLECharacteristicCallbacks {
    void onWrite(NimBLECharacteristic* pCharacteristic, NimBLEConnInfo& connInfo) override {
        (void)connInfo;
        std::string rxValue = pCharacteristic->getValue();
        size_t len = rxValue.length();
        if (len == 0) {
            Serial.println("[BLE][NimBLE][RX] Escritura vacia");
            return;
        }

        const uint8_t* raw = reinterpret_cast<const uint8_t*>(rxValue.data());
        Serial.printf("[BLE][NimBLE][RX] Recibidos %u bytes | Texto: %.*s\n",
                      static_cast<unsigned>(len),
                      static_cast<int>(len),
                      rxValue.c_str());

        Serial.print("[BLE][NimBLE][RX] HEX: ");
        for (size_t i = 0; i < len; ++i) {
            Serial.printf("%02X ", raw[i]);
        }
        Serial.println();
    }
};

void setup() {
    Serial.begin(115200);
    delay(500);
    Serial.println("\n--- INICIANDO POC NIMBLE ESP32 ---");

    NimBLEDevice::init(DEVICE_NAME);
    // Opcional: ajustar potencia TX BLE
    // NimBLEDevice::setPower(ESP_PWR_LVL_P3);

    g_server = NimBLEDevice::createServer();
    g_server->setCallbacks(new PoCServerCallbacks());

    NimBLEService* service = g_server->createService(SERVICE_UUID);

    // Característica de notificación (ESP32 -> Móvil)
    g_notifyChar = service->createCharacteristic(
        NOTIFY_CHAR_UUID,
        NIMBLE_PROPERTY::NOTIFY
    );

    // Característica de escritura (Móvil -> ESP32)
    g_writeChar = service->createCharacteristic(
        WRITE_CHAR_UUID,
        NIMBLE_PROPERTY::WRITE | NIMBLE_PROPERTY::WRITE_NR
    );
    g_writeChar->setCallbacks(new PoCWriteCallbacks());

    //service->start();

    NimBLEAdvertising* advertising = NimBLEDevice::getAdvertising();
    advertising->addServiceUUID(SERVICE_UUID);
    advertising->enableScanResponse(true);
    advertising->start();

    Serial.printf("[BLE][NimBLE] Anunciando '%s' con servicio %s\n", DEVICE_NAME, SERVICE_UUID);
}

void loop() {
    const unsigned long now = millis();

    // Al desconectarse, reanunciar para permitir reconexión
    if (!g_deviceConnected && g_oldConnected) {
        delay(200);
        NimBLEDevice::startAdvertising();
        Serial.println("[BLE][NimBLE] Advertising reiniciado");
        g_oldConnected = false;
    }

    if (g_deviceConnected && !g_oldConnected) {
        g_oldConnected = true;
    }

    // Envío periódico de prueba cada 1000 ms (contador uint32_t en little-endian)
    if (g_deviceConnected && (now - g_lastNotifyMs >= 1000UL)) {
        g_lastNotifyMs = now;
        g_counter++;

        uint8_t payload[4];
        memcpy(payload, &g_counter, sizeof(g_counter));

        g_notifyChar->setValue(payload, sizeof(payload));
        g_notifyChar->notify();

        Serial.printf("[BLE][NimBLE][TX] Notificado contador = %lu\n", static_cast<unsigned long>(g_counter));
    }
}