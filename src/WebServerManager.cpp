#include "WebServerManager.h"

static WebSocketsServer* globalWsPtr = nullptr;

WebServerManager::WebServerManager()
    : server(80), webSocket(81), txPower(78) {
    globalWsPtr = &webSocket;
    memset(ssid, 0, sizeof(ssid));
    memset(password, 0, sizeof(password));
    strcpy(ssid, "ISHA_Boat_AP");
    strcpy(password, "");
}

bool WebServerManager::begin() {
    if (!LittleFS.begin(true)) {
        Serial.println("[WebServer] Error al montar LittleFS");
        return false;
    }

    if (!loadConfiguration()) {
        Serial.println("[WebServer] Usando valores por defecto ante fallo de lectura de config.ini");
    }

    WiFi.mode(WIFI_AP);

    if (localIp != IPAddress(0, 0, 0, 0)) {
        WiFi.softAPConfig(localIp, gateway, subnet);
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

void WebServerManager::trim(char* str) {
    if (!str) return;
    char* start = str;
    while (*start == ' ' || *start == '\t' || *start == '\r' || *start == '\n') start++;
    if (start != str) {
        memmove(str, start, strlen(start) + 1);
    }
    int len = strlen(str);
    while (len > 0 && (str[len - 1] == ' ' || str[len - 1] == '\t' || str[len - 1] == '\r' || str[len - 1] == '\n')) {
        str[len - 1] = '\0';
        len--;
    }
}

bool WebServerManager::loadConfiguration() {
    strncpy(ssid, g_webServerConfig.ssid, sizeof(ssid) - 1);
    ssid[sizeof(ssid) - 1] = '\0';

    strncpy(password, g_webServerConfig.password, sizeof(password) - 1);
    password[sizeof(password) - 1] = '\0';

    txPower = g_webServerConfig.txPower;

    if (!localIp.fromString(g_webServerConfig.ip)) {
        localIp.fromString("192.168.4.1");
        Serial.println("[WebServer] IP no válida en config; usando 192.168.4.1");
    }

    if (!gateway.fromString(g_webServerConfig.gateway)) {
        gateway.fromString("192.168.4.1");
        Serial.println("[WebServer] Gateway no válido en config; usando 192.168.4.1");
    }

    if (!subnet.fromString(g_webServerConfig.subnet)) {
        subnet.fromString("255.255.255.0");
        Serial.println("[WebServer] Subnet no válida en config; usando 255.255.255.0");
    }

    return true;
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
            // Aquí llegarán las tramas binarias (ej. MsgUiInput o MsgWaypoints) desde el cliente
            Serial.printf("[%u] Trama binaria recibida (%u bytes)\n", num, (unsigned)length);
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