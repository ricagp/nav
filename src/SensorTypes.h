#ifndef SENSOR_TYPES_H
#define SENSOR_TYPES_H

#include <Arduino.h>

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

// 4. Datos de GPS
struct GpsRmcPacket {
    uint8_t  type      = TYPE_GPS_RMC;
    uint32_t timestamp = 0;           // millis() del ESP32
    uint32_t gpsTime   = 0;           // Hora UTC formateada (hhmmsscc)
    uint32_t date      = 0;           // Fecha DDMMAA
    int32_t  lat       = 0;           // Latitud * 10^7
    int32_t  lon       = 0;           // Longitud * 10^7
    uint16_t speed     = 0;           // Velocidad sobre el fondo en nudos (multiplicada por 10 o en float)
    uint16_t course    = 0;           // Rumbo (Course Over Ground) en grados (multiplicado por 10)
    uint8_t  valid     = 0;           // 1 si es 'A' (activo/válido), 0 si es 'V' (void)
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
#include <stdint.h>
#include <string.h>

struct MsgTelemetry {
  uint32_t msg_id;        // Campo 0: 16 bits bajos = tipo (ej. 0 = Tipo A), 16 bits altos = tx_id
  uint32_t unix_time;     // Campo 1: segundos UTC desde 1970-01-01
  int32_t  secs_to_start; // Campo 2: segundos hasta/desde la salida (con signo)
  int32_t  lat;           // Campo 3: latitud escalada
  int32_t  lon;           // Campo 4: longitud escalada
  int32_t  sog;           // Campo 5: velocidad sobre el fondo
  int32_t  cog;           // Campo 6: rumbo sobre el fondo
  uint32_t nav_flags_var; // Campo 7: estado, modo y variación magnética
  int32_t  heading;       // Campo 8: yaw / proa del BNO
  int32_t  roll;          // Campo 9: roll del BNO
  int32_t  pitch;         // Campo 10: pitch del BNO
  int32_t  gyro_x;        // Campo 11: giroscopio X
  int32_t  gyro_y;        // Campo 12: giroscopio Y
  int32_t  gyro_z;        // Campo 13: giroscopio Z
  int32_t  wind_dir;      // Campo 14: dirección viento aparente
  int32_t  wind_spd;      // Campo 15: velocidad viento aparente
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

struct MsgWaypoints {
  uint32_t msg_id;        // Campo 0: 16 bits bajos = tipo (ej. 1 = Tipo B), 16 bits altos = tx_id
  uint32_t unix_time;     // Campo 1: segundos UTC del registro o cambio
  int32_t  secs_to_start; // Campo 2: segundos hasta/desde la salida al registrar (con signo)
  int32_t  wp1_lat;       // Campo 3: waypoint 1 - latitud escalada
  int32_t  wp1_lon;       // Campo 4: waypoint 1 - longitud escalada
  int32_t  wp2_lat;       // Campo 5: waypoint 2 - latitud escalada
  int32_t  wp2_lon;       // Campo 6: waypoint 2 - longitud escalada
  int32_t  wp3_lat;       // Campo 7: waypoint 3 - latitud escalada
  int32_t  wp3_lon;       // Campo 8: waypoint 3 - longitud escalada
  int32_t  wp4_lat;       // Campo 9: waypoint 4 - latitud escalada
  int32_t  wp4_lon;       // Campo 10: waypoint 4 - longitud escalada
  int32_t  wp5_lat;       // Campo 11: waypoint 5 - latitud escalada
  int32_t  wp5_lon;       // Campo 12: waypoint 5 - longitud escalada
  int32_t  wp6_lat;       // Campo 13: waypoint 6 - latitud escalada
  int32_t  wp6_lon;       // Campo 14: waypoint 6 - longitud escalada
  uint32_t reserved;      // Campo 15: reservado / 0 (eliminado campo redundante de salida)
};

static_assert(sizeof(MsgWaypoints) == 64, "MsgWaypoints debe medir 64 bytes exactos");

struct MsgUiInput {
  uint32_t msg_id;        // Campo 0: 16 bits bajos = tipo (ej. 2 = Tipo C), 16 bits altos = sample_seq / tx_id
  uint32_t unix_time;     // Campo 1: segundos UTC de la captura
  int32_t  secs_to_start; // Campo 2: segundos hasta/desde la salida al capturar (con signo)
  uint32_t tack_flags;    // Campo 3: bordo/amura (babor/estribor) y flags de estado/modo
  int32_t  app_wind_dir;  // Campo 4: dirección del viento aparente enviada por el cliente
  int32_t  app_wind_spd;  // Campo 5: velocidad del viento aparente enviada por el cliente
  int32_t  target_id;     // Campo 6: identificador del target seleccionado
  int32_t  phone_bearing; // Campo 7: marcación de la brújula del teléfono (alidada)
  int32_t  phone_lat;     // Campo 8: latitud del teléfono (escalada, o 0 si no aplica)
  int32_t  phone_lon;     // Campo 9: longitud del teléfono (escalada, o 0 si no aplica)
  uint32_t phone_acc_age; // Campo 10: precisión estimada / antigüedad de la posición del teléfono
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