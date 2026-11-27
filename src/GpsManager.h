#ifndef GPS_MANAGER_H
#define GPS_MANAGER_H

#include <Arduino.h>
#include <stdint.h>

class GpsManager {
public:
  uint32_t unixTime = 0;
  int32_t  latE7 = 0;          // grados decimales × 1e7 (negativo = S)
  int32_t  lonE7 = 0;          // grados decimales × 1e7 (negativo = W)
  int32_t  sogCentis = 0;      // nudos × 100
  int32_t  cogCentis = 0;      // grados verdaderos × 100
  uint32_t gpsFlags = 0;
  uint32_t lastDate = 0;       // DDMMAA
  uint32_t lastGpsTimeCentis = 0;

  // Destructor virtual por defecto para liberar correctamente subclases a través de la interfaz base
  virtual ~GpsManager() = default;

  // Inicializa el hardware y el puerto serie del receptor GPS
  virtual bool begin(int rxPin = 16, int txPin = 17, unsigned long baudRate = 9600) = 0;

  // Lee y procesa datos entrantes; devuelve true cuando se dispone de una lectura válida
  virtual bool update() = 0;

  // Indica si el receptor cuenta actualmente con un fix de posición válido
  virtual bool hasFix() const { return (gpsFlags & 0x01u) != 0; }
};

#endif // GPS_MANAGER_H