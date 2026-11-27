#pragma once

#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <time.h>

#include "MicroSdManager.h"
#include "SensorTypes.h"

class NavStorage {
public:
    // Inicializa el gestor vinculando la SD y fijando el registro de usuario por defecto con tx_id = 0.
    explicit NavStorage(MicroSdManager& sd)
        : _sd(sd),
          _defaultUserInput(makeDefaultInput()) {}

    // Cierra los ficheros de telemetría y usuario si siguen abiertos al destruir la instancia.
    ~NavStorage() {
        close();
    }

    // Fija la fecha inicial de sesión y abre en la raíz los ficheros yyyymmdd_tel.bin y yyyymmdd_ui.bin.
    bool setDate(uint32_t unixTime, const MsgUserInput* defaultInput = nullptr) {
        if (_filesOpened) {
            Serial.printf("[NAV][DATE] Ya abierto: tel=%s ui=%s\n", _telPath, _uiPath);
            return true;
        }

        if (!_sd.isMounted()) {
            Serial.printf("[NAV][DATE][ERR] SD no montada (unixTime=%u)\n", unixTime);
            return false;
        }

        if (unixTime < MIN_VALID_UNIX_TIME) {
            Serial.printf("[NAV][DATE][ERR] unixTime invalido=%u (< %u)\n",
                          unixTime, static_cast<unsigned>(MIN_VALID_UNIX_TIME));
            return false;
        }

        time_t raw = static_cast<time_t>(unixTime);
        struct tm utcTm {};
        if (gmtime_r(&raw, &utcTm) == nullptr) {
            Serial.printf("[NAV][DATE][ERR] gmtime_r fallo para unixTime=%u\n", unixTime);
            return false;
        }

        snprintf(_telPath, sizeof(_telPath), "/%04d%02d%02d_tel.bin",
                utcTm.tm_year + 1900, utcTm.tm_mon + 1, utcTm.tm_mday);
        snprintf(_uiPath, sizeof(_uiPath), "/%04d%02d%02d_ui.bin",
                utcTm.tm_year + 1900, utcTm.tm_mon + 1, utcTm.tm_mday);

        Serial.printf("[NAV][DATE] unix=%u -> tel=%s ui=%s\n", unixTime, _telPath, _uiPath);

        _telFile = _sd.open(_telPath, FILE_APPEND);
        if (!_telFile) {
            Serial.printf("[NAV][DATE][ERR] Fallo al abrir %s\n", _telPath);
            return false;
        }
        Serial.printf("[NAV][DATE] Abierto %s (size=%u)\n",
                      _telPath, static_cast<unsigned>(_telFile.size()));

        _uiFile = _sd.open(_uiPath, FILE_APPEND);
        if (!_uiFile) {
            Serial.printf("[NAV][DATE][ERR] Fallo al abrir %s\n", _uiPath);
            _sd.close(_telFile);
            return false;
        }

        size_t uiSize = static_cast<size_t>(_uiFile.size());
        Serial.printf("[NAV][DATE] Abierto %s (size=%u, defaultInput=%s)\n",
                      _uiPath, static_cast<unsigned>(uiSize),
                      (defaultInput != nullptr) ? "SI" : "NO");

        if (uiSize == 0U) {
            MsgUserInput initInput = (defaultInput != nullptr) ? *defaultInput : makeDefaultInput();
            if (initInput.msg_id == 0U) {
                initInput.msg_id = make_msg_id(0U, 0U);
            }
            if (initInput.unix_time == 0U) {
                initInput.unix_time = unixTime;
            }
            size_t written = _sd.writePacket(_uiFile, initInput, true);
            Serial.printf("[NAV][DATE][UI] Inicializando vacio: written=%u/%u newSize=%u\n",
                          static_cast<unsigned>(written),
                          static_cast<unsigned>(sizeof(MsgUserInput)),
                          static_cast<unsigned>(_uiFile.size()));
            if (written == sizeof(MsgUserInput)) {
                _lastUserInput = initInput;
                _hasUserInput = true;
            }
        } else {
            MsgUserInput candidate{};
            size_t recordsRead = 0U;
            if (_uiFile.seek(0)) {
                while (_uiFile.read(reinterpret_cast<uint8_t*>(&candidate), sizeof(MsgUserInput)) == sizeof(MsgUserInput)) {
                    _lastUserInput = candidate;
                    ++recordsRead;
                }
            }
            _hasUserInput = (recordsRead > 0U);
            _uiFile.seek(_uiFile.size());
            Serial.printf("[NAV][DATE][UI] Existente: records=%u hasLast=%d pos=%u\n",
                          static_cast<unsigned>(recordsRead),
                          _hasUserInput ? 1 : 0,
                          static_cast<unsigned>(_uiFile.position()));
        }

        _filesOpened = true;
        return true;
    }

    uint32_t telemetryCount() const {
        return _telemetryCount;
    }

    // Escribe un registro de telemetría sin forzar flush si ya hay una fecha válida establecida.
    size_t recordTelemetry(const MsgTelemetry& telemetry) {
        Serial.printf("\nr");
        if (!_filesOpened && !setDate(telemetry.unix_time)) {
            return 0;
        }
        size_t written = _sd.writePacket(_telFile, telemetry, false);
        if (written == sizeof(MsgTelemetry)) {
            ++_telemetryCount;
            if ((_telemetryCount * sizeof(MsgTelemetry)) % 512U == 0U) {
                _sd.flush(_telFile);
                Serial.println(" [F]");
            }
            Serial.printf("#%u", _telemetryCount);
        }
        
        Serial.printf(", Size=%u, Total=%u", static_cast<unsigned>(written), static_cast<unsigned>(_telFile.size()));
        return written;
    }

    // Escribe un registro de entrada de usuario con flush inmediato y actualiza la copia en caché.
    bool recordUserInput(const MsgUserInput& input) {
        if (!_filesOpened && !setDate(input.unix_time)) {
            return false;
        }

        size_t written = _sd.writePacket(_uiFile, input, true);
        if (written != sizeof(MsgUserInput)) {
            return false;
        }

        _lastUserInput = input;
        _hasUserInput = true;
        return true;
    }

    // Devuelve el último registro de usuario desde caché, fichero existente o el defecto con tx_id = 0.
    MsgUserInput getUserInput() {
        if (_hasUserInput) {
            return _lastUserInput;
        }

        if (_filesOpened && _uiFile.seek(0)) {
            MsgUserInput candidate{};
            bool foundAny = false;

            while (_uiFile.read(reinterpret_cast<uint8_t*>(&candidate), sizeof(MsgUserInput)) == sizeof(MsgUserInput)) {
                _lastUserInput = candidate;
                foundAny = true;
            }

            if (foundAny) {
                _hasUserInput = true;
                return _lastUserInput;
            }
        }

        return _defaultUserInput;
    }

    // Indica si los ficheros diarios ya han sido creados y abiertos.
    bool isReady() const {
        return _filesOpened;
    }

    // Devuelve la ruta del fichero de telemetría activo.
    const char* telFilePath() const {
        return _telPath;
    }

    // Devuelve la ruta del fichero de interfaz de usuario activo.
    const char* uiFilePath() const {
        return _uiPath;
    }

    // Vuelca y cierra ambos ficheros si están abiertos.
    void close() {
        if (_telFile) {
            _sd.close(_telFile);
        }
        if (_uiFile) {
            _sd.close(_uiFile);
        }
        _filesOpened = false;
    }

    uint16_t currentTxId() {
        MsgUserInput latest = getUserInput();
        return get_tx_id(latest.msg_id);
    }
private:
    static constexpr uint32_t MIN_VALID_UNIX_TIME = 1704067200U;  // 2024-01-01 00:00:00 UTC

    // Construye el registro MsgUserInput inicial por defecto con tx_id = 0.
    static MsgUserInput makeDefaultInput() {
        MsgUserInput def{};
        def.msg_id = make_msg_id(0U, 0U);
        return def;
    }

    MicroSdManager& _sd;
    MsgUserInput _defaultUserInput{};
    File _telFile;
    File _uiFile;
    bool _filesOpened = false;
    bool _hasUserInput = false;
    char _telPath[24] = {0};
    char _uiPath[24] = {0};
    MsgUserInput _lastUserInput{};
    uint32_t _telemetryCount = 0;
};