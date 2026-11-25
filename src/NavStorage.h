#ifndef NAV_STORAGE_H
#define NAV_STORAGE_H

#include "SensorTypes.h"
#include "MicroSdManager.h"

class NavStorage {
public:
  explicit NavStorage(MicroSdManager& sd)
      : _sd(sd), _txId(0) {}

  bool beginSession(const char* logPrefix = "/telemetria") {
    return _sd.openNextLog(logPrefix);
  }

  void updateDateFromNmea(uint32_t ddmmyy) {
    _sd.setDateFromNmeaDdmmyy(ddmmyy);
  }

  void updateDateFromUnixTime(uint32_t unixTime) {
    _sd.setDateFromUnixTime(unixTime);
  }

  uint16_t nextTxId() {
    return ++_txId;
  }

  uint16_t currentTxId() const {
    return _txId;
  }

  size_t logTelemetry(const MsgTelemetry& msg) {
    return _sd.writePacket(msg);
  }

  // bool saveWaypointsDaily(const MsgWaypoints& wpts, const char* dateTag = nullptr) {
  //   return _sd.appendDailyRecord("/wpts", wpts, dateTag, true);
  // }

  // bool saveSampleDaily(const MsgTelemetry& currentSensors,
  //                      const MsgUiInput& fromClient,
  //                      uint32_t clientIpU32,
  //                      const char* dateTag = nullptr) {
  //   SdTelemetryUiInput record;
  //   build_sd_telemetry_ui_input(record, currentSensors, fromClient, clientIpU32);
  //   return _sd.appendDailyRecord("/samples", record, dateTag, true);
  // }

  void endSession() {
    _sd.close();
  }

private:
  MicroSdManager& _sd;
  uint16_t        _txId;
};

#endif // NAV_STORAGE_H