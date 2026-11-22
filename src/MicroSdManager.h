#ifndef MICRO_SD_MANAGER_H
#define MICRO_SD_MANAGER_H

#include <Arduino.h>
#include <SPI.h>
#include <SD.h>
#include <stdint.h>
#include <string.h>
#include <time.h>

class MicroSdManager {
private:
    static const unsigned long FLUSH_INTERVAL_MS = 60000UL;

    uint8_t _csPin;
    File _logFile;
    bool _isInitialized;
    unsigned long _lastFlushMillis;
    bool _hasFlushedOnce;
    char _dateTag[9]; // "YYYYMMDD" + '\0'

    void buildDailyPath(char* outPath, size_t outSize, const char* prefix, const char* dateTag) const {
        const char* tag = (dateTag && dateTag[0] != '\0') ? dateTag : _dateTag;
        snprintf(outPath, outSize, "%s_%s.bin", prefix, tag);
    }

public:
    int fileIndex;

    explicit MicroSdManager(uint8_t csPin)
        : _csPin(csPin),
          _isInitialized(false),
          _lastFlushMillis(0),
          _hasFlushedOnce(false),
          fileIndex(0) {
        strcpy(_dateTag, "00000000");
    }

    ~MicroSdManager() {
        close();
    }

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

    void setDateTag(const char* yyyymmdd) {
        if (!yyyymmdd || strlen(yyyymmdd) != 8) return;
        strncpy(_dateTag, yyyymmdd, sizeof(_dateTag) - 1);
        _dateTag[sizeof(_dateTag) - 1] = '\0';
    }

    void setDateFromNmeaDdmmyy(uint32_t ddmmyy) {
        if (ddmmyy == 0) return;
        uint32_t day   = ddmmyy / 10000UL;
        uint32_t month = (ddmmyy / 100UL) % 100UL;
        uint32_t year  = 2000UL + (ddmmyy % 100UL);
        if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
            snprintf(_dateTag, sizeof(_dateTag), "%04lu%02lu%02lu",
                     (unsigned long)year, (unsigned long)month, (unsigned long)day);
        }
    }

    void setDateFromUnixTime(uint32_t unixTime) {
        if (unixTime < 1700000000UL) return;
        time_t t = static_cast<time_t>(unixTime);
        struct tm tmUtc;
        gmtime_r(&t, &tmUtc);
        snprintf(_dateTag, sizeof(_dateTag), "%04d%02d%02d",
                 tmUtc.tm_year + 1900, tmUtc.tm_mon + 1, tmUtc.tm_mday);
    }

    const char* getDateTag() const {
        return _dateTag;
    }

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

    bool isReady() const {
        return _isInitialized && _logFile;
    }

    template <typename T>
    size_t writePacket(const T& packet) {
        if (!_logFile) return 0;
        size_t written = _logFile.write(reinterpret_cast<const uint8_t*>(&packet), sizeof(T));
        if (written == sizeof(T)) {
            flush();
        }
        return written;
    }

    template <typename T>
    bool appendDailyRecord(const char* prefix, const T& record, const char* dateTag = nullptr, bool forceFlush = true) {
        if (!_isInitialized) {
            Serial.println(F("[SD] Error: SD no inicializada."));
            return false;
        }

        char path[40];
        buildDailyPath(path, sizeof(path), prefix, dateTag);

        File f = SD.open(path, FILE_APPEND);
        if (!f) {
            Serial.printf("[SD] Error al abrir fichero diario: %s\n", path);
            return false;
        }

        size_t written = f.write(reinterpret_cast<const uint8_t*>(&record), sizeof(T));
        if (forceFlush) {
            f.flush();
        }
        f.close();

        if (written != sizeof(T)) {
            Serial.printf("[SD] Error escribiendo %u bytes en %s\n", (unsigned)sizeof(T), path);
            return false;
        }
        return true;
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
};

#endif // MICRO_SD_MANAGER_H