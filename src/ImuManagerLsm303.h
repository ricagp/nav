#ifndef LSM303_MANAGER_H
#define LSM303_MANAGER_H

#include "ImuManager.h"
#include <Arduino.h>
#include <Wire.h>
#include <stdint.h>

class Lsm303Manager : public ImuManager {
public:
  // Construye el gestor del sensor LSM303 asociado al bus I2C indicado
  explicit Lsm303Manager(TwoWire& wirePort = Wire);

  // Inicializa acelerómetro y magnetómetro en I2C y ejecuta la calibración inicial
  bool begin() override;

  // Lee acelerómetro y magnetómetro y actualiza los campos públicos escalados × 100
  bool update() override;

private:
  static constexpr uint8_t ACCEL_ADDR = 0x18;
  static constexpr uint8_t MAG_ADDR   = 0x1E;
  static constexpr uint16_t CALIBRATION_SAMPLES = 100;

  struct AccelBias {
    float ax = 0.0f;
    float ay = 0.0f;
    float az = 0.0f;
  };

  TwoWire& _wire;
  AccelBias _accelBias;

  // Lee las cuentas crudas de 12 bits del acelerómetro por I2C
  bool readAccelRaw(int16_t& ax, int16_t& ay, int16_t& az);

  // Lee las cuentas crudas del magnetómetro por I2C
  bool readMagRaw(int16_t& mx, int16_t& my, int16_t& mz);

  // Calcula un rumbo normalizado en grados [0, 360) a partir de dos ejes
  static float calculateHeading(float x, float y);
};

#endif // LSM303_MANAGER_H