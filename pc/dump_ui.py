import datetime
import struct
import sys

# Ajusta el formato (< little-endian) y los nombres de campo a tu struct MsgUserInput exacto:
# Ejemplo: uint32 msg_id, uint32 unix_time, y 6 waypoints (lat, lon) como int32
RECORD_FORMAT = "<II12i"
FIELDS = [
    "msg_id",
    "unix_time",
    "wp0_lat",
    "wp0_lon",
    "wp1_lat",
    "wp1_lon",
    "wp2_lat",
    "wp2_lon",
    "wp3_lat",
    "wp3_lon",
    "wp4_lat",
    "wp4_lon",
    "wp5_lat",
    "wp5_lon",
]

RECORD_SIZE = struct.calcsize(RECORD_FORMAT)
assert len(FIELDS) == struct.struct(RECORD_FORMAT).size or len(FIELDS) == len(
    struct.unpack(RECORD_FORMAT, b"\x00" * RECORD_SIZE)
)


def format_utc(unix_time: int) -> str:
    if unix_time == 0:
        return "0 (sin fecha)"
    dt = datetime.datetime.fromtimestamp(unix_time, tz=datetime.timezone.utc)
    return f"{unix_time} ({dt.strftime('%Y-%m-%d %H:%M:%S UTC')})"


def dump_file(path: str) -> int:
    with open(path, "rb") as f:
        data = f.read()

    if len(data) == 0:
        print(f"Fichero vacio ({path}), 0 registros.")
        return 0

    if len(data) % RECORD_SIZE != 0:
        print(
            f"Aviso: tamano de '{path}' ({len(data)} bytes) no es multiplo exacto "
            f"de RECORD_SIZE ({RECORD_SIZE} bytes).",
            file=sys.stderr,
        )

    total_records = len(data) // RECORD_SIZE
    for idx in range(total_records):
        chunk = data[idx * RECORD_SIZE : (idx + 1) * RECORD_SIZE]
        values = struct.unpack(RECORD_FORMAT, chunk)
        row = dict(zip(FIELDS, values))

        msg_id = row["msg_id"]
        msg_type = msg_id & 0xFFFF
        tx_id = (msg_id >> 16) & 0xFFFF

        print(f"registro: {idx}")
        for name, val in row.items():
            if name == "msg_id":
                print(f"msg_id: {val} (0x{val:08X})")
                print(f"msg_type: {msg_type}")
                print(f"tx_id: {tx_id}")
            elif name == "unix_time":
                print(f"unix_time: {format_utc(val)}")
            else:
                print(f"{name}: {val}")
        print("-----")

    return 0


def main() -> int:
    if len(sys.argv) != 2:
        print(f"Uso: python {sys.argv[0]} <ruta_fichero_ui.bin>", file=sys.stderr)
        return 1
    return dump_file(sys.argv[1])


if __name__ == "__main__":
    raise SystemExit(main())