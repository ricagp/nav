#pragma once

#include <Arduino.h>
#include <stddef.h>
#include <stdint.h>
#include <WiFi.h>
#include <WebServer.h>
#include <WebSocketsServer.h>
#include <LittleFS.h>
#include "IUpdatable.h"
//#include "SensorTypes.h"

class WebServerManager : public IUpdatable {
public:
    using BinaryRecvCallback = void (*)(const uint8_t* data, size_t length);

    char ssid[64] = "";
    char password[64] = "";
    int txPower = 0;
    char ip[16] = "192.168.4.1";
    char gateway[16] = "192.168.4.1";
    char subnet[16] = "255.255.255.0";

    WebServerManager();

    bool begin() override;
    void update() override;
    void stop();

    void setOnBinaryReceive(BinaryRecvCallback cb);
    void broadcast(const char* payload);
    void broadcastBinary(const uint8_t* data, size_t length);

private:
    WebServer server;
    WebSocketsServer webSocket;
    BinaryRecvCallback _onBinaryRecv = nullptr;

    void setupWebServer();
    static void webSocketEvent(uint8_t num, WStype_t type, uint8_t * payload, size_t length);
};