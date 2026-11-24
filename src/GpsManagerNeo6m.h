#ifndef GPS_MANAGER_NEO6M_H
#define GPS_MANAGER_NEO6M_H

#include "GpsManager.h"

class GpsManagerNeo6m : public GpsManager {
public:
  explicit GpsManagerNeo6m(HardwareSerial& serialPort = Serial2);

  bool begin(int rxPin = 16, int txPin = 17, unsigned long baudRate = 9600) override;
  bool update() override;
  void toTelemetry(MsgTelemetry& telemetry) const override;

  bool hasFix() const override;
  uint32_t lastNmeaDate() const override;
  uint32_t lastGpsTimeCentis() const override;

private:
  static const int MAX_NMEA_LINE = 128;
  static const int MAX_FIELDS = 16;

  HardwareSerial& _serial;
  char _nmeaBuffer[MAX_NMEA_LINE];
  int _nmeaIndex;
  int _rxPin;
  int _txPin;
  unsigned long _baudRate;

  // Último estado normalizado del receptor
  uint32_t _unixTime;
  int32_t  _lat;
  int32_t  _lon;
  int32_t  _sogCentis;
  int32_t  _cogCentis;
  uint32_t _gpsFlags;
  uint32_t _lastDate;
  uint32_t _lastGpsTimeCentis;

  void sendRawCommand(const char* cmd);
  bool processSentence(const char* rawLine);

  static int splitCsvInPlace(char* line, char* fields[], int maxFields);
  static bool verifyNmeaChecksum(const char* sentence);
  static int32_t convertCoordToE7(double nmeaCoord, char dir);
  static uint32_t toUnixTimestamp(uint32_t ddmmaa, double utcTime);
  static uint32_t buildGpsFlags(bool validFix, char modeChar, double magVarDeg, char magDir);
};

#endif // GPS_MANAGER_NEO6M_H