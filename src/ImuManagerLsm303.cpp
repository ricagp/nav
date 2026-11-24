#include "ImuManagerLsm303.h"
#include <math.h>
#include <string.h>

ImuManagerLsm303::ImuManagerLsm303(TwoWire& wirePort, uint8_t accelAddr, uint8_t magAddr)
    : _wire(wirePort),
      _accelAddr(accelAddr),
      _magAddr(magAddr),
      _calibInt{},
      _calibFloat{},
      _rawData{} {
  _rawData.type = TYPE_IMU_RAW;
  _calibInt.type = TYPE_CALIBRATION_ACCEL;
  _calibInt.firmwareVersion = 1;
  _calibInt.samples = CALIBRATION_SAMPLES;
}

bool ImuManagerLsm303::readAccelRaw(int16_t& ax, int16_t& ay, int16_t& az) {
  _wire.beginTransmission(_accelAddr);
  _wire.write(0x28 | 0x80);
  if (_wire.endTransmission() != 0) {
    return false;
  }

  _wire.requestFrom(_accelAddr, static_cast<uint8_t>(6));
  if (_wire.available() >= 6) {
    uint8_t xL = _wire.read(), xH = _wire.read();
    uint8_t yL = _wire.read(), yH = _wire.read();
    uint8_t zL = _wire.read(), zH = _wire.read();
    ax = static_cast<int16_t>((static_cast<uint16_t>(xH) << 8) | xL) >> 4;
    ay = static_cast<int16_t>((static_cast<uint16_t>(yH) << 8) | yL) >> 4;
    az = static_cast<int16_t>((static_cast<uint16_t>(zH) << 8) | zL) >> 4;
    return true;
  }
  return false;
}

bool ImuManagerLsm303::readMagRaw(int16_t& mx, int16_t& my, int16_t& mz) {
  _wire.beginTransmission(_magAddr);
  _wire.write(0x03);
  if (_wire.endTransmission() != 0) {
    return false;
  }

  _wire.requestFrom(_magAddr, static_cast<uint8_t>(6));
  if (_wire.available() >= 6) {
    uint8_t xH = _wire.read(), xL = _wire.read();
    uint8_t zH = _wire.read(), zL = _wire.read();
    uint8_t yH = _wire.read(), yL = _wire.read();
    mx = static_cast<int16_t>((static_cast<uint16_t>(xH) << 8) | xL);
    mz = static_cast<int16_t>((static_cast<uint16_t>(zH) << 8) | zL);
    my = static_cast<int16_t>((static_cast<uint16_t>(yH) << 8) | yL);
    return true;
  }
  return false;
}

float ImuManagerLsm303::calculateHeadingDeg(float x, float y) {
  float heading = atan2f(y, x) * (180.0f / static_cast<float>(PI));
  if (heading < 0.0f) {
    heading += 360.0f;
  }
  return heading;
}

int32_t ImuManagerLsm303::scaleCentis(float val) {
  return static_cast<int32_t>(lroundf(val * 100.0f));
}

bool ImuManagerLsm303::begin() {
  _wire.beginTransmission(_accelAddr);
  _wire.write(0x20);
  _wire.write(0x27);
  uint8_t accelErr = _wire.endTransmission();

  _wire.beginTransmission(_magAddr);
  _wire.write(0x02);
  _wire.write(0x00);
  uint8_t magErr = _wire.endTransmission();

  if (accelErr != 0 || magErr != 0) {
    return false;
  }

  delay(500);

  memset(&_calibInt, 0, sizeof(_calibInt));
  memset(&_calibFloat, 0, sizeof(_calibFloat));
  _calibInt.type = TYPE_CALIBRATION_ACCEL;
  _calibInt.firmwareVersion = 1;
  _calibInt.samples = CALIBRATION_SAMPLES;

  int16_t temp_ax = 0, temp_ay = 0, temp_az = 0;
  for (uint16_t i = 0; i < _calibInt.samples; i++) {
    if (readAccelRaw(temp_ax, temp_ay, temp_az)) {
      _calibInt.sum_ax += temp_ax;
      _calibInt.sum_ay += temp_ay;
      _calibInt.sum_az += temp_az;
    }
    delay(10);
  }

  const float fSamples = static_cast<float>(_calibInt.samples);
  _calibFloat.ax = static_cast<float>(_calibInt.sum_ax) / fSamples;
  _calibFloat.ay = static_cast<float>(_calibInt.sum_ay) / fSamples;
  _calibFloat.az = (static_cast<float>(_calibInt.sum_az) / fSamples) - 1000.0f;

  return true;
}

void ImuManagerLsm303::update() {
  _rawData.timestamp = millis();
  readAccelRaw(_rawData.ax, _rawData.ay, _rawData.az);
  readMagRaw(_rawData.mx, _rawData.my, _rawData.mz);
}

ImuScaledData ImuManagerLsm303::computeScaled(bool applyCalib, bool applyTiltComp) const {
  float ax = static_cast<float>(_rawData.ax);
  float ay = static_cast<float>(_rawData.ay);
  float az = static_cast<float>(_rawData.az);
  float mx = -static_cast<float>(_rawData.mx);
  float my =  static_cast<float>(_rawData.my);
  float mz =  static_cast<float>(_rawData.mz);

  if (applyCalib) {
    ax -= _calibFloat.ax;
    ay -= _calibFloat.ay;
    az -= _calibFloat.az;
    mx -= _calibFloat.mx;
    my -= _calibFloat.my;
  }

  const float rollDeg  = atan2f(ay, az) * (180.0f / static_cast<float>(PI));
  const float pitchDeg = atan2f(-ax, sqrtf(ay * ay + az * az)) * (180.0f / static_cast<float>(PI));

  float headingDeg = 0.0f;
  if (applyTiltComp) {
    const float rollRad  = rollDeg * (static_cast<float>(PI) / 180.0f);
    const float pitchRad = pitchDeg * (static_cast<float>(PI) / 180.0f);
    const float xh = mx * cosf(pitchRad) + mz * sinf(pitchRad);
    const float yh = mx * sinf(rollRad) * sinf(pitchRad) -
                     my * cosf(rollRad) +
                     mz * cosf(pitchRad) * sinf(rollRad);
    headingDeg = calculateHeadingDeg(yh, xh);
  } else {
    headingDeg = calculateHeadingDeg(my, mx);
  }

  ImuScaledData out;
  out.heading = scaleCentis(headingDeg);
  out.roll    = scaleCentis(rollDeg);
  out.pitch   = scaleCentis(pitchDeg);
  // El LSM303 no integra giroscopio; si otro sensor lo aporta, se rellena en su subclase
  out.gyro_x  = 0;
  out.gyro_y  = 0;
  out.gyro_z  = 0;
  return out;
}

ImuScaledData ImuManagerLsm303::getRawScaled() const {
  return computeScaled(false, false);
}

ImuScaledData ImuManagerLsm303::getCalibratedScaled() const {
  return computeScaled(true, false);
}

ImuScaledData ImuManagerLsm303::getCompensatedScaled() const {
  return computeScaled(true, true);
}

void ImuManagerLsm303::toTelemetry(MsgTelemetry& telemetry) const {
  const ImuScaledData d = getCompensatedScaled();
  telemetry.heading = d.heading;
  telemetry.roll    = d.roll;
  telemetry.pitch   = d.pitch;
  telemetry.gyro_x  = d.gyro_x;
  telemetry.gyro_y  = d.gyro_y;
  telemetry.gyro_z  = d.gyro_z;
}