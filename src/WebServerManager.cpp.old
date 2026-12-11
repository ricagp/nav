#include "WebServerManager.h"

static WebSocketsServer* globalWsPtr = nullptr;
static WebServerManager* activeManagerPtr = nullptr;

WebServerManager::WebServerManager()
    : server(80), webSocket(81) {
    globalWsPtr = &webSocket;
    activeManagerPtr = this;
    txPower = 78;
    strlcpy(ssid, "ISHA_Boat_AP", sizeof(ssid));
    strlcpy(password, "", sizeof(password));
    strlcpy(ip, "192.168.4.1", sizeof(ip));
    strlcpy(gateway, "192.168.4.1", sizeof(gateway));
    strlcpy(subnet, "255.255.255.0", sizeof(subnet));
}

void WebServerManager::setOnBinaryReceive(BinaryRecvCallback cb) {
    _onBinaryRecv = cb;
}

bool WebServerManager::begin() {
    if (!LittleFS.begin(true)) {
        Serial.println("[WebServer] Error al montar LittleFS");
        return false;
    }

    WiFi.mode(WIFI_AP);

    IPAddress parsedIp;
    IPAddress parsedGateway;
    IPAddress parsedSubnet;

    bool validIp = parsedIp.fromString(ip);
    bool validGw = parsedGateway.fromString(gateway);
    bool validSn = parsedSubnet.fromString(subnet);

    if (validIp && validGw && validSn && parsedIp != IPAddress(0, 0, 0, 0)) {
        WiFi.softAPConfig(parsedIp, parsedGateway, parsedSubnet);
    } else if (!validIp || !validGw || !validSn) {
        Serial.println("[WebServer] Parámetros IP/GW/Subnet no válidos; usando configuración AP por defecto");
    }

    WiFi.softAP(ssid, password);
    WiFi.setTxPower((wifi_power_t)txPower);

    Serial.print("[WiFi] AP Iniciado. IP del barco: ");
    Serial.println(WiFi.softAPIP());

    setupWebServer();
    server.begin();
    webSocket.begin();
    webSocket.onEvent(webSocketEvent);

    Serial.println("[WebServer] Servidor HTTP y WebSockets listos.");
    return true;
}

void WebServerManager::update() {
    server.handleClient();
    webSocket.loop();
}

void WebServerManager::stop() {
    server.stop();
    WiFi.mode(WIFI_OFF); // Al apagar el WiFi se cierran automáticamente todos los sockets
    LittleFS.end();
    Serial.println("[WebServer] Wi-Fi y servidor detenidos (Ahorro de energía).");
}

void WebServerManager::setupWebServer() {
    server.on("/", HTTP_GET, [this]() {
        if (LittleFS.exists("/index.html")) {
            File file = LittleFS.open("/index.html", "r");
            server.streamFile(file, "text/html");
            file.close();
        } else {
            server.send(404, "text/plain", "Error: index.html no encontrado en LittleFS");
        }
    });

    server.onNotFound([this]() {
        String path = server.uri();
        if (path.endsWith("/")) {
            path += "index.html";
        }
        if (!path.startsWith("/")) {
            path = "/" + path;
        }

        if (!LittleFS.exists(path)) {
            server.send(404, "text/plain", "Archivo no encontrado en LittleFS: " + path);
            return;
        }

        String contentType = "text/plain";
        if (path.endsWith(".html") || path.endsWith(".htm")) contentType = "text/html";
        else if (path.endsWith(".css")) contentType = "text/css";
        else if (path.endsWith(".js")) contentType = "application/javascript";
        else if (path.endsWith(".json")) contentType = "application/json";
        else if (path.endsWith(".svg")) contentType = "image/svg+xml";
        else if (path.endsWith(".png")) contentType = "image/png";
        else if (path.endsWith(".jpg") || path.endsWith(".jpeg")) contentType = "image/jpeg";
        else if (path.endsWith(".ico")) contentType = "image/x-icon";

        File file = LittleFS.open(path, "r");
        server.streamFile(file, contentType);
        file.close();
    });
}

void WebServerManager::webSocketEvent(uint8_t num, WStype_t type, uint8_t * payload, size_t length) {
    switch (type) {
        case WStype_DISCONNECTED:
            Serial.printf("[%u] Cliente WebSocket desconectado\n", num);
            break;
        case WStype_CONNECTED: {
            IPAddress ip = globalWsPtr->remoteIP(num);
            Serial.printf("[%u] Cliente conectado desde %s\n", num, ip.toString().c_str());
            break;
        }
        case WStype_BIN:
            Serial.printf("[%u] Trama binaria recibida (%u bytes)\n", num, (unsigned)length);
            if (activeManagerPtr != nullptr && activeManagerPtr->_onBinaryRecv != nullptr) {
                activeManagerPtr->_onBinaryRecv(payload, length);
            }
            break;
        default:
            break;
    }
}

void WebServerManager::broadcast(const char* payload) {
    if (payload != nullptr) {
        webSocket.broadcastTXT(payload);
    }
}

void WebServerManager::broadcastBinary(const uint8_t* data, size_t length) {
    if (data != nullptr && length > 0) {
        webSocket.broadcastBIN(const_cast<uint8_t*>(data), length);
    }
}