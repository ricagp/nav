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

struct MsgTelemetry {
  uint32_t msg_id;        // Campo 0: 16 bits bajos = tipo (ej. 0 = Tipo A), 16 bits altos = tx_id
  uint32_t unix_time;     // Campo 1: segundos UTC desde 1970-01-01 (NMEA RMC/ZDA)
  int32_t  secs_start;    // Campo 2: segundos desde la salida (negativos antes de salir, positivos tras salir)
  int32_t  lat;           // Campo 3: latitud en grados decimales × 1e7 (negativo = S, desde NMEA RMC/GGA)
  int32_t  lon;           // Campo 4: longitud en grados decimales × 1e7 (negativo = W, desde NMEA RMC/GGA)
  int32_t  sog;           // Campo 5: velocidad sobre el fondo en nudos × 100 (NMEA RMC/VTG)
  int32_t  cog;           // Campo 6: rumbo sobre el fondo en grados verdaderos × 100 (NMEA RMC/VTG)
  uint32_t gps_flags;     // Campo 7: bit 0 = fix válido (1=A/ok, 0=V), bits 1..2 = modo (0=N, 1=A, 2=D, 3=E), bit 3 = signo var. mag. (0=E/+, 1=W/-), bits 4..15 = var. mag. × 100, bits 16..31 = reservado/satélites
  int32_t  heading;       // Campo 8: yaw / proa del BNO en grados × 100 (0..35999)
  int32_t  roll;          // Campo 9: roll del BNO en grados × 100 (con signo)
  int32_t  pitch;         // Campo 10: pitch del BNO en grados × 100 (con signo)
  int32_t  gyro_x;        // Campo 11: velocidad angular X del BNO en °/s × 100
  int32_t  gyro_y;        // Campo 12: velocidad angular Y del BNO en °/s × 100
  int32_t  gyro_z;        // Campo 13: velocidad angular Z del BNO en °/s × 100
  int32_t  awa;           // Campo 14: dirección (Ángulo) del viento aparente del cliente en grados × 100
  int32_t  aws;           // Campo 15: velocidad (Speed)del viento aparente del cliente en nudos × 100
};

static_assert(sizeof(MsgTelemetry) == 64, "MsgTelemetry debe medir 64 bytes exactos");

static inline uint32_t make_msg_id(uint16_t msg_type, uint16_t tx_id) {
  return (static_cast<uint32_t>(tx_id) << 16) | static_cast<uint32_t>(msg_type);
}

static inline uint16_t get_msg_type(uint32_t msg_id) {
  return static_cast<uint16_t>(msg_id & 0xFFFFu);
}

static inline uint16_t get_tx_id(uint32_t msg_id) {
  return static_cast<uint16_t>((msg_id >> 16) & 0xFFFFu);
}

struct WebServerConfig {
    char ssid[64] = "";
    char password[64] = "";
    int txPower = 0;
    char ip[16] = "192.168.4.1";
    char gateway[16] = "192.168.4.1";
    char subnet[16] = "255.255.255.0";
};

struct MsgUserInput {
  uint32_t msg_id;        // Campo 0: 16 bits bajos = tipo (ej. 0 = Tipo A), 16 bits altos = tx_id
  uint32_t unix_time;     // Campo 1: segundos UTC desde 1970-01-01 (NMEA RMC/ZDA)
  int32_t  secs_start;    // Campo 2: segundos desde la salida (negativos antes de salir, positivos tras salir)
  int32_t  lat;           // Campo 3: latitud en grados decimales × 1e7 (negativo = S, desde NMEA RMC/GGA)
  int32_t  lon;           // Campo 4: longitud en grados decimales × 1e7 (negativo = W, desde NMEA RMC/GGA)
  int32_t  sog;           // Campo 5: velocidad sobre el fondo en nudos × 100 (NMEA RMC/VTG)
  int32_t  cog;           // Campo 6: rumbo sobre el fondo en grados verdaderos × 100 (NMEA RMC/VTG)
  uint32_t gps_flags;     // Campo 7: bit 0 = fix válido (1=A/ok, 0=V), bits 1..2 = modo (0=N, 1=A, 2=D, 3=E), bit 3 = signo var. mag. (0=E/+, 1=W/-), bits 4..15 = var. mag. × 100, bits 16..31 = reservado/satélites
  int32_t  heading;       // Campo 8: yaw / proa del BNO en grados × 100 (0..35999)
  int32_t  roll;          // Campo 9: roll del BNO en grados × 100 (con signo)
  int32_t  pitch;         // Campo 10: pitch del BNO en grados × 100 (con signo)
  int32_t  gyro_x;        // Campo 11: velocidad angular X del BNO en °/s × 100
  int32_t  gyro_y;        // Campo 12: velocidad angular Y del BNO en °/s × 100
  int32_t  gyro_z;        // Campo 13: velocidad angular Z del BNO en °/s × 100
  int32_t  awa;           // Campo 14: dirección (Ángulo) del viento aparente del cliente en grados × 100
  int32_t  aws;           // Campo 15: velocidad (Speed)del viento aparente del cliente en nudos × 100

  int32_t  wp0_lat;       // Campo 16: waypoint 0 - latitud en grados decimales × 1e7 (negativo = S)
  int32_t  wp0_lon;       // Campo 17: waypoint 0 - longitud en grados decimales × 1e7 (negativo = W)
  int32_t  wp1_lat;       // Campo 18: waypoint 1 - latitud en grados decimales × 1e7 (negativo = S)
  int32_t  wp1_lon;       // Campo 19: waypoint 1 - longitud en grados decimales × 1e7 (negativo = W)
  int32_t  wp2_lat;       // Campo 20: waypoint 2 - latitud en grados decimales × 1e7 (negativo = S)
  int32_t  wp2_lon;       // Campo 21: waypoint 2 - longitud en grados decimales × 1e7 (negativo = W)
  int32_t  wp3_lat;       // Campo 22: waypoint 3 - latitud en grados decimales × 1e7 (negativo = S)
  int32_t  wp3_lon;       // Campo 23: waypoint 3 - longitud en grados decimales × 1e7 (negativo = W)
  int32_t  wp4_lat;       // Campo 24: waypoint 4 - latitud en grados decimales × 1e7 (negativo = S)
  int32_t  wp4_lon;       // Campo 25: waypoint 4 - longitud en grados decimales × 1e7 (negativo = W)
  int32_t  wp5_lat;       // Campo 26: waypoint 5 - latitud en grados decimales × 1e7 (negativo = S)
  int32_t  wp5_lon;       // Campo 27: waypoint 5 - longitud en grados decimales × 1e7 (negativo = W)
  int32_t  secs_capture;  // Campo 28: segundos para la salida cuando suena la bocina de 10', 5' 1' o 0"
  uint32_t tack_flags;    // Campo 29: bits 0..1 = bordo/amura (0=desconocido, 1=babor, 2=estribor), bits 2..31 = flags de estado/modo
  int32_t  twa;           // Campo 30: dirección (Ángulo) del viento verdadera del cliente en grados × 100
  int32_t  tws;           // Campo 31: velocidad (Speed) del viento verdadera del cliente en nudos × 100
  int32_t  target_id;     // Campo 32: identificador del target seleccionado
  int32_t  aliade;        // Campo 33: marcación de la brújula del teléfono (alidada) en grados × 100
  uint32_t reserved;      // Campo 34: reservado / 0 (eliminado campo redundante de salida)
};

extern WebServerConfig g_webServerConfig;
extern MsgUserInput g_userInput;


//static_assert(sizeof(MsgUserInput) == 64, "MsgUserInput debe medir 64 bytes exactos");

struct MsgUiInput {
  uint32_t msg_id;        // Campo 0: 16 bits bajos = tipo (ej. 2 = Tipo C), 16 bits altos = sample_seq / tx_id
  uint32_t unix_time;     // Campo 1: segundos UTC de la captura
  int32_t  secs_start;    // Campo 2: segundos desde la salida al capturar (negativos antes de salir, positivos tras salir)
  uint32_t tack_flags;    // Campo 3: bits 0..1 = bordo/amura (0=desconocido, 1=babor, 2=estribor), bits 2..31 = flags de estado/modo
  int32_t  awa;           // Campo 4: dirección (Ángulo) del viento aparente del cliente en grados × 100
  int32_t  aws;           // Campo 5: velocidad (Speed)del viento aparente del cliente en nudos × 100
  int32_t  target_id;     // Campo 6: identificador del target seleccionado
  int32_t  aliade;        // Campo 7: marcación de la brújula del teléfono (alidada) en grados × 100
  int32_t  phone_lat;     // Campo 8: latitud del teléfono en grados decimales × 1e7 (negativo = S, 0 si no aplica)
  int32_t  phone_lon;     // Campo 9: longitud del teléfono en grados decimales × 1e7 (negativo = W, 0 si no aplica)
  uint32_t phone_acc_age; // Campo 10: bits 0..15 = precisión estimada (m × 100 o cm), bits 16..31 = antigüedad de posición (s o ms)
  uint32_t client_ip;     // Campo 11: IPv4 del cliente empaquetada en 32 bits (rellenada/asegurada por ESP32)
  int32_t  extra_1;       // Campo 12: auxiliar 1 / reservado
  int32_t  extra_2;       // Campo 13: auxiliar 2 / reservado
  int32_t  extra_3;       // Campo 14: auxiliar 3 / reservado
  int32_t  extra_4;       // Campo 15: auxiliar 4 / reservado
};


static_assert(sizeof(MsgUiInput) == 64, "MsgUiInput debe medir 64 bytes exactos");

struct SdTelemetryUiInput {
  MsgTelemetry esp_sensors;   // Campos 0..15 (64 bytes): copia de sensores del ESP32 en ese instante
  MsgUiInput   client_sample; // Campos 16..31 (64 bytes): bloque Tipo C enviado por el cliente
};

static_assert(sizeof(SdTelemetryUiInput) == 128, "SdTelemetryUiInput debe medir 128 bytes exactos");

static inline void build_sd_telemetry_ui_input(
    SdTelemetryUiInput& out,
    const MsgTelemetry& current_sensors,
    const MsgUiInput& from_client,
    uint32_t client_ip_u32) {
  memcpy(&out.esp_sensors, &current_sensors, sizeof(MsgTelemetry));
  memcpy(&out.client_sample, &from_client, sizeof(MsgUiInput));
  out.client_sample.client_ip = client_ip_u32;
}


#endif