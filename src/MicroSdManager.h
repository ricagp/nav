#ifndef MICRO_SD_MANAGER_H
#define MICRO_SD_MANAGER_H

#include <Arduino.h>
#include <SPI.h>
#include <SD.h>
#include <stdint.h>
#include <string.h>

class MicroSdManager {
private:
    uint8_t _csPin;
    bool _isInitialized;
    char _sdStat[32];

public:
    // Inicializa el gestor almacenando el pin CS y poniendo el estado interno por defecto.
    explicit MicroSdManager(uint8_t csPin)
        : _csPin(csPin),
          _isInitialized(false) {
        _sdStat[0] = '\0';
    }

    // Monta la tarjeta SD en el pin configurado, comprueba que haya tarjeta y actualiza el estado.
    // Monta la tarjeta SD en el pin configurado con reintentos, comprueba que haya tarjeta y actualiza el estado.
    bool begin() {
        constexpr uint8_t MAX_ATTEMPTS = 3;
        constexpr uint16_t INITIAL_DELAY_MS = 500;
        constexpr uint16_t RETRY_DELAY_MS = 200;

        _isInitialized = false;
        pinMode(_csPin, OUTPUT);
        digitalWrite(_csPin, HIGH);
        delay(INITIAL_DELAY_MS);

        bool mounted = false;
        for (uint8_t attempt = 1; attempt <= MAX_ATTEMPTS; ++attempt) {
            if (SD.begin(_csPin)) {
                mounted = true;
                break;
            }

            SD.end();
            if (attempt < MAX_ATTEMPTS) {
                delay(RETRY_DELAY_MS);
            }
        }

        if (!mounted) {
            strcpy(_sdStat, "SD!");
            return false;
        }

        if (SD.cardType() == CARD_NONE) {
            strcpy(_sdStat, "CARD!");
            return false;
        }

        _isInitialized = true;
        strcpy(_sdStat, "sd ok");
        return true;
    }

    // Indica si la tarjeta SD se ha inicializado y montado correctamente.
    bool isMounted() const {
        return _isInitialized;
    }

    // Devuelve una cadena de texto con el último estado registrado de la tarjeta SD.
    const char* status() const {
        return _sdStat;
    }

    // Comprueba si existe el archivo o directorio indicado en la tarjeta SD.
    bool exists(const char* path) const {
        if (!_isInitialized || !path) return false;
        return SD.exists(path);
    }

    // Abre un archivo en el modo indicado (por defecto anexar) y devuelve el objeto File.
    File open(const char* path, const char* mode = FILE_APPEND) const {
        if (!_isInitialized || !path || !mode) {
            return File();
        }
        File f = SD.open(path, mode);
        Serial.printf("[SD][DBG] open('%s', '%s') -> %s\n",
                      path, mode, f ? "OK" : "FAIL");
        return f;
    }

    // Escribe una estructura binaria en el archivo recibido y fuerza el volcado si doFlush es true.
    template <typename T>
    size_t writePacket(File& file, const T& packet, bool doFlush = false) const {
        if (!_isInitialized || !file) return 0;

        size_t written = file.write(reinterpret_cast<const uint8_t*>(&packet), sizeof(T));
        if (written == sizeof(T) && doFlush) {
            flush(file);
        }
        return written;
    }

    // Lee el último registro binario de tipo T desde el archivo abierto recibido.
    template <typename T>
    bool readLastRecord(File& file, T& outRecord) const {
        if (!_isInitialized || !file) {
            return false;
        }

        const size_t fileSize = file.size();
        const size_t recSize  = sizeof(T);
        if (fileSize < recSize) {
            return false;
        }

        const size_t lastOffset = fileSize - recSize;
        if (!file.seek(lastOffset)) {
            return false;
        }

        const size_t bytesRead = file.read(reinterpret_cast<uint8_t*>(&outRecord), recSize);
        return (bytesRead == recSize);
    }

    // Fuerza el volcado a disco de los datos pendientes en el archivo indicado.
    void flush(File& file) const {
        if (!_isInitialized || !file) return;
        file.flush();
    }

    // Vuelca los datos pendientes y cierra de forma segura el archivo indicado.
    void close(File& file) const {
        if (file) {
            file.flush();
            file.close();
        }
    }
};

#endif // MICRO_SD_MANAGER_H