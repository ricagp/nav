#include "GpsManagerNeo6m.h"
#include <math.h>
#include <stdlib.h>
#include <string.h>

GpsManagerNeo6m::GpsManagerNeo6m(HardwareSerial& serialPort)
    : _serial(serialPort),
      _rxPin(16),
      _txPin(17),
      _baudRate(9600),
      _nmeaIndex(0),
      _unixTime(0),
      _lat(0),
      _lon(0),
      _sogCentis(0),
      _cogCentis(0),
      _gpsFlags(0),
      _lastDate(0),
      _lastGpsTimeCentis(0) {
  memset(_nmeaBuffer, 0, sizeof(_nmeaBuffer));
}

bool GpsManagerNeo6m::begin(int rxPin, int txPin, unsigned long baudRate) {
  _rxPin = rxPin;
  _txPin = txPin;
  _baudRate = baudRate;
  _nmeaIndex = 0;
  memset(_nmeaBuffer, 0, sizeof(_nmeaBuffer));

  _serial.begin(_baudRate, SERIAL_8N1, _rxPin, _txPin);

  // Desactiva sentencias NMEA secundarias en u-blox NEO-6M para dejar solo RMC
  sendRawCommand("$PUBX,40,GGA,0,0,0,0,0,0*5A\r\n");
  sendRawCommand("$PUBX,40,GSV,0,0,0,0,0,0*59\r\n");
  sendRawCommand("$PUBX,40,GLL,0,0,0,0,0,0*5C\r\n");
  sendRawCommand("$PUBX,40,VTG,0,0,0,0,0,0*5E\r\n");
  sendRawCommand("$PUBX,40,GSA,0,0,0,0,0,0*4E\r\n");

  return true;
}

bool GpsManagerNeo6m::update() {
  bool newValidFix = false;

  while (_serial.available() > 0) {
    char c = static_cast<char>(_serial.read());

    if (c == '\n' || c == '\r') {
      if (_nmeaIndex > 0) {
        _nmeaBuffer[_nmeaIndex] = '\0';

#if DEBUG_GPS
        Serial.printf("[GPS RAW] %s\n", _nmeaBuffer);
#endif

        if (processSentence(_nmeaBuffer)) {
          newValidFix = true;
        }
        _nmeaIndex = 0;
      }
    } else if (_nmeaIndex < MAX_NMEA_LINE - 1) {
      if (static_cast<uint8_t>(c) >= 32) {
        _nmeaBuffer[_nmeaIndex++] = c;
      }
    } else {
      // Desborde de línea: reiniciar buffer para evitar tramas corruptas
      _nmeaIndex = 0;
    }
  }

  return newValidFix;
}

void GpsManagerNeo6m::toTelemetry(MsgTelemetry& telemetry) const {
  telemetry.unix_time = _unixTime;
  telemetry.lat       = _lat;
  telemetry.lon       = _lon;
  telemetry.sog       = _sogCentis;
  telemetry.cog       = _cogCentis;
  telemetry.gps_flags = _gpsFlags;
}

bool GpsManagerNeo6m::hasFix() const {
  return (_gpsFlags & 0x01u) != 0;
}

uint32_t GpsManagerNeo6m::lastNmeaDate() const {
  return _lastDate;
}

uint32_t GpsManagerNeo6m::lastGpsTimeCentis() const {
  return _lastGpsTimeCentis;
}

void GpsManagerNeo6m::sendRawCommand(const char* cmd) {
  _serial.print(cmd);
}

int GpsManagerNeo6m::splitCsvInPlace(char* line, char* fields[], int maxFields) {
  int count = 0;
  if (maxFields <= 0) return 0;

  fields[count++] = line;
  for (char* p = line; *p != '\0'; ++p) {
    if (*p == ',' || *p == '*') {
      *p = '\0';
      if (count < maxFields) {
        fields[count++] = p + 1;
      }
    }
  }
  return count;
}

bool GpsManagerNeo6m::verifyNmeaChecksum(const char* sentence) {
  if (!sentence || sentence[0] != '$') return false;
  const char* star = strchr(sentence, '*');
  if (!star || strlen(star) < 3) return false;

  uint8_t calc = 0;
  for (const char* p = sentence + 1; p < star; ++p) {
    calc ^= static_cast<uint8_t>(*p);
  }

  char* endPtr = nullptr;
  long expected = strtol(star + 1, &endPtr, 16);
  if (endPtr == star + 1 || expected < 0 || expected > 0xFF) return false;

  return calc == static_cast<uint8_t>(expected);
}

int32_t GpsManagerNeo6m::convertCoordToE7(double nmeaCoord, char dir) {
  int degrees = static_cast<int>(nmeaCoord / 100.0);
  double minutes = nmeaCoord - (static_cast<double>(degrees) * 100.0);
  double degDecimal = static_cast<double>(degrees) + (minutes / 60.0);
  if (dir == 'S' || dir == 'W') {
    degDecimal = -degDecimal;
  }
  return static_cast<int32_t>(llround(degDecimal * 10000000.0));
}

