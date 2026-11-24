#ifndef IMU_MANAGER_LSM303_H
#define IMU_MANAGER_LSM303_H

#include <Wire.h>
#include "ImuManager.h"

class ImuManagerLsm303 : public ImuManager {
public:
  explicit ImuManagerLsm303(TwoWire& wirePort = Wire,
                            uint8_t accelAddr = 0x18,
                            uint8_t magAddr = 0x1E);

  bool begin() override;
  void update() override;

  void toTelemetry(MsgTelemetry& telemetry) const override;

  ImuScaledData getRawScaled() const override;
  ImuScaledData getCalibratedScaled() const override;
  ImuScaledData getCompensatedScaled() const override;

  // Acceso específico al LSM303 si se necesita calibración o datos crudos de registros
  const Lsm303RawData& getRawData() const { return _rawData; }
  const Lsm303AccelCalibration& getCalibrationInt() const { return _calibInt; }
  const Lsm303FloatData& getCalibrationFloat() const { return _calibFloat; }

private:
  static constexpr uint16_t CALIBRATION_SAMPLES = 100;

  TwoWire& _wire;
  uint8_t _accelAddr;
  uint8_t _magAddr;

  Lsm303AccelCalibration _calibInt;
  Lsm303FloatData _calibFloat;
  Lsm303RawData _rawData;

  bool readAccelRaw(int16_t& ax, int16_t& ay, int16_t& az);
  bool readMagRaw(int16_t& mx, int16_t& my, int16_t& mz);

  static float calculateHeadingDeg(float x, float y);
  static int32_t scaleCentis(float val);
  ImuScaledData computeScaled(bool applyCalib, bool applyTiltComp) const;
};

#endif // IMU_MANAGER_LSM303_H