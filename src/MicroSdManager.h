#ifndef MICRO_SD_MANAGER_H
#define MICRO_SD_MANAGER_H

#include <Arduino.h>
#include <SPI.h>
#include <SD.h>

class MicroSdManager {
private:
    static const unsigned long FLUSH_INTERVAL_MS = 60000UL;

    uint8_t _csPin;
    File _logFile;
    bool _isInitialized;
    unsigned long _lastFlushMillis;
    bool _hasFlushedOnce;

public:
    int fileIndex;

    MicroSdManager(uint8_t csPin)
        : _csPin(csPin),
          _isInitialized(false),
          _lastFlushMillis(0),
          _hasFlushedOnce(false),
          fileIndex(0) {}

    bool begin() {
        if (!SD.begin(_csPin)) {
            Serial.println(F("[SD] Error: No se pudo inicializar la tarjeta SD."));
            return false;
        }

        if (SD.cardType() == CARD_NONE) {
            Serial.println(F("[SD] Error: Ninguna tarjeta SD detectada."));
            return false;
        }

        _isInitialized = true;
        Serial.println(F("[SD] Tarjeta SD inicializada correctamente."));
        return true;
    }

    // Método encapsulado: busca automáticamente el siguiente archivo libre y lo abre
    bool openNextLog(const char* prefix = "/telemetria") {
        if (!_isInitialized) {
            Serial.println(F("[SD] Error: SD no inicializada."));
            return false;
        }

        char filename[32];
        int candidateIndex = 1;

        do {
            snprintf(filename, sizeof(filename), "%s_%02d.bin", prefix, candidateIndex);
            candidateIndex++;
        } while (SD.exists(filename));

        fileIndex = candidateIndex - 1;

        _logFile = SD.open(filename, FILE_WRITE);
        if (!_logFile) {
            Serial.printf("[SD] Error al abrir/crear el archivo: %s\n", filename);
            return false;
        }

        _lastFlushMillis = millis();
        _hasFlushedOnce = false;

        Serial.printf("[SD] Fichero de sesión abierto: %s\n", filename);
        return true;
    }

    // Nuevo método público para verificar si el archivo está abierto y listo para grabar
    bool isReady() const {
        return _isInitialized && _logFile;
    }

    template <typename T>
    size_t writePacket(const T& packet) {
        if (!_logFile) return 0;
        size_t written = _logFile.write((uint8_t*)&packet, sizeof(T));
        if (written == sizeof(T)) {
            flush();
        }
        return written;
    }

    void flush() {
        if (!_isInitialized || !_logFile) return;

        unsigned long now = millis();
        if (_hasFlushedOnce && (now - _lastFlushMillis < FLUSH_INTERVAL_MS)) {
            return;
        }

        _logFile.flush();
        _lastFlushMillis = now;
        _hasFlushedOnce = true;
    }

    void close() {
        if (_logFile) {
            _logFile.flush();
            _logFile.close();
            _hasFlushedOnce = false;
            Serial.println(F("[SD] Fichero cerrado correctamente."));
        }
    }

    ~MicroSdManager() {
        close();
    }
};

#endif