# Uso:
# .venv\Scripts\activate.bat
# cd pc
#   python telemetria.py 20261206
#   python telemetria.py telemetria/20261206

import argparse
import csv
import datetime
import json
import math
import os
import struct
from jinja2 import Environment, FileSystemLoader

HOURS_OFFSET = 1  # 1 para invierno, 2 para verano en Madrid
CSV_DELIMITER = ";"

# ==============================================================================
# ESTRUCTURAS EXACTAS DE NavManager_2.h
# ==============================================================================

# MsgTelemetry: 16 campos de 32 bits -> 64 bytes
TEL_FMT = "<IIiiiiiiiiiiiiii"
TEL_FIELDS = [
    "msg_id",      # uint32: bit 31 = 0 (Tel), bits 0..15 = tx_id
    "millis",      # uint32: ms
    "unix_time",   # uint32: segundos UTC desde 1970-01-01
    "lat",         # int32: grados * 1e7
    "lon",         # int32: grados * 1e7
    "sog",         # int32: nudos * 100
    "cog",         # int32: grados * 100
    "gps_flags",   # uint32: bit 0 = fix válido (1=A/ok, 0=V)
    "heading",     # int32: grados * 100
    "roll",        # int32: grados * 100
    "pitch",       # int32: grados * 100
    "gyro_x",      # int32: °/s * 100
    "gyro_y",      # int32: °/s * 100
    "gyro_z",      # int32: °/s * 100
    "awa",         # int32: grados * 100
    "aws",         # int32: nudos * 100
]

# MsgUI: 21 campos de 32 bits -> 84 bytes
UI_FMT = "<IIIiiiiiiiiiiiiiIiiii"
UI_FIELDS = [
    "msg_id",      # uint32: bit 31 = 1 (UI), bits 0..15 = tx_id
    "millis",      # uint32: ms
    "unix_time",   # uint32: segundos UTC
    "wp0_lat",     # int32: grados * 1e7
    "wp0_lon",     # int32: grados * 1e7
    "wp1_lat",     # int32: grados * 1e7
    "wp1_lon",     # int32: grados * 1e7
    "wp2_lat",     # int32: grados * 1e7
    "wp2_lon",     # int32: grados * 1e7
    "wp3_lat",     # int32: grados * 1e7
    "wp3_lon",     # int32: grados * 1e7
    "wp4_lat",     # int32: grados * 1e7
    "wp4_lon",     # int32: grados * 1e7
    "wp5_lat",     # int32: grados * 1e7
    "wp5_lon",     # int32: grados * 1e7
    "secs_start",  # int32: segundos para la salida
    "tack_flags",  # uint32: bits 0..1 = bordo/amura
    "twa",         # int32: grados * 100
    "tws",         # int32: nudos * 100
    "target_id",   # int32: id del target
    "aliade",      # int32: alidada en grados * 100
]

# UiLogRecord: MsgTelemetry (64 B) + MsgUI (84 B) -> 148 bytes
UI_REC_FMT = TEL_FMT + UI_FMT[1:]
UI_REC_FIELDS = [f"esp_{k}" for k in TEL_FIELDS] + [f"ui_{k}" for k in UI_FIELDS]

assert struct.calcsize(TEL_FMT) == 64
assert struct.calcsize(UI_FMT) == 84
assert struct.calcsize(UI_REC_FMT) == 148
assert len(TEL_FIELDS) == 16
assert len(UI_REC_FIELDS) == 37


def fmt_dec_eu(value: float, decimals: int) -> str:
    """Formatea un decimal con coma europea (sin separador de miles)."""
    return f"{value:.{decimals}f}".replace(".", ",")


def format_dmm(deg_value: float, is_lat: bool, eu_decimal: bool = False) -> str:
    """
    Convierte grados decimales a Grados y Minutos con décimas (DMM),
    garantizando que los minutos estén siempre en [00.0, 59.9]:
    Ejemplo latitud: 36° 43.1' N
    Ejemplo longitud: 004° 21.8' W
    """
    hemi = ("N" if deg_value >= 0 else "S") if is_lat else ("E" if deg_value >= 0 else "W")
    abs_deg = abs(deg_value)

    degrees = int(abs_deg)
    # Truncar/redondear a décimas de minuto evitando arrastre a 60.0
    raw_minutes = (abs_deg - degrees) * 60.0
    minutes = round(min(raw_minutes, 59.9), 1)
    if minutes >= 60.0:
        minutes = 59.9

    deg_width = 2 if is_lat else 3
    min_str = f"{minutes:04.1f}"
    if eu_decimal:
        min_str = min_str.replace(".", ",")

    return f"{degrees:0{deg_width}d}° {min_str}' {hemi}"


def haversine_distance(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371000.0
    d_lat = math.radians(lat2 - lat1)
    d_lon = math.radians(lon2 - lon1)
    a = (
        math.sin(d_lat / 2) ** 2
        + math.cos(math.radians(lat1))
        * math.cos(math.radians(lat2))
        * math.sin(d_lon / 2) ** 2
    )
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return r * c


def process_bearings(bearings: list[float]) -> tuple[float, float, float]:
    if not bearings:
        return 0.0, 0.0, 0.0

    unwrapped = [bearings[0]]
    for b in bearings[1:]:
        diff = b - unwrapped[-1]
        if diff > 180:
            unwrapped.append(b - 360)
        elif diff < -180:
            unwrapped.append(b + 360)
        else:
            unwrapped.append(b)

    max_b = max(unwrapped) % 360.0
    min_b = min(unwrapped) % 360.0

    sin_sum = sum(math.sin(math.radians(b)) for b in bearings)
    cos_sum = sum(math.cos(math.radians(b)) for b in bearings)
    mean_b = math.degrees(math.atan2(sin_sum, cos_sum)) % 360.0

    return max_b, min_b, mean_b


def process_block(block: list[dict], current_total_nm: float, blocks_list: list[dict]) -> float:
    if not block:
        return current_total_nm

    init_lat = block[0]["lat"]
    init_lon = block[0]["lon"]
    final_lat = block[-1]["lat"]
    final_lon = block[-1]["lon"]

    speeds = [item["speed"] for item in block if item["speed"] < 30.0]
    if not speeds:
        speeds = [0.0]

    max_v = max(speeds)
    mean_v = sum(speeds) / len(speeds)

    duration_ms = block[-1]["timestamp"] - block[0]["timestamp"]
    duration_hours = (duration_ms / 3600000.0) if duration_ms > 0 else (len(block) / 3600.0)

    dist_nm = mean_v * duration_hours
    current_total_nm += dist_nm

    bearings = [item["course"] for item in block]
    max_b, min_b, mean_b = process_bearings(bearings)

    full_time = block[0]["time_str"]
    hora_sin_seg = full_time[:5] if full_time and len(full_time) >= 5 else "00:00"
    timestamp = block[0]["timestamp"]

    blocks_list.append({
        "timestamp": timestamp,
        "hora": hora_sin_seg,
        "init_lat": round(init_lat, 7),
        "init_lon": round(init_lon, 7),
        "final_lat": round(final_lat, 7),
        "final_lon": round(final_lon, 7),
        "init_lat_dmm": format_dmm(init_lat, is_lat=True, eu_decimal=False),
        "init_lon_dmm": format_dmm(init_lon, is_lat=False, eu_decimal=False),
        "final_lat_dmm": format_dmm(final_lat, is_lat=True, eu_decimal=False),
        "final_lon_dmm": format_dmm(final_lon, is_lat=False, eu_decimal=False),
        "max_v": round(max_v, 1),
        "mean_v": round(mean_v, 1),
        "dist_nm": round(dist_nm, 4),
        "cum_nm": round(current_total_nm, 4),
        "max_b": round(max_b, 1),
        "min_b": round(min_b, 1),
        "mean_b": round(mean_b, 1),
    })

    return current_total_nm


def parse_local_time_from_unix(unix_time_val: int) -> str | None:
    try:
        ts = int(unix_time_val)
        if ts <= 0:
            return None
        dt = datetime.datetime.fromtimestamp(ts, tz=datetime.timezone.utc) + datetime.timedelta(
            hours=HOURS_OFFSET
        )
        return dt.strftime("%H:%M:%S")
    except (OSError, OverflowError, ValueError, TypeError):
        return None


def parse_utc_datetime_from_unix(unix_time_val: int) -> str:
    try:
        ts = int(unix_time_val)
        if ts <= 0:
            return ""
        dt = datetime.datetime.fromtimestamp(ts, tz=datetime.timezone.utc)
        return dt.strftime("%Y-%m-%d %H:%M:%S")
    except (OSError, OverflowError, ValueError, TypeError):
        return str(unix_time_val)


def scale_ui_field_for_csv_eu(name: str, val: int) -> int | str:
    base_name = name.removeprefix("esp_").removeprefix("ui_")
    if base_name == "unix_time":
        return parse_utc_datetime_from_unix(val)
    if base_name.endswith("_lat") or base_name == "lat":
        return format_dmm(val / 1e7, is_lat=True, eu_decimal=True)
    if base_name.endswith("_lon") or base_name == "lon":
        return format_dmm(val / 1e7, is_lat=False, eu_decimal=True)
    if base_name in (
        "sog",
        "cog",
        "heading",
        "roll",
        "pitch",
        "gyro_x",
        "gyro_y",
        "gyro_z",
        "awa",
        "aws",
        "twa",
        "tws",
        "aliade",
    ):
        return fmt_dec_eu(val / 100.0, 2)
    return val


def export_ui_csv(ui_bin_path: str, ui_csv_path: str) -> int:
    """Lee <base>_ui.bin (UiLogRecord de 148 B) y exporta <base>_ui.csv en formato europeo."""
    rec_size = struct.calcsize(UI_REC_FMT)
    count = 0

    with open(ui_bin_path, "rb") as f_ui, open(ui_csv_path, "w", newline="", encoding="utf-8") as f_csv:
        writer = csv.writer(f_csv, delimiter=CSV_DELIMITER)
        writer.writerow(["Registro_Idx", "Hora_Local", "tx_id"] + UI_REC_FIELDS)

        while True:
            chunk = f_ui.read(rec_size)
            if len(chunk) < rec_size:
                if len(chunk) > 0:
                    print(f"[AVISO] Quedan {len(chunk)} bytes incompletos al final de '{ui_bin_path}'.")
                break

            values = struct.unpack(UI_REC_FMT, chunk)
            row_map = dict(zip(UI_REC_FIELDS, values))

            hora_local = (
                parse_local_time_from_unix(row_map["ui_unix_time"])
                or parse_local_time_from_unix(row_map["esp_unix_time"])
                or "N/A"
            )
            tx_id = row_map["ui_msg_id"] & 0xFFFF

            scaled_row = [scale_ui_field_for_csv_eu(field, row_map[field]) for field in UI_REC_FIELDS]
            writer.writerow([count, hora_local, tx_id] + scaled_row)
            count += 1

    return count


def extract_waypoint_events_for_html(ui_bin_path: str) -> list[dict]:
    """
    Lee <base>_ui.bin (UiLogRecord de 148 B) y devuelve una lista de eventos de
    waypoints (0..5): el valor inicial cuando aparece por primera vez y cada vez
    que cambia (lat o lon) respecto al valor anterior.
    """
    if not os.path.isfile(ui_bin_path):
        return []

    rec_size = struct.calcsize(UI_REC_FMT)
    last_coords_by_idx: dict[int, tuple[int, int]] = {}
    events: list[dict] = []

    with open(ui_bin_path, "rb") as f_ui:
        rec_idx = 0
        while True:
            chunk = f_ui.read(rec_size)
            if len(chunk) < rec_size:
                break

            values = struct.unpack(UI_REC_FMT, chunk)
            row_map = dict(zip(UI_REC_FIELDS, values))
            hora_local = (
                parse_local_time_from_unix(row_map["ui_unix_time"])
                or parse_local_time_from_unix(row_map["esp_unix_time"])
                or "N/A"
            )

            for wp_i in range(6):
                lat_val = int(row_map[f"ui_wp{wp_i}_lat"])
                lon_val = int(row_map[f"ui_wp{wp_i}_lon"])

                if lat_val == 0 and lon_val == 0 and wp_i not in last_coords_by_idx:
                    continue

                lat_deg = round(lat_val / 1e7, 7)
                lon_deg = round(lon_val / 1e7, 7)

                if not (-90.0 <= lat_deg <= 90.0 and -180.0 <= lon_deg <= 180.0):
                    continue

                prev_coords = last_coords_by_idx.get(wp_i)
                current_coords = (lat_val, lon_val)

                if prev_coords is None:
                    event_type = "inicial"
                elif current_coords != prev_coords:
                    event_type = "cambio"
                else:
                    continue

                last_coords_by_idx[wp_i] = current_coords

                if lat_val == 0 and lon_val == 0:
                    continue

                events.append({
                    "index": wp_i,
                    "event": event_type,
                    "hora": hora_local,
                    "lat": lat_deg,
                    "lon": lon_deg,
                    "lat_dmm": format_dmm(lat_deg, is_lat=True, eu_decimal=False),
                    "lon_dmm": format_dmm(lon_deg, is_lat=False, eu_decimal=False),
                    "registro": rec_idx,
                })

            rec_idx += 1

    return events


def analyze_and_export_telemetry(base_filename: str) -> None:
    clean_base = os.path.basename(base_filename)
    for suffix in ("_tel.bin", "_ui.bin", ".bin"):
        if clean_base.lower().endswith(suffix):
            clean_base = clean_base[: -len(suffix)]
            break

    dir_telemetria = "telemetria"
    dir_resultados = "resultados"
    dir_ghp = "ghp"
    dir_templates = "templates"

    for folder in (dir_telemetria, dir_resultados, dir_ghp, dir_templates):
        os.makedirs(folder, exist_ok=True)

    tel_filename = os.path.join(dir_telemetria, f"{clean_base}_tel.bin")
    ui_filename = os.path.join(dir_telemetria, f"{clean_base}_ui.bin")

    imu_csv_name = os.path.join(dir_resultados, f"{clean_base}_imu.csv")
    gps_raw_csv_name = os.path.join(dir_resultados, f"{clean_base}_gps_raw.csv")
    ui_csv_name = os.path.join(dir_resultados, f"{clean_base}_ui.csv")
    gps_kml_name = os.path.join(dir_resultados, f"{clean_base}_gps_clean.kml")
    gps_html_name = os.path.join(dir_ghp, f"{clean_base}_mapa.html")

    print(f"--- ANALIZANDO Y GENERANDO TELEMETRÍA: {clean_base} ---\n")

    has_tel = os.path.isfile(tel_filename)
    has_ui = os.path.isfile(ui_filename)

    if not has_tel and not has_ui:
        print(f"[ERROR] No se encontró ni '{tel_filename}' ni '{ui_filename}'.")
        return

    packet_count = 0
    imu_count = 0
    gps_count = 0
    gps_clean_count = 0
    ui_count = 0

    max_speed = -1.0
    min_speed = float("inf")
    max_speed_time = "N/A"
    min_speed_time = "N/A"

    min_lat = float("inf")
    max_lat = float("-inf")
    min_lon = float("inf")
    max_lon = float("-inf")

    total_distance_meters = 0.0
    last_timestamp = None
    first_timestamp = None
    last_timestamp_session = None

    first_valid_local = None
    last_valid_local = None

    blocks_for_html: list[dict] = []

    if has_ui:
        ui_count = export_ui_csv(ui_filename, ui_csv_name)
    else:
        print(f"[AVISO] No se encontró '{ui_filename}'; se omite '{ui_csv_name}'.")

    if has_tel:
        tel_rec_size = struct.calcsize(TEL_FMT)
        with open(tel_filename, "rb") as f_tel, \
             open(imu_csv_name, "w", newline="", encoding="utf-8") as f_imu, \
             open(gps_raw_csv_name, "w", newline="", encoding="utf-8") as f_raw:

            writer_imu = csv.writer(f_imu, delimiter=CSV_DELIMITER)
            writer_imu.writerow([
                "Timestamp_ms",
                "Hora_Local",
                "Heading",
                "Roll",
                "Pitch",
                "Gyro_X",
                "Gyro_Y",
                "Gyro_Z",
                "AWA",
                "AWS",
            ])

            writer_raw = csv.writer(f_raw, delimiter=CSV_DELIMITER)
            writer_raw.writerow([
                "Timestamp_ms",
                "Hora_Local",
                "Latitud",
                "Longitud",
                "Velocidad_nudos",
                "Rumbo",
                "Valido",
                "GPS_Flags",
            ])

            gps_block: list[dict] = []
            cumulative_nm = 0.0

            while True:
                chunk = f_tel.read(tel_rec_size)
                if len(chunk) < tel_rec_size:
                    if len(chunk) > 0:
                        print(f"[AVISO] Quedan {len(chunk)} bytes incompletos al final de '{tel_filename}'.")
                    break

                (
                    msg_id,
                    millis,
                    unix_time,
                    lat,
                    lon,
                    sog,
                    cog,
                    gps_flags,
                    heading,
                    roll,
                    pitch,
                    gyro_x,
                    gyro_y,
                    gyro_z,
                    awa,
                    aws,
                ) = struct.unpack(TEL_FMT, chunk)

                packet_count += 1

                if first_timestamp is None:
                    first_timestamp = millis
                last_timestamp_session = millis

                time_str = parse_local_time_from_unix(unix_time)
                display_time = time_str if time_str else "N/A"

                writer_imu.writerow([
                    millis,
                    display_time,
                    fmt_dec_eu(heading / 100.0, 2),
                    fmt_dec_eu(roll / 100.0, 2),
                    fmt_dec_eu(pitch / 100.0, 2),
                    fmt_dec_eu(gyro_x / 100.0, 2),
                    fmt_dec_eu(gyro_y / 100.0, 2),
                    fmt_dec_eu(gyro_z / 100.0, 2),
                    fmt_dec_eu(awa / 100.0, 2),
                    fmt_dec_eu(aws / 100.0, 2),
                ])
                imu_count += 1

                lat_deg = lat / 1e7
                lon_deg = lon / 1e7
                speed_knots = sog / 100.0
                course_deg = cog / 100.0
                valid = gps_flags & 0x01

                writer_raw.writerow([
                    millis,
                    display_time,
                    format_dmm(lat_deg, is_lat=True, eu_decimal=True),
                    format_dmm(lon_deg, is_lat=False, eu_decimal=True),
                    fmt_dec_eu(speed_knots, 2),
                    fmt_dec_eu(course_deg, 2),
                    valid,
                    f"0x{gps_flags:08X}",
                ])
                gps_count += 1

                if valid == 1:
                    if time_str:
                        if first_valid_local is None:
                            first_valid_local = time_str
                        last_valid_local = time_str

                    if speed_knots < 30.0:
                        if speed_knots > max_speed:
                            max_speed, max_speed_time = speed_knots, display_time
                        if speed_knots < min_speed:
                            min_speed, min_speed_time = speed_knots, display_time

                    if lat_deg < min_lat:
                        min_lat = lat_deg
                    if lat_deg > max_lat:
                        max_lat = lat_deg
                    if lon_deg < min_lon:
                        min_lon = lon_deg
                    if lon_deg > max_lon:
                        max_lon = lon_deg

                    if last_timestamp is not None:
                        delta_time_sec = (millis - last_timestamp) / 1000.0
                        if 0 < delta_time_sec < 10 and speed_knots < 30.0:
                            total_distance_meters += (speed_knots * 0.514444) * delta_time_sec
                    last_timestamp = millis

                    gps_block.append({
                        "timestamp": millis,
                        "time_str": display_time,
                        "lat": lat_deg,
                        "lon": lon_deg,
                        "speed": speed_knots,
                        "course": course_deg,
                    })

                    if len(gps_block) == 60:
                        cumulative_nm = process_block(gps_block, cumulative_nm, blocks_for_html)
                        gps_clean_count += 1
                        gps_block = []

            if len(gps_block) > 0:
                cumulative_nm = process_block(gps_block, cumulative_nm, blocks_for_html)
                gps_clean_count += 1
    else:
        print(f"[AVISO] No se encontró '{tel_filename}'; se omite el procesamiento de telemetría.")

    if min_speed == float("inf"):
        min_speed = 0.0
    if max_speed < 0.0:
        max_speed = 0.0

    waypoints_events = extract_waypoint_events_for_html(ui_filename) if has_ui else []

    script_templates = os.path.join(os.path.dirname(os.path.abspath(__file__)), dir_templates)
    template_search_path = script_templates if os.path.isdir(script_templates) else dir_templates
    env = Environment(loader=FileSystemLoader(template_search_path))

    kml_template = env.get_template("kml_template.xml")
    rendered_kml = kml_template.render(
        base_filename=clean_base,
        blocks_data=blocks_for_html,
    )
    with open(gps_kml_name, "w", encoding="utf-8") as f_kml:
        f_kml.write(rendered_kml)

    html_template = env.get_template("map_template.html")
    rendered_html = html_template.render(
        base_filename=clean_base,
        blocks_json=json.dumps(blocks_for_html),
        waypoints_json=json.dumps(waypoints_events),
    )
    with open(gps_html_name, "w", encoding="utf-8") as f_html:
        f_html.write(rendered_html)

    elapsed_str = "00:00:00"
    if first_timestamp is not None and last_timestamp_session is not None:
        total_sec = max(0.0, (last_timestamp_session - first_timestamp) / 1000.0)
        elapsed_str = (
            f"{int(total_sec // 3600):02d}:"
            f"{int((total_sec % 3600) // 60):02d}:"
            f"{int(total_sec % 60):02d}"
        )

    report_template = env.get_template("report_template.txt")
    resumen = report_template.render(
        packet_count=packet_count,
        first_valid_local=first_valid_local or "N/A",
        last_valid_local=last_valid_local or "N/A",
        elapsed_str=elapsed_str,
        total_distance_km=total_distance_meters / 1000.0,
        total_distance_meters=total_distance_meters,
        max_speed=max_speed,
        max_speed_time=max_speed_time,
        min_speed=min_speed,
        min_speed_time=min_speed_time,
        imu_csv_name=imu_csv_name,
        imu_count=imu_count,
        gps_raw_csv_name=gps_raw_csv_name,
        gps_count=gps_count,
        ui_csv_name=ui_csv_name,
        ui_count=ui_count,
        gps_kml_name=gps_kml_name,
        gps_clean_count=gps_clean_count,
        gps_html_name=gps_html_name,
    )
    print(resumen)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="Analizador y exportador de telemetría marina (MsgTelemetry y MsgUI)."
    )
    parser.add_argument("fichero", help="Nombre base del fichero (ej: 20261206)")
    args = parser.parse_args()
    analyze_and_export_telemetry(args.fichero)