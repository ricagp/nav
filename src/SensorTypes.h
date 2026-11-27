#ifndef SENSOR_TYPES_H
#define SENSOR_TYPES_H

#include <Arduino.h>
#include <stdint.h>
#include <string.h>


#pragma pack(push, 1)

// Definición de tipos o tags identificadores ampliados
enum PacketType : uint8_t {
    TYPE_CALIBRATION_ACCEL = 0x01,
    TYPE_CALIBRATION_MAG   = 0x02,
    TYPE_IMU_RAW           = 0x03,
    TYPE_GPS_RMC           = 0x04
};

// 1. Estructura de calibración exclusiva para el Acelerómetro
struct Lsm303AccelCalibration {
    uint8_t  type = TYPE_CALIBRATION_ACCEL;
    uint8_t  firmwareVersion = 1;
    uint16_t samples;
    int32_t  sum_ax, sum_ay, sum_az;
};

// 2. Estructura de calibración exclusiva para el Magnetómetro (Hard Iron Min/Max)
struct Lsm303MagCalibration {
    uint8_t  type = TYPE_CALIBRATION_MAG;
    uint8_t  firmwareVersion = 1;
    int16_t  magMinX, magMaxX;
    int16_t  magMinY, magMaxY;
    int16_t  magMinZ, magMaxZ;
};

// 3. Datos crudos de la IMU (Acelerómetro + Magnetómetro en tiempo real)
struct Lsm303RawData {
    uint8_t  type = TYPE_IMU_RAW;
    uint32_t timestamp; // Momento exacto de la lectura física
    int16_t  ax, ay, az;
    int16_t  mx, my, mz;
};


#pragma pack(pop)

// Estructura en Float exclusivamente para cálculos internos en RAM
struct Lsm303FloatData {
    float ax, ay, az;
    float mx, my, mz;
    float roll;
    float pitch;
    float heading;
};


/*--------------------------------------------------*/

struct NavState {
  uint32_t msg_id;        // Campo 0: 16 bits bajos = tipo (ej. 0 = Tipo A), 16 bits altos = tx_id
  uint32_t es_millis;     // Campo 1: milisegundos o 0 si el mensaje no se ha inicializado
  uint32_t es_unix_time;     // Campo 2: segundos UTC desde 1970-01-01 (NMEA RMC/ZDA)
  int32_t  es_lat;           // Campo 3: latitud en grados decimales × 1e7 (negativo = S, desde NMEA RMC/GGA)
  int32_t  es_lon;           // Campo 4: longitud en grados decimales × 1e7 (negativo = W, desde NMEA RMC/GGA)
  int32_t  es_sog;           // Campo 5: velocidad sobre el fondo en nudos × 100 (NMEA RMC/VTG)
  int32_t  es_cog;           // Campo 6: rumbo sobre el fondo en grados verdaderos × 100 (NMEA RMC/VTG)
  uint32_t es_gps_flags;     // Campo 7: bit 0 = fix válido (1=A/ok, 0=V), bits 1..2 = modo (0=N, 1=A, 2=D, 3=E), bit 3 = signo var. mag. (0=E/+, 1=W/-), bits 4..15 = var. mag. × 100, bits 16..31 = reservado/satélites
  int32_t  es_heading;       // Campo 8: yaw / proa del BNO en grados × 100 (0..35999)
  int32_t  es_roll;          // Campo 9: roll del BNO en grados × 100 (con signo)
  int32_t  es_pitch;         // Campo 10: pitch del BNO en grados × 100 (con signo)
  int32_t  es_gyro_x;        // Campo 11: velocidad angular X del BNO en °/s × 100
  int32_t  es_gyro_y;        // Campo 12: velocidad angular Y del BNO en °/s × 100
  int32_t  es_gyro_z;        // Campo 13: velocidad angular Z del BNO en °/s × 100
  int32_t  es_awa;           // Campo 14: dirección (Ángulo) del viento aparente del cliente en grados × 100
  int32_t  es_aws;           // Campo 15: velocidad (Speed)del viento aparente del cliente en nudos × 100

