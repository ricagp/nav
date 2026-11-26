# .venv\Scripts\activate.bat
# cd pc
# python  telemetria.py 20261125

import datetime
import os
import struct
import sys

# MsgTelemetry: 16 campos de 32 bits -> 64 bytes
TEL_FMT = "<IIiiiiiiiiiiiiii"
TEL_FIELDS = [
    "msg_id",
    "unix_time",
    "secs_start",
    "lat",
    "lon",
    "sog",
    "cog",
    "gps_flags",
    "heading",
    "roll",
    "pitch",
    "gyro_x",
    "gyro_y",
    "gyro_z",
    "awa",
    "aws",
]

# MsgUiInput: 16 campos de 32 bits -> 64 bytes
UI_SAMPLE_FMT = "<IIiIiiiiiiIIiiii"
UI_SAMPLE_FIELDS = [
    "msg_id",
    "unix_time",
    "secs_start",
    "tack_flags",
    "awa",
    "aws",
    "target_id",
    "aliade",
    "phone_lat",
    "phone_lon",
    "phone_acc_age",
    "client_ip",
    "extra_1",
    "extra_2",
    "extra_3",
    "extra_4",
]

# SdTelemetryUiInput: MsgTelemetry (64 B) + MsgUiInput (64 B) -> 128 bytes
UI_REC_FMT = TEL_FMT + UI_SAMPLE_FMT[1:]
UI_REC_FIELDS = [f"esp_{k}" for k in TEL_FIELDS] + [f"ui_{k}" for k in UI_SAMPLE_FIELDS]

assert struct.calcsize(TEL_FMT) == 64
assert struct.calcsize(UI_REC_FMT) == 128
assert len(TEL_FIELDS) == 16
assert len(UI_REC_FIELDS) == 32


def format_utc(unix_time: int) -> str:
    if unix_time == 0:
        return "0 (sin fecha)"
    dt = datetime.datetime.fromtimestamp(unix_time, tz=datetime.timezone.utc)
    return f"{unix_time} ({dt.strftime('%Y-%m-%d %H:%M:%S UTC')})"


def format_ipv4(ip_u32: int) -> str:
    b0 = ip_u32 & 0xFF
    b1 = (ip_u32 >> 8) & 0xFF
    b2 = (ip_u32 >> 16) & 0xFF
    b3 = (ip_u32 >> 24) & 0xFF
    return f"{ip_u32} (0x{ip_u32:08X} | {b0}.{b1}.{b2}.{b3})"


def format_field(name: str, val: int) -> str:
    base_name = name.removeprefix("esp_").removeprefix("ui_")
    if base_name == "msg_id":
        msg_type = val & 0xFFFF
        tx_id = (val >> 16) & 0xFFFF
        return f"{val} (0x{val:08X} | type={msg_type}, tx_id={tx_id})"
    if base_name == "unix_time":
        return format_utc(val)
    if base_name in ("lat", "lon", "phone_lat", "phone_lon"):
        return f"{val} ({val / 1e7:.7f} deg)"
    if base_name in ("sog", "cog", "heading", "roll", "pitch", "gyro_x", "gyro_y", "gyro_z", "awa", "aws", "aliade"):
        return f"{val} ({val / 100.0:.2f})"
    if base_name in ("gps_flags", "tack_flags", "phone_acc_age"):
        return f"{val} (0x{val:08X})"
    if base_name == "client_ip":
        return format_ipv4(val)
    return str(val)


def print_record(idx: int, label: str, chunk: bytes, fmt: str, fields: list[str]) -> None:
    values = struct.unpack(fmt, chunk)
    print(f"--- {label} [registro {idx}] ---")
    for name, val in zip(fields, values):
        print(f"  {name}: {format_field(name, val)}")


def process_binary(path: str, mode: str) -> bool:
    if not os.path.isfile(path):
        print(f"[AVISO] No existe '{path}', se omite.")
        return False

    with open(path, "rb") as f:
        data = f.read()

    if mode == "tel":
        fmt, fields, rec_size = TEL_FMT, TEL_FIELDS, 64
    else:
        fmt, fields, rec_size = UI_REC_FMT, UI_REC_FIELDS, 128

    total_records = len(data) // rec_size
    remainder = len(data) % rec_size

    print(f"\n=== Fichero: {path} ({mode.upper()}, {rec_size} B/reg) ===")
    print(f"Tamano: {len(data)} bytes | Total registros: {total_records}")
    if remainder != 0:
        print(f"[AVISO] Quedan {remainder} bytes sueltos al final (incompletos).", file=sys.stderr)

    if total_records == 0:
        print("Sin registros completos.")
        return True

    print_record(0, "PRIMERO", data[0:rec_size], fmt, fields)

    if total_records > 1:
        last_offset = (total_records - 1) * rec_size
        print_record(total_records - 1, "ULTIMO", data[last_offset : last_offset + rec_size], fmt, fields)

    return True


def parse_date_arg(raw_date: str) -> str | None:
    if len(raw_date) != 8 or not raw_date.isdigit():
        return None
    try:
        datetime.datetime.strptime(raw_date, "%Y%m%d")
    except ValueError:
        return None
    return raw_date


def resolve_telemetry_dir(base_dir: str | None) -> str:
    if base_dir is not None:
        return os.path.join(base_dir, "telemetria")

    cwd_dir = os.path.join(os.getcwd(), "telemetria")
    if os.path.isdir(cwd_dir):
        return cwd_dir

    script_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "telemetria")
    if os.path.isdir(script_dir):
        return script_dir

    return cwd_dir


def main() -> int:
    if len(sys.argv) < 2 or len(sys.argv) > 3:
        print(f"Uso: python {sys.argv[0]} <YYYYMMDD> [ruta_base_sd]", file=sys.stderr)
        return 1

    date_str = parse_date_arg(sys.argv[1])
    if date_str is None:
        print("[ERROR] Fecha invalida. Usa formato YYYYMMDD (ejemplo: 20261126).", file=sys.stderr)
        return 1

    base_dir = sys.argv[2] if len(sys.argv) == 3 else None
    telemetry_dir = resolve_telemetry_dir(base_dir)

    tel_path = os.path.join(telemetry_dir, f"{date_str}_tel.bin")
    ui_path = os.path.join(telemetry_dir, f"{date_str}_ui.bin")

    print(f"--- ANALIZANDO Y GENERANDO TELEMETRÍA: {telemetry_dir} ({date_str}) ---")

    found_tel = process_binary(tel_path, "tel")
    found_ui = process_binary(ui_path, "ui")

    if not found_tel and not found_ui:
        print(
            f"\n[ERROR] No se encontro ni '{tel_path}' ni '{ui_path}'.",
            file=sys.stderr,
        )
        return 1

    return 0


if __name__ == "__main__":
    raise SystemExit(main())