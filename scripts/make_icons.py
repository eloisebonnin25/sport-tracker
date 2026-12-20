"""Génère les icônes PWA (PNG) sans dépendance externe.

Usage : python scripts/make_icons.py
"""
import math
import struct
import zlib
from pathlib import Path

BG = (17, 17, 17)
YELLOW = (255, 217, 59)
CHECK = (17, 17, 17)
CHECK_PTS = [(0.37, 0.52), (0.47, 0.62), (0.65, 0.40)]


def dist_seg(px, py, a, b):
    ax, ay = a
    bx, by = b
    dx, dy = bx - ax, by - ay
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def sample(u, v):
    if min(dist_seg(u, v, CHECK_PTS[i], CHECK_PTS[i + 1]) for i in range(2)) < 0.035:
        return CHECK
    if math.hypot(u - 0.5, v - 0.5) < 0.30:
        return YELLOW
    return BG


def render(size, ss=3):
    rows = []
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            r = g = b = 0
            for sy in range(ss):
                for sx in range(ss):
                    c = sample((x + (sx + 0.5) / ss) / size, (y + (sy + 0.5) / ss) / size)
                    r += c[0]
                    g += c[1]
                    b += c[2]
            n = ss * ss
            row += bytes((r // n, g // n, b // n))
        rows.append(bytes(row))
    return b"".join(rows)


def write_png(path, size):
    raw = render(size)

    def chunk(tag, data):
        body = tag + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body) & 0xFFFFFFFF)

    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(raw, 9))
    png += chunk(b"IEND", b"")
    path.write_bytes(png)
    print("écrit", path)


if __name__ == "__main__":
    out = Path(__file__).resolve().parent.parent / "public"
    out.mkdir(exist_ok=True)
    write_png(out / "pwa-192.png", 192)
    write_png(out / "pwa-512.png", 512)
    write_png(out / "apple-touch-icon.png", 180)