uint32_t GpsManagerNeo6m::toUnixTimestamp(uint32_t ddmmaa, double utcTime) {
  if (ddmmaa == 0) return 0;

  int day   = static_cast<int>(ddmmaa / 10000u);
  int month = static_cast<int>((ddmmaa / 100u) % 100u);
  int year  = 2000 + static_cast<int>(ddmmaa % 100u);

  uint32_t hhmmss = static_cast<uint32_t>(utcTime);
  int hour = static_cast<int>(hhmmss / 10000u);
  int min  = static_cast<int>((hhmmss / 100u) % 100u);
  int sec  = static_cast<int>(hhmmss % 100u);

  int y = year - (month <= 2 ? 1 : 0);
  int era = (y >= 0 ? y : y - 399) / 400;
  unsigned yoe = static_cast<unsigned>(y - era * 400);
  unsigned doy = (153u * static_cast<unsigned>(month + (month > 2 ? -3 : 9)) + 2u) / 5u +
                 static_cast<unsigned>(day) - 1u;
  unsigned doe = yoe * 365u + yoe / 4u - yoe / 100u + doy;
  int32_t daysSinceEpoch = era * 146097 + static_cast<int32_t>(doe) - 719468;

  uint64_t totalSecs = static_cast<uint64_t>(daysSinceEpoch) * 86400ULL +
                       static_cast<uint64_t>(hour) * 3600ULL +
                       static_cast<uint64_t>(min) * 60ULL +
                       static_cast<uint64_t>(sec);
  return static_cast<uint32_t>(totalSecs);
}

uint32_t GpsManagerNeo6m::buildGpsFlags(bool validFix, char modeChar, double magVarDeg, char magDir) {
  uint32_t flags = 0;

  // bit 0: fix válido (1 = A/ok, 0 = V)
  if (validFix) {
    flags |= (1u << 0);
  }

  // bits 1..2: modo (0=N, 1=A, 2=D, 3=E)
  uint32_t modeCode = 0;
  switch (modeChar) {
    case 'A': modeCode = 1u; break;
    case 'D': modeCode = 2u; break;
    case 'E': modeCode = 3u; break;
    case 'N':
    default:  modeCode = 0u; break;
  }
  flags |= ((modeCode & 0x3u) << 1);

  // bit 3: signo var. mag. (0=E/+, 1=W/-)
  if (magDir == 'W' || magDir == 'w') {
    flags |= (1u << 3);
  }

  // bits 4..15: var. mag. × 100
  uint32_t magScaled = static_cast<uint32_t>(llround(fabs(magVarDeg) * 100.0)) & 0xFFFu;
  flags |= (magScaled << 4);

  return flags;
}

bool GpsManagerNeo6m::processSentence(const char* rawLine) {
  if (!verifyNmeaChecksum(rawLine)) {
    return false;
  }

  if (strncmp(rawLine, "$GPRMC,", 7) != 0 && strncmp(rawLine, "$GNRMC,", 7) != 0) {
    return false;
  }

  char buf[MAX_NMEA_LINE];
  strncpy(buf, rawLine, sizeof(buf));
  buf[sizeof(buf) - 1] = '\0';

  char* fields[MAX_FIELDS];
  int n = splitCsvInPlace(buf, fields, MAX_FIELDS);

  // 0: $GxRMC, 1: UTC, 2: Status, 3: Lat, 4: N/S, 5: Lon, 6: E/W,
  // 7: SOG (nudos), 8: COG (grados), 9: Date (ddmmyy), 10: MagVar, 11: MagVar E/W, 12: Mode
  if (n < 10) {
    return false;
  }

  double utcVal = (fields[1][0] != '\0') ? atof(fields[1]) : 0.0;
  bool isValid  = (fields[2][0] == 'A');
  char modeChar = (n > 12 && fields[12][0] != '\0') ? fields[12][0] : (isValid ? 'A' : 'N');
  double magVar = (n > 10 && fields[10][0] != '\0') ? atof(fields[10]) : 0.0;
  char magDir   = (n > 11 && fields[11][0] != '\0') ? fields[11][0] : 'E';

  if (fields[1][0] != '\0') {
    uint32_t hhmmss = static_cast<uint32_t>(utcVal);
    uint32_t h = hhmmss / 10000u;
    uint32_t m = (hhmmss / 100u) % 100u;
    uint32_t s = hhmmss % 100u;
    uint32_t cs = static_cast<uint32_t>(llround((utcVal - static_cast<double>(hhmmss)) * 100.0));
    if (cs >= 100u) {
      cs = 0u;
      s += 1u;
    }
    _lastGpsTimeCentis = ((h * 3600u + m * 60u + s) * 100u) + cs;
  }

  if (fields[9][0] != '\0') {
    _lastDate = static_cast<uint32_t>(strtoul(fields[9], nullptr, 10));
    if (fields[1][0] != '\0') {
      _unixTime = toUnixTimestamp(_lastDate, utcVal);
    }
  }

  _gpsFlags = buildGpsFlags(isValid, modeChar, magVar, magDir);

  if (isValid &&
      fields[3][0] != '\0' && fields[4][0] != '\0' &&
      fields[5][0] != '\0' && fields[6][0] != '\0') {
    double latNmea = atof(fields[3]);
    char ns        = fields[4][0];
    double lonNmea = atof(fields[5]);
    char ew        = fields[6][0];

    _lat = convertCoordToE7(latNmea, ns);
    _lon = convertCoordToE7(lonNmea, ew);

    if (fields[7][0] != '\0') {
      double sogKnots = atof(fields[7]);
      _sogCentis = static_cast<int32_t>(llround(sogKnots * 100.0));
    }

    if (fields[8][0] != '\0') {
      double cogDeg = atof(fields[8]);
      _cogCentis = static_cast<int32_t>(llround(cogDeg * 100.0));
    }

#if DEBUG_GPS
    Serial.println("[GPS] -> Trama RMC procesada con FIX VÁLIDO (A).");
#endif
    return true;
  }

#if DEBUG_GPS
  Serial.println("[GPS] -> Trama RMC recibida sin cobertura (V).");
#endif
  return false;
}