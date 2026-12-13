#pragma once

#include <cstdint>
#include <cstdio>
#include <cstring>
#include <ctime>
#include <Arduino.h>
#include "sd/e32driver_sd.h"
#include "gps/e32driver_gps.h"
#include "imu/e32driver_imu.h"

struct MsgTelemetry {
  uint32_t msg_id;        // Campo 0: bit 31 = flag de tipo (0 = Tel, 1 = UI), 16 bits altos = tx_id
  uint32_t millis;        // Campo 1: milisegundos o 0 si el mensaje no se ha inicializado
  uint32_t unix_time;     // Campo 2: segundos UTC desde 1970-01-01 (NMEA RMC/ZDA)
  int32_t  lat;           // Campo 3: latitud en grados decimales × 1e7 (negativo = S, desde NMEA RMC/GGA)
  int32_t  lon;           // Campo 4: longitud en grados decimales × 1e7 (negativo = W, desde NMEA RMC/GGA)
  int32_t  sog;           // Campo 5: velocidad sobre el fondo en nudos × 100 (NMEA RMC/VTG)
  int32_t  cog;           // Campo 6: rumbo sobre el fondo en grados verdaderos × 100 (NMEA RMC/VTG)
  uint32_t gps_flags;     // Campo 7: bit 0 = fix válido (1=A/ok, 0=V), bits 1..2 = modo (0=N, 1=A, 2=D, 3=E), bits 3 = signo var. mag. (0=E/+, 1=W/-), bits 4..15 = var. mag. × 100, bits 16..31 = reservado/satélites
  int32_t  heading;       // Campo 8: yaw / proa del BNO en grados × 100 (0..35999)
  int32_t  roll;          // Campo 9: roll del BNO en grados × 100 (con signo)
  int32_t  pitch;         // Campo 10: pitch del BNO en grados × 100 (con signo)
  int32_t  gyro_x;        // Campo 11: velocidad angular X del BNO en °/s × 100
  int32_t  gyro_y;        // Campo 12: velocidad angular Y del BNO en °/s × 100
  int32_t  gyro_z;        // Campo 13: velocidad angular Z del BNO en °/s × 100
  int32_t  awa;           // Campo 14: dirección (Ángulo) del viento aparente de la veleta en grados × 100
  int32_t  aws;           // Campo 15: velocidad (Speed)del viento aparente del anemómetro en nudos × 100
};
static_assert(sizeof(MsgTelemetry) == 64, "MsgTelemetry debe medir 64 bytes exactos");

struct MsgUI {
  uint32_t msg_id;        // Campo 0: bit 31 = flag de tipo (0 = Tel, 1 = UI), 16 bits altos = tx_id
  uint32_t millis;        // Campo 1: milisegundos o 0 si el mensaje no se ha inicializado
  uint32_t unix_time;     // Campo 2: segundos UTC desde 1970-01-01 (NMEA RMC/ZDA)
  int32_t  wp0_lat;       // Campo 16: waypoint 0 - latitud en grados decimales × 1e7 (negativo = S)
  int32_t  wp0_lon;       // Campo 17: waypoint 0 - longitud en grados decimales × 1e7 (negativo = W)
  int32_t  wp1_lat;       // Campo 18: waypoint 1 - latitud en grados decimales × 1e7 (negativo = S)
  int32_t  wp1_lon;       // Campo 19: waypoint 1 - longitud en grados decimales × 1e7 (negativo = W)
  int32_t  wp2_lat;       // Campo 20: waypoint 2 - latitud en grados decimales × 1e7 (negativo = S)
  int32_t  wp2_lon;       // Campo 21: waypoint 2 - longitud en grados decimales × 1e7 (negativo = W)
  int32_t  wp3_lat;       // Campo 22: waypoint 3 - latitud en grados decimales × 1e7 (negativo = S)
  int32_t  wp3_lon;       // Campo 23: waypoint 3 - longitud en grados decimales × 1e7 (negativo = W)
  int32_t  wp4_lat;       // Campo 24: waypoint 4 - latitud en grados decimales × 1e7 (negativo = S)
  int32_t  wp4_lon;       // Campo 25: waypoint 4 - longitud en grados decimales × 1e7 (negativo = W)
  int32_t  wp5_lat;       // Campo 26: waypoint 5 - latitud en grados decimales × 1e7 (negativo = S)
  int32_t  wp5_lon;       // Campo 27: waypoint 5 - longitud en grados decimales × 1e7 (negativo = W)
  int32_t  secs_start;    // Campo 28: segundos para la salida cuando suena la bocina de 10', 5' 1' o 0"
  uint32_t tack_flags;    // Campo 29: bits 0..1 = bordo/amura (0=desconocido, 1=babor, 2=estribor), bits 2..31 = flags de estado
  int32_t  twa;           // Campo 30: dirección (Ángulo) del viento verdadera del cliente en grados × 100
  int32_t  tws;           // Campo 31: velocidad (Speed) del viento verdadera del cliente en nudos × 100
  int32_t  target_id;     // Campo 32: identificador del target seleccionado
  int32_t  aliade;        // Campo 33: marcación de la brújula del teléfono (alidada) en grados × 100
};
static_assert(sizeof(MsgUI) == 84, "MsgUI debe medir 84 bytes exactos");

static inline bool is_msg_tel(uint32_t msg_id) {
  return (msg_id & 0x80000000u) == 0u;
}

static inline bool is_msg_ui(uint32_t msg_id) {
  return (msg_id & 0x80000000u) != 0u;
}

static inline uint32_t set_tx_id(uint32_t msg_id, uint16_t new_tx) {
  return (msg_id & 0xFFFF0000u) | static_cast<uint32_t>(new_tx);
}

static inline uint16_t get_tx_id(uint32_t msg_id) {
  return static_cast<uint16_t>(msg_id & 0x0000FFFFu);
}

struct __attribute__((packed)) UiLogRecord {
  MsgTelemetry tel;
  MsgUI ui;
};
static_assert(sizeof(UiLogRecord) == sizeof(MsgTelemetry) + sizeof(MsgUI),
              "UiLogRecord debe ser la concatenacion exacta de MsgTelemetry y MsgUI");

class NavManager {
public:
  using SendCallback = bool (*)(const uint8_t* data, size_t length);

  explicit NavManager(SendCallback srv2Cli,
                      DriverSd& sdManager,
                      const DriverGps* gps = nullptr,
                      const DriverImu* imu = nullptr,
                      uint32_t telPeriodMs = 250u,
                      uint32_t sdPeriodMs = 1000u)
      : _srv2Cli(srv2Cli),
        _sdManager(sdManager),
        _gps(gps),
        _imu(imu),
        _telPeriodMs(telPeriodMs),
        _sdPeriodMs(sdPeriodMs),
        _lastTel{},
        _lastUI{},
        _hasTelTimer(false),
        _lastTelSendMs(0u),
        _hasSdTimer(false),
        _lastSdLogMs(0u),
        _telWriteCount(0u),
        _dateInitialized(false),
        _telFile{},
        _uiFile{} {
    _lastTel.msg_id = 0x00000000u; // Bit 31 = 0 (Tel), tx_id = 0
    _lastUI.msg_id  = 0x80000000u; // Bit 31 = 1 (UI), tx_id = 0
    _telFilePath[0] = '\0';
    _uiFilePath[0]  = '\0';
  }

  void setSensors(const DriverGps* gps, const DriverImu* imu) {
    _gps = gps;
    _imu = imu;
  }

  void setTelPeriod(uint32_t telPeriodMs) { _telPeriodMs = telPeriodMs; }
  void setSdPeriod(uint32_t sdPeriodMs)   { _sdPeriodMs = sdPeriodMs; }

  uint32_t getTelPeriod() const { return _telPeriodMs; }
  uint32_t getSdPeriod() const  { return _sdPeriodMs; }

  bool SetDate(uint32_t unixTime);
  bool SrvSendTel();
  bool SrvSendUI();
  void SrvRecvUI(const uint8_t* data, size_t length);

  void setGpsData(uint32_t nowMs, const DriverGps& gps);
  void setImuData(uint32_t nowMs, const DriverImu& imu);
  void setWaypoint(uint8_t index, int32_t latE7, int32_t lonE7);

  void loop(uint32_t nowMs = millis());

private:
  static bool isPeriodElapsed(uint32_t nowMs, bool& hasStarted, uint32_t& lastMs, uint32_t periodMs) {
    if (!hasStarted) {
      hasStarted = true;
      lastMs = nowMs;
      return true;
    }
    if (periodMs == 0u) {
      lastMs = nowMs;
      return true;
    }
    const uint32_t elapsed = nowMs - lastMs;
    if (elapsed >= periodMs) {
      // Evita ráfagas tras un bloqueo largo manteniendo cadencia estable
      lastMs = (elapsed >= (periodMs * 2u)) ? nowMs : (lastMs + periodMs);
      return true;
    }
    return false;
  }

  template <typename T>
  bool readLastRecord(File& file, T& outRecord) {
    if (!file || file.size() < sizeof(T)) {
      return false;
    }
    const size_t pos = file.size() - sizeof(T);
    if (!file.seek(pos)) {
      return false;
    }
    return file.read(reinterpret_cast<uint8_t*>(&outRecord), sizeof(T)) == sizeof(T);
  }

  template <typename T>
  size_t writePacket(File& file, const T& packet, bool shouldFlush) {
    if (!file) {
      return 0u;
    }
    const size_t written = file.write(reinterpret_cast<const uint8_t*>(&packet), sizeof(T));
    if (written == sizeof(T) && shouldFlush) {
      _sdManager.flush(file);
    }
    return written;
  }

  void sampleSensors(uint32_t nowMs);
  void processTelemetryTimer(uint32_t nowMs);
  void processSdLogTimer(uint32_t nowMs);
  bool appendUiRecordToSd();

  SendCallback _srv2Cli;
  DriverSd& _sdManager;
  const DriverGps* _gps;
  const DriverImu* _imu;
  uint32_t _telPeriodMs;
  uint32_t _sdPeriodMs;
  MsgTelemetry _lastTel;
  MsgUI _lastUI;
  bool _hasTelTimer;
  uint32_t _lastTelSendMs;
  bool _hasSdTimer;
  uint32_t _lastSdLogMs;
  uint32_t _telWriteCount;
  bool _dateInitialized;
  char _telFilePath[32];
  char _uiFilePath[32];
  File _telFile;
  File _uiFile;
};

inline bool NavManager::SetDate(uint32_t unixTime) {
  if (_dateInitialized) {
    return false;
  }

  if (unixTime == 0u || !_sdManager.isMounted()) {
    return false;
  }

  time_t rawTime = static_cast<time_t>(unixTime);
  struct tm utcTm {};
  if (gmtime_r(&rawTime, &utcTm) == nullptr) {
    return false;
  }

  char yyyymmdd[9];
  std::snprintf(yyyymmdd, sizeof(yyyymmdd), "%04d%02d%02d",
                utcTm.tm_year + 1900,
                utcTm.tm_mon + 1,
                utcTm.tm_mday);

  std::snprintf(_telFilePath, sizeof(_telFilePath), "/%s_tel.bin", yyyymmdd);
  std::snprintf(_uiFilePath, sizeof(_uiFilePath), "/%s_ui.bin", yyyymmdd);

  bool uiRestored = false;
  if (_sdManager.exists(_uiFilePath)) {
    File uiReadFile = _sdManager.open(_uiFilePath, FILE_READ);
    if (uiReadFile) {
      UiLogRecord lastRecord{};
      if (readLastRecord<UiLogRecord>(uiReadFile, lastRecord)) {
        _lastUI = lastRecord.ui;
        _lastUI.msg_id |= 0x80000000u;
        const uint16_t restoredTxId = get_tx_id(_lastUI.msg_id);
        _lastTel.msg_id = set_tx_id(_lastTel.msg_id, restoredTxId);
        uiRestored = true;
      }
      _sdManager.close(uiReadFile);
    }
  }

  if (!uiRestored) {
    _lastUI.msg_id  = set_tx_id(_lastUI.msg_id | 0x80000000u, 1u);
    _lastTel.msg_id = set_tx_id(_lastTel.msg_id, 1u);
  }

  _telFile = _sdManager.open(_telFilePath, FILE_APPEND);
  if (!_telFile) {
    _telFile = File{};
    return false;
  }

  _uiFile = _sdManager.open(_uiFilePath, FILE_APPEND);
  if (!_uiFile) {
    _sdManager.close(_telFile);
    _telFile = File{};
    _uiFile = File{};
    return false;
  }

  _lastTel.unix_time = unixTime;
  _dateInitialized = true;
  _telWriteCount = 0u;
  _hasSdTimer = false;
  _lastSdLogMs = 0u;
  return true;
}

inline bool NavManager::SrvSendTel() {
  if (_srv2Cli == nullptr) {
    return false;
  }

  _lastTel.msg_id &= ~0x80000000u;
  return _srv2Cli(reinterpret_cast<const uint8_t*>(&_lastTel), sizeof(_lastTel));
}

inline bool NavManager::SrvSendUI() {
  if (_srv2Cli == nullptr) {
    return false;
  }

  _lastUI.msg_id |= 0x80000000u;
  return _srv2Cli(reinterpret_cast<const uint8_t*>(&_lastUI), sizeof(_lastUI));
}

inline void NavManager::SrvRecvUI(const uint8_t* data, size_t length) {
  if (data == nullptr || length != sizeof(MsgUI)) {
    return;
  }

  if (!_dateInitialized) {
    return;
  }

  MsgUI incomingUi {};
  std::memcpy(&incomingUi, data, sizeof(MsgUI));

  if ((incomingUi.msg_id & 0x80000000u) == 0u) {
    return;
  }

  const uint16_t incomingTxId = get_tx_id(incomingUi.msg_id);
  const uint16_t currentTxId  = get_tx_id(_lastTel.msg_id);

  if (incomingTxId == static_cast<uint16_t>(currentTxId + 1u)) {
    _lastUI = incomingUi;
    _lastUI.msg_id |= 0x80000000u;
    _lastTel.msg_id = set_tx_id(_lastTel.msg_id, incomingTxId);
    appendUiRecordToSd();
  } else if (incomingTxId != currentTxId) {
    SrvSendUI();
  }
}

inline void NavManager::sampleSensors(uint32_t nowMs) {
  if (_gps != nullptr) {
    if (!_dateInitialized && _gps->hasFix() && _gps->unixTime > 0u) {
      SetDate(_gps->unixTime);
    }
    setGpsData(nowMs, *_gps);
  }

  if (_imu != nullptr) {
    setImuData(nowMs, *_imu);
  }
}

inline void NavManager::processTelemetryTimer(uint32_t nowMs) {
  if (!isPeriodElapsed(nowMs, _hasTelTimer, _lastTelSendMs, _telPeriodMs)) {
    return;
  }

  _lastTel.millis = nowMs;
  if (!SrvSendTel()) {
    // Permite reintentar en el siguiente ciclo si el transporte no envió
    _lastTelSendMs = nowMs;
  }
}

inline void NavManager::processSdLogTimer(uint32_t nowMs) {
  if (!_dateInitialized || !_sdManager.isMounted() || !_telFile) {
    return;
  }

  if (!isPeriodElapsed(nowMs, _hasSdTimer, _lastSdLogMs, _sdPeriodMs)) {
    return;
  }

  const uint32_t nextWriteCount = _telWriteCount + 1u;
  const bool shouldFlush = (nextWriteCount % 64u) == 0u;
  const size_t written = writePacket<MsgTelemetry>(_telFile, _lastTel, shouldFlush);
  if (written == sizeof(_lastTel)) {
    _telWriteCount = nextWriteCount;
  }
}

inline void NavManager::loop(uint32_t nowMs) {
  sampleSensors(nowMs);
  processTelemetryTimer(nowMs);
  processSdLogTimer(nowMs);
}

inline bool NavManager::appendUiRecordToSd() {
  if (!_dateInitialized || !_sdManager.isMounted() || !_uiFile) {
    return false;
  }

  UiLogRecord record {};
  record.tel = _lastTel;
  record.ui  = _lastUI;

  const size_t written = writePacket<UiLogRecord>(_uiFile, record, true);
  return (written == sizeof(UiLogRecord));
}

inline void NavManager::setGpsData(uint32_t nowMs, const DriverGps& gps) {
  _lastTel.millis    = nowMs;
  _lastTel.unix_time = gps.unixTime;
  _lastTel.lat       = gps.latE7;
  _lastTel.lon       = gps.lonE7;
  _lastTel.sog       = gps.sogCentis;
  _lastTel.cog       = gps.cogCentis;
  _lastTel.gps_flags = gps.gpsFlags;
}

inline void NavManager::setImuData(uint32_t nowMs, const DriverImu& imu) {
  _lastTel.millis  = nowMs;
  _lastTel.heading = imu.headingCentis;
  _lastTel.roll    = imu.rollCentis;
  _lastTel.pitch   = imu.pitchCentis;
  _lastTel.gyro_x  = imu.gyroXCentis;
  _lastTel.gyro_y  = imu.gyroYCentis;
  _lastTel.gyro_z  = imu.gyroZCentis;
}

inline void NavManager::setWaypoint(uint8_t index, int32_t latE7, int32_t lonE7) {
  switch (index) {
    case 0: _lastUI.wp0_lat = latE7; _lastUI.wp0_lon = lonE7; break;
    case 1: _lastUI.wp1_lat = latE7; _lastUI.wp1_lon = lonE7; break;
    case 2: _lastUI.wp2_lat = latE7; _lastUI.wp2_lon = lonE7; break;
    case 3: _lastUI.wp3_lat = latE7; _lastUI.wp3_lon = lonE7; break;
    case 4: _lastUI.wp4_lat = latE7; _lastUI.wp4_lon = lonE7; break;
    case 5: _lastUI.wp5_lat = latE7; _lastUI.wp5_lon = lonE7; break;
    default: break;
  }
}
