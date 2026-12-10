#pragma once

#include <Arduino.h>
#include <NimBLEDevice.h>
#include <stddef.h>
#include <stdint.h>
#include "IUpdatable.h"

class BleManager : public IUpdatable {
public:
    using BinaryRecvCallback = void (*)(const uint8_t* data, size_t length);

    static constexpr const char* DEFAULT_DEVICE_NAME    = "ISHA_Boat_BLE";
    static constexpr const char* DEFAULT_SERVICE_UUID   = "4fafc201-1fb5-459e-8fcc-c5c9c331914b";
    static constexpr const char* DEFAULT_NOTIFY_UUID    = "beb5483e-36e1-4688-b7f5-ea07361b26a8";
    static constexpr const char* DEFAULT_WRITE_UUID     = "1c95d5e3-d8f7-413a-bf3d-7a2e5d7be87e";

    char deviceName[32] = "";
    char serviceUuid[40] = "";
    char notifyCharUuid[40] = "";
    char writeCharUuid[40] = "";
    int txPowerDbm = 3; // Potencia TX BLE configurable
    unsigned long notifyIntervalMs = 0; // 0 = envío bajo demanda; >0 = latido/envío periódico opcional

    BleManager();

    bool begin() override;
    void update() override;
    void stop();

    bool isConnected() const;
    void setOnBinaryReceive(BinaryRecvCallback cb);
    bool sendBinary(const uint8_t* data, size_t length);

private:
    friend class BleServerCallbacks;
    friend class BleWriteCallbacks;

    NimBLEServer* _server = nullptr;
    NimBLEService* _service = nullptr;
    NimBLECharacteristic* _notifyChar = nullptr;
    NimBLECharacteristic* _writeChar = nullptr;

    BinaryRecvCallback _onBinaryRecv = nullptr;

    volatile bool _deviceConnected = false;
    volatile bool _wasConnected = false;
    bool _initialized = false;

    void handleClientConnected();
    void handleClientDisconnected();
    void handleWriteData(const uint8_t* data, size_t length);
};