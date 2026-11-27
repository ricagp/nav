#ifndef IMU_MANAGER_H
#define IMU_MANAGER_H

#include <Arduino.h>
#include <stdint.h>

class ImuManager {
public:
  int32_t headingCentis = 0;  // Rumbo / orientación en grados × 100
  int32_t rollCentis = 0;     // Alabeo (roll) en grados × 100
  int32_t pitchCentis = 0;    // Cabeceo (pitch) en grados × 100
  int32_t gyroXCentis = 0;    // Velocidad angular eje X en °/s × 100
  int32_t gyroYCentis = 0;    // Velocidad angular eje Y en °/s × 100
  int32_t gyroZCentis = 0;    // Velocidad angular eje Z en °/s × 100

  // Destructor virtual por defecto para liberar correctamente subclases desde la interfaz base
  virtual ~ImuManager() = default;

  // Inicializa el hardware del sensor y devuelve true si la puesta en marcha es correcta
  virtual bool begin() = 0;

  // Lee el sensor y actualiza los campos públicos; devuelve true si hay una lectura válida
  virtual bool update() = 0;
};

#endif // IMU_MANAGER_H