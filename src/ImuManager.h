#ifndef IMU_MANAGER_H
#define IMU_MANAGER_H

#include <Arduino.h>
#include <stdint.h>
#include "IUpdatable.h"
#include "SensorTypes.h"

// Estado de orientación y giroscopio normalizado en enteros escalados × 100:
// - heading: 0 .. 35999 (grados × 100)
// - roll, pitch: grados × 100 (con signo)
// - gyro_x, gyro_y, gyro_z: °/s × 100 (con signo)
struct ImuScaledData {
  int32_t heading = 0;
  int32_t roll    = 0;
  int32_t pitch   = 0;
  int32_t gyro_x  = 0;
  int32_t gyro_y  = 0;
  int32_t gyro_z  = 0;
};

class ImuManager : public IUpdatable {
public:
  virtual ~ImuManager() = default;

  virtual bool begin() override = 0;
  virtual void update() override = 0;

  // Vuelca orientación (grados × 100) y giroscopio (°/s × 100) en MsgTelemetry
  virtual void toTelemetry(MsgTelemetry& telemetry) const = 0;

  // Lecturas escaladas × 100 independientes del hardware
  virtual ImuScaledData getRawScaled() const = 0;
  virtual ImuScaledData getCalibratedScaled() const = 0;
  virtual ImuScaledData getCompensatedScaled() const = 0;

  // Conveniencia opcional en grados / °/s (float) para UI o depuración
  virtual float getHeadingDeg(bool compensated = true) const {
    const ImuScaledData d = compensated ? getCompensatedScaled() : getRawScaled();
    return static_cast<float>(d.heading) / 100.0f;
  }

  virtual float getRollDeg(bool compensated = true) const {
    const ImuScaledData d = compensated ? getCompensatedScaled() : getRawScaled();
    return static_cast<float>(d.roll) / 100.0f;
  }

  virtual float getPitchDeg(bool compensated = true) const {
    const ImuScaledData d = compensated ? getCompensatedScaled() : getRawScaled();
    return static_cast<float>(d.pitch) / 100.0f;
  }
};

#endif // IMU_MANAGER_H