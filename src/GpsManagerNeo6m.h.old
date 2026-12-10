#ifndef GPS_MANAGER_NEO6M_H
#define GPS_MANAGER_NEO6M_H

#include "GpsManager.h"

class GpsManagerNeo6m : public GpsManager {
public:
  // Construye el gestor del receptor NEO-6M con el puerto serie indicado
  explicit GpsManagerNeo6m(HardwareSerial& serialPort = Serial2);

  // Inicializa el UART y desactiva sentencias NMEA secundarias dejando RMC
  bool begin(int rxPin = 16, int txPin = 17, unsigned long baudRate = 9600) override;

  // Lee el puerto serie y devuelve true cuando se obtiene una lectura válida
  bool update() override;

private:
  static const int MAX_NMEA_LINE = 128;
  static const int MAX_FIELDS = 16;

  HardwareSerial& _serial;
  char _nmeaBuffer[MAX_NMEA_LINE];
  int _nmeaIndex;
  int _rxPin;
  int _txPin;
  unsigned long _baudRate;

  // Envía una trama o comando en crudo al receptor GPS
  void sendRawCommand(const char* cmd);

  // Parsea y valida una línea NMEA completa actualizando los campos del estado
  bool processSentence(const char* rawLine);

  // Divide una línea NMEA en campos separando por comas y asterisco in-place
  static int splitCsvInPlace(char* line, char* fields[], int maxFields);

  // Comprueba que el checksum hexadecimal NMEA coincida con el contenido de la trama
  static bool verifyNmeaChecksum(const char* sentence);

  // Convierte una coordenada NMEA (ddmm.mmmm) y hemisferio a grados × 1e7
  static int32_t convertCoordToE7(double nmeaCoord, char dir);

  // Calcula el timestamp Unix UTC a partir de la fecha DDMMAA y hora UTC
  static uint32_t toUnixTimestamp(uint32_t ddmmaa, double utcTime);

  // Empaqueta validez del fix, modo, signo y variación magnética en gpsFlags
  static uint32_t buildGpsFlags(bool validFix, char modeChar, double magVarDeg, char magDir);
};

#endif // GPS_MANAGER_NEO6M_H