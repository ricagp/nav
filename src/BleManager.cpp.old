#include "BleManager.h"
#include <string>
#include <string.h>

namespace {
BleManager* g_activeBleManager = nullptr;
} // namespace

class BleServerCallbacks : public NimBLEServerCallbacks {
public:
    explicit BleServerCallbacks(BleManager& owner) : _owner(owner) {}

    void onConnect(NimBLEServer* pServer, NimBLEConnInfo& connInfo) override {
        (void)pServer;
        (void)connInfo;
        _owner.handleClientConnected();
    }

    void onDisconnect(NimBLEServer* pServer, NimBLEConnInfo& connInfo, int reason) override {
        (void)pServer;
        (void)connInfo;
        (void)reason;
        _owner.handleClientDisconnected();
    }

private:
    BleManager& _owner;
};

class BleWriteCallbacks : public NimBLECharacteristicCallbacks {
public:
    explicit BleWriteCallbacks(BleManager& owner) : _owner(owner) {}

    void onWrite(NimBLECharacteristic* pCharacteristic, NimBLEConnInfo& connInfo) override {
        (void)connInfo;
        if (pCharacteristic == nullptr) {
            return;
        }
        std::string rxValue = pCharacteristic->getValue();
        if (rxValue.empty()) {
            Serial.println("[BLE][RX] Escritura vacia");
            return;
        }
        _owner.handleWriteData(
            reinterpret_cast<const uint8_t*>(rxValue.data()),
            rxValue.length()
        );
    }

private:
    BleManager& _owner;
};

BleManager::BleManager() {
    strlcpy(deviceName, DEFAULT_DEVICE_NAME, sizeof(deviceName));
    strlcpy(serviceUuid, DEFAULT_SERVICE_UUID, sizeof(serviceUuid));
    strlcpy(notifyCharUuid, DEFAULT_NOTIFY_UUID, sizeof(notifyCharUuid));
    strlcpy(writeCharUuid, DEFAULT_WRITE_UUID, sizeof(writeCharUuid));
}

void BleManager::setOnBinaryReceive(BinaryRecvCallback cb) {
    _onBinaryRecv = cb;
}

bool BleManager::isConnected() const {
    return _deviceConnected;
}

bool BleManager::begin() {
    g_activeBleManager = this;
    _deviceConnected = false;
    _wasConnected = false;

    if (!_initialized) {
        NimBLEDevice::init(deviceName);
        _initialized = true;
    } else {
        NimBLEDevice::setDeviceName(deviceName);
    }

    NimBLEDevice::setPower(txPowerDbm);

    _server = NimBLEDevice::createServer();
    if (_server == nullptr) {
        Serial.println("[BLE] Error al crear NimBLEServer");
        return false;
    }
    _server->setCallbacks(new BleServerCallbacks(*this));

    _service = _server->createService(serviceUuid);
    if (_service == nullptr) {
        Serial.println("[BLE] Error al crear NimBLEService");
        return false;
    }

    _notifyChar = _service->createCharacteristic(
        notifyCharUuid,
        NIMBLE_PROPERTY::NOTIFY
    );

    _writeChar = _service->createCharacteristic(
        writeCharUuid,
        NIMBLE_PROPERTY::WRITE | NIMBLE_PROPERTY::WRITE_NR
    );
    _writeChar->setCallbacks(new BleWriteCallbacks(*this));

    NimBLEAdvertising* advertising = NimBLEDevice::getAdvertising();
    advertising->addServiceUUID(serviceUuid);
    advertising->enableScanResponse(true);
    advertising->start();

    Serial.printf("[BLE] Iniciado '%s' anunciando servicio %s\n", deviceName, serviceUuid);
    return true;
}

void BleManager::update() {
    if (!_deviceConnected && _wasConnected) {
        delay(50);
        NimBLEDevice::startAdvertising();
        Serial.println("[BLE] Advertising reiniciado");
        _wasConnected = false;
    } else if (_deviceConnected && !_wasConnected) {
        _wasConnected = true;
    }
}

void BleManager::stop() {
    _deviceConnected = false;
    _wasConnected = false;
    if (_initialized) {
        NimBLEDevice::deinit(true);
        _initialized = false;
    }
    _server = nullptr;
    _service = nullptr;
    _notifyChar = nullptr;
    _writeChar = nullptr;
    if (g_activeBleManager == this) {
        g_activeBleManager = nullptr;
    }
    Serial.println("[BLE] Stack BLE detenido");
}

bool BleManager::sendBinary(const uint8_t* data, size_t length) {
    if (!_deviceConnected || _notifyChar == nullptr || data == nullptr || length == 0) {
        return false;
    }
    _notifyChar->setValue(data, length);
    _notifyChar->notify();
    return true;
}

void BleManager::handleClientConnected() {
    _deviceConnected = true;
    Serial.println("[BLE] Cliente conectado");
}

void BleManager::handleClientDisconnected() {
    _deviceConnected = false;
    Serial.println("[BLE] Cliente desconectado");
}

void BleManager::handleWriteData(const uint8_t* data, size_t length) {
    if (data == nullptr || length == 0) {
        return;
    }
    if (_onBinaryRecv != nullptr) {
        _onBinaryRecv(data, length);
    }
}