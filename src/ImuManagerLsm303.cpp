#include "ImuManagerLsm303.h"
#include <math.h>

// Construye el gestor LSM303 con el bus I2C indicado e inicializa el sesgo del acelerómetro
Lsm303Manager::Lsm303Manager(TwoWire& wirePort)
    : _wire(wirePort),
      _accelBias{} {}

// Inicializa acelerómetro y magnetómetro en I2C y calcula el offset de calibración del acelerómetro
bool Lsm303Manager::begin() {
  _wire.beginTransmission(ACCEL_ADDR);
  _wire.write(0x20);
  _wire.write(0x27);
  uint8_t accelErr = _wire.endTransmission();

  _wire.beginTransmission(MAG_ADDR);
  _wire.write(0x02);
  _wire.write(0x00);
  uint8_t magErr = _wire.endTransmission();

  if (accelErr != 0 || magErr != 0) {
    return false;
  }

  delay(500);

  int64_t sumAx = 0;
  int64_t sumAy = 0;
  int64_t sumAz = 0;
  uint16_t validSamples = 0;

  int16_t tempAx = 0;
  int16_t tempAy = 0;
  int16_t tempAz = 0;

  for (uint16_t i = 0; i < CALIBRATION_SAMPLES; i++) {
    if (readAccelRaw(tempAx, tempAy, tempAz)) {
      sumAx += tempAx;
      sumAy += tempAy;
      sumAz += tempAz;
      validSamples++;
    }
    delay(10);
  }

  if (validSamples == 0) {
    return false;
  }

  const float fSamples = static_cast<float>(validSamples);
  _accelBias.ax = static_cast<float>(sumAx) / fSamples;
  _accelBias.ay = static_cast<float>(sumAy) / fSamples;
  _accelBias.az = (static_cast<float>(sumAz) / fSamples) - 1000.0f;

  return true;
}

// Lee acelerómetro y magnetómetro, calcula ángulos compensados y actualiza los atributos públicos
bool Lsm303Manager::update() {
  int16_t rawAx = 0, rawAy = 0, rawAz = 0;
  int16_t rawMx = 0, rawMy = 0, rawMz = 0;

  if (!readAccelRaw(rawAx, rawAy, rawAz) || !readMagRaw(rawMx, rawMy, rawMz)) {
    return false;
  }

  const float ax = static_cast<float>(rawAx) - _accelBias.ax;
  const float ay = static_cast<float>(rawAy) - _accelBias.ay;
  const float az = static_cast<float>(rawAz) - _accelBias.az;

  const float mx = -static_cast<float>(rawMx);
  const float my =  static_cast<float>(rawMy);
  const float mz =  static_cast<float>(rawMz);

  const float rollDeg  = atan2f(ay, az) * (180.0f / static_cast<float>(PI));
  const float pitchDeg = atan2f(-ax, sqrtf(ay * ay + az * az)) * (180.0f / static_cast<float>(PI));

  const float rollRad  = rollDeg * (static_cast<float>(PI) / 180.0f);
  const float pitchRad = pitchDeg * (static_cast<float>(PI) / 180.0f);

  const float xh = mx * cosf(pitchRad) + mz * sinf(pitchRad);
  const float yh = mx * sinf(rollRad) * sinf(pitchRad) -
                   my * cosf(rollRad) +
                   mz * cosf(pitchRad) * sinf(rollRad);

  const float headingDeg = calculateHeading(yh, xh);

  headingCentis = static_cast<int32_t>(lroundf(headingDeg * 100.0f));
  rollCentis    = static_cast<int32_t>(lroundf(rollDeg * 100.0f));
  pitchCentis   = static_cast<int32_t>(lroundf(pitchDeg * 100.0f));
  gyroXCentis   = 0;
  gyroYCentis   = 0;
  gyroZCentis   = 0;

  return true;
}

// Lee las cuentas crudas de 12 bits del acelerómetro por el bus I2C
bool Lsm303Manager::readAccelRaw(int16_t& ax, int16_t& ay, int16_t& az) {
  _wire.beginTransmission(ACCEL_ADDR);
  _wire.write(0x28 | 0x80);
  if (_wire.endTransmission() != 0) {
    return false;
  }

  _wire.requestFrom(ACCEL_ADDR, static_cast<uint8_t>(6));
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

// Lee las cuentas crudas del magnetómetro por el bus I2C
bool Lsm303Manager::readMagRaw(int16_t& mx, int16_t& my, int16_t& mz) {
  _wire.beginTransmission(MAG_ADDR);
  _wire.write(0x03);
  if (_wire.endTransmission() != 0) {
    return false;
  }

  _wire.requestFrom(MAG_ADDR, static_cast<uint8_t>(6));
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

// Calcula un rumbo en grados normalizado en el rango [0, 360)
float Lsm303Manager::calculateHeading(float x, float y) {
  float heading = atan2f(y, x) * (180.0f / static_cast<float>(PI));
  if (heading < 0.0f) {
    heading += 360.0f;
  }
  return heading;
}
