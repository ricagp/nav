#ifndef GPS_MANAGER_H
#define GPS_MANAGER_H

#include <Arduino.h>
#include <stdint.h>
#include "SensorTypes.h"

class GpsManager {
public:
  virtual ~GpsManager() = default;

  // Inicializa el hardware / puerto del receptor GPS
  virtual bool begin(int rxPin = 16, int txPin = 17, unsigned long baudRate = 9600) = 0;

  // Lee y procesa datos entrantes; devuelve true cuando se actualiza una lectura válida
  virtual bool update() = 0;

  // Vuelca únicamente los campos GPS en MsgTelemetry respetando unidades y escalas:
  // unix_time, lat (×1e7), lon (×1e7), sog (nudos ×100), cog (grados ×100), gps_flags
  virtual void toTelemetry(MsgTelemetry& telemetry) const = 0;

  // Consultas de estado independientes del hardware
  virtual bool hasFix() const = 0;
  virtual uint32_t lastNmeaDate() const = 0;      // DDMMAA si aplica
  virtual uint32_t lastGpsTimeCentis() const = 0; // Centésimas de segundo desde 00:00:00 UTC
};

#endif // GPS_MANAGER_H