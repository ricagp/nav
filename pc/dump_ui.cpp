#include <errno.h>
#include <inttypes.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#include "../src/SensorTypes.h"

static void printUtcTime(uint32_t unixTime) {
  if (unixTime == 0U) {
    printf("0 (sin fecha)\n");
    return;
  }

  time_t raw = static_cast<time_t>(unixTime);
  struct tm utcTm {};
  if (gmtime_r(&raw, &utcTm) != nullptr) {
    char buf[32];
    if (strftime(buf, sizeof(buf), "%Y-%m-%d %H:%M:%S UTC", &utcTm) > 0) {
      printf("%" PRIu32 " (%s)\n", unixTime, buf);
      return;
    }
  }
  printf("%" PRIu32 "\n", unixTime);
}

static void printRecord(const MsgUserInput& rec, size_t index) {
  const uint16_t msgType = get_msg_type(rec.msg_id);
  const uint16_t txId    = get_tx_id(rec.msg_id);

  printf("registro: %zu\n", index);
  printf("msg_id: %" PRIu32 " (0x%08" PRIX32 ")\n", rec.msg_id, rec.msg_id);
  printf("msg_type: %" PRIu16 "\n", msgType);
  printf("tx_id: %" PRIu16 "\n", txId);
  printf("unix_time: ");
  printUtcTime(rec.unix_time);

  // Ajusta estos campos si tu MsgUserInput usa otro nombre o arreglo de waypoints
  printf("wp0_lat: %" PRId32 "\n", rec.wp0_lat);
  printf("wp0_lon: %" PRId32 "\n", rec.wp0_lon);
  printf("wp1_lat: %" PRId32 "\n", rec.wp1_lat);
  printf("wp1_lon: %" PRId32 "\n", rec.wp1_lon);
  printf("wp2_lat: %" PRId32 "\n", rec.wp2_lat);
  printf("wp2_lon: %" PRId32 "\n", rec.wp2_lon);
  printf("wp3_lat: %" PRId32 "\n", rec.wp3_lat);
  printf("wp3_lon: %" PRId32 "\n", rec.wp3_lon);
  printf("wp4_lat: %" PRId32 "\n", rec.wp4_lat);
  printf("wp4_lon: %" PRId32 "\n", rec.wp4_lon);
  printf("wp5_lat: %" PRId32 "\n", rec.wp5_lat);
  printf("wp5_lon: %" PRId32 "\n", rec.wp5_lon);

  printf("-----\n");
}

int main(int argc, char** argv) {
  if (argc != 2) {
    fprintf(stderr, "Uso: %s <ruta_fichero_ui.bin>\n", argv[0]);
    return 1;
  }

  const char* path = argv[1];
  FILE* fp = fopen(path, "rb");
  if (!fp) {
    fprintf(stderr, "Error al abrir '%s': %s\n", path, strerror(errno));
    return 1;
  }

  if (fseek(fp, 0, SEEK_END) != 0) {
    fprintf(stderr, "Error en fseek en '%s': %s\n", path, strerror(errno));
    fclose(fp);
    return 1;
  }

  const long fileSizeLong = ftell(fp);
  if (fileSizeLong < 0) {
    fprintf(stderr, "Error en ftell en '%s': %s\n", path, strerror(errno));
    fclose(fp);
    return 1;
  }
  rewind(fp);

  const size_t fileSize = static_cast<size_t>(fileSizeLong);
  const size_t recSize  = sizeof(MsgUserInput);

  if (fileSize == 0) {
    printf("Fichero vacio (%s), 0 registros.\n", path);
    fclose(fp);
    return 0;
  }

  if (fileSize % recSize != 0) {
    fprintf(stderr,
            "Aviso: tamano de '%s' (%zu bytes) no es multiplo exacto de sizeof(MsgUserInput) (%zu bytes).\n",
            path, fileSize, recSize);
  }

  const size_t totalRecords = fileSize / recSize;
  MsgUserInput rec{};
  size_t index = 0;

  while (fread(&rec, recSize, 1, fp) == 1) {
    printRecord(rec, index++);
  }

  if (ferror(fp)) {
    fprintf(stderr, "Error leyendo '%s'\n", path);
    fclose(fp);
    return 1;
  }

  fclose(fp);

  if (index < totalRecords) {
    fprintf(stderr, "Aviso: se leyeron %zu de %zu registros completos.\n", index, totalRecords);
  }

  return 0;
}