  int32_t  ui_wp0_lat;       // Campo 16: waypoint 0 - latitud en grados decimales × 1e7 (negativo = S)
  int32_t  ui_wp0_lon;       // Campo 17: waypoint 0 - longitud en grados decimales × 1e7 (negativo = W)
  int32_t  ui_wp1_lat;       // Campo 18: waypoint 1 - latitud en grados decimales × 1e7 (negativo = S)
  int32_t  ui_wp1_lon;       // Campo 19: waypoint 1 - longitud en grados decimales × 1e7 (negativo = W)
  int32_t  ui_wp2_lat;       // Campo 20: waypoint 2 - latitud en grados decimales × 1e7 (negativo = S)
  int32_t  ui_wp2_lon;       // Campo 21: waypoint 2 - longitud en grados decimales × 1e7 (negativo = W)
  int32_t  ui_wp3_lat;       // Campo 22: waypoint 3 - latitud en grados decimales × 1e7 (negativo = S)
  int32_t  ui_wp3_lon;       // Campo 23: waypoint 3 - longitud en grados decimales × 1e7 (negativo = W)
  int32_t  ui_wp4_lat;       // Campo 24: waypoint 4 - latitud en grados decimales × 1e7 (negativo = S)
  int32_t  ui_wp4_lon;       // Campo 25: waypoint 4 - longitud en grados decimales × 1e7 (negativo = W)
  int32_t  ui_wp5_lat;       // Campo 26: waypoint 5 - latitud en grados decimales × 1e7 (negativo = S)
  int32_t  ui_wp5_lon;       // Campo 27: waypoint 5 - longitud en grados decimales × 1e7 (negativo = W)
  int32_t  ui_secs_start;  // Campo 28: segundos para la salida cuando suena la bocina de 10', 5' 1' o 0"
  uint32_t ui_tack_flags;    // Campo 29: bits 0..1 = bordo/amura (0=desconocido, 1=babor, 2=estribor), bits 2..31 = flags de estado
  int32_t  ui_twa;           // Campo 30: dirección (Ángulo) del viento verdadera del cliente en grados × 100
  int32_t  ui_tws;           // Campo 31: velocidad (Speed) del viento verdadera del cliente en nudos × 100
  int32_t  ui_target_id;     // Campo 32: identificador del target seleccionado
  int32_t  ui_aliade;        // Campo 33: marcación de la brújula del teléfono (alidada) en grados × 100
};

struct NavTelemetry {
  uint32_t msg_id;        // Campo 0: 16 bits bajos = tipo (ej. 0 = Tipo A), 16 bits altos = tx_id
  uint32_t es_millis;     // Campo 1: milisegundos o 0 si el mensaje no se ha inicializado
  uint32_t es_unix_time;     // Campo 2: segundos UTC desde 1970-01-01 (NMEA RMC/ZDA)
  int32_t  es_lat;           // Campo 3: latitud en grados decimales × 1e7 (negativo = S, desde NMEA RMC/GGA)
  int32_t  es_lon;           // Campo 4: longitud en grados decimales × 1e7 (negativo = W, desde NMEA RMC/GGA)
  int32_t  es_sog;           // Campo 5: velocidad sobre el fondo en nudos × 100 (NMEA RMC/VTG)
  int32_t  es_cog;           // Campo 6: rumbo sobre el fondo en grados verdaderos × 100 (NMEA RMC/VTG)
  uint32_t es_gps_flags;     // Campo 7: bit 0 = fix válido (1=A/ok, 0=V), bits 1..2 = modo (0=N, 1=A, 2=D, 3=E), bit 3 = signo var. mag. (0=E/+, 1=W/-), bits 4..15 = var. mag. × 100, bits 16..31 = reservado/satélites
  int32_t  es_heading;       // Campo 8: yaw / proa del BNO en grados × 100 (0..35999)
  int32_t  es_roll;          // Campo 9: roll del BNO en grados × 100 (con signo)
  int32_t  es_pitch;         // Campo 10: pitch del BNO en grados × 100 (con signo)
  int32_t  es_gyro_x;        // Campo 11: velocidad angular X del BNO en °/s × 100
  int32_t  es_gyro_y;        // Campo 12: velocidad angular Y del BNO en °/s × 100
  int32_t  es_gyro_z;        // Campo 13: velocidad angular Z del BNO en °/s × 100
  int32_t  es_awa;           // Campo 14: dirección (Ángulo) del viento aparente del cliente en grados × 100
  int32_t  es_aws;           // Campo 15: velocidad (Speed)del viento aparente del cliente en nudos × 100
};

static_assert(sizeof(NavTelemetry) == 64, "NavTelemetry debe medir 64 bytes exactos");
extern NavState g_NavState;


// static inline uint32_t make_msg_id(uint16_t msg_type, uint16_t tx_id) {
//   return (static_cast<uint32_t>(tx_id) << 16) | static_cast<uint32_t>(msg_type);
// }

// static inline uint16_t get_msg_type(uint32_t msg_id) {
//   return static_cast<uint16_t>(msg_id & 0xFFFFu);
// }

// static inline uint16_t get_tx_id(uint32_t msg_id) {
//   return static_cast<uint16_t>((msg_id >> 16) & 0xFFFFu);
// }

//--------------------------------------------------

struct WebServerConfig {
    char ssid[64] = "";
    char password[64] = "";
    int txPower = 0;
    char ip[16] = "192.168.4.1";
    char gateway[16] = "192.168.4.1";
    char subnet[16] = "255.255.255.0";
};


#endif