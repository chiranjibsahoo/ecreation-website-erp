"""Generate crisp Emerald-WhatsApp + Gold Shield PNG icons for SecureComm PWA & Android APK."""
import os
import struct
import zlib


def write_png(path: str, width: int, height: int, rgba_bytes: bytes):
    os.makedirs(os.path.dirname(path), exist_ok=True)

    def chunk(chunk_type: bytes, data: bytes) -> bytes:
        c = chunk_type + data
        return struct.pack(">I", len(data)) + c + struct.pack(">I", zlib.crc32(c) & 0xFFFFFFFF)

    raw = bytearray()
    stride = width * 4
    for y in range(height):
        raw.append(0)
        raw.extend(rgba_bytes[y * stride : (y + 1) * stride])

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    png = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(bytes(raw), 9))
        + chunk(b"IEND", b"")
    )
    with open(path, "wb") as f:
        f.write(png)


def render_messenger_icon(size: int) -> bytes:
    buf = bytearray(size * size * 4)
    r_outer = size * 0.24
    pad = size * 0.05

    for y in range(size):
        for x in range(size):
            dx = max(pad + r_outer - x, 0.0, x - (size - 1 - pad - r_outer))
            dy = max(pad + r_outer - y, 0.0, y - (size - 1 - pad - r_outer))
            dist = (dx * dx + dy * dy) ** 0.5
            idx = (y * size + x) * 4

            if dist > r_outer:
                buf[idx : idx + 4] = b"\x00\x00\x00\x00"
                continue

            nx = x / size
            ny = y / size

            # Deep WhatsApp Emerald gradient background
            t = (nx + ny) / 2.0
            bg_r = int(7 + (18 - 7) * t)
            bg_g = int(94 + (140 - 94) * t)
            bg_b = int(84 + (126 - 84) * t)

            # White chat bubble circle + tail
            cx, cy = 0.50, 0.48
            bdist = ((nx - cx) ** 2 + (ny - cy) ** 2) ** 0.5
            in_bubble = bdist <= 0.29
            in_tail = (0.24 <= nx <= 0.38) and (0.64 <= ny <= 0.78) and ((nx - 0.24) + (0.78 - ny) >= 0.08)

            # Lock / Security dot inside bubble
            in_lock_body = (0.42 <= nx <= 0.58) and (0.47 <= ny <= 0.59)
            shackle_dist = ((nx - 0.50) ** 2 + (ny - 0.46) ** 2) ** 0.5
            in_shackle = (0.045 <= shackle_dist <= 0.085) and (ny <= 0.48)

            if in_lock_body or in_shackle:
                # 24K Gold lock inside the white chat bubble
                buf[idx : idx + 4] = bytes([217, 119, 6, 255])
            elif in_bubble or in_tail:
                buf[idx : idx + 4] = bytes([255, 255, 255, 255])
            else:
                buf[idx : idx + 4] = bytes([bg_r, bg_g, bg_b, 255])

    return bytes(buf)


targets = [
    ("public/icons/messenger-192.png", 192),
    ("public/icons/messenger-512.png", 512),
    ("android-messenger-app/res/mipmap-mdpi/ic_launcher.png", 48),
    ("android-messenger-app/res/mipmap-hdpi/ic_launcher.png", 72),
    ("android-messenger-app/res/mipmap-xhdpi/ic_launcher.png", 96),
    ("android-messenger-app/res/mipmap-xxhdpi/ic_launcher.png", 144),
    ("android-messenger-app/res/mipmap-xxxhdpi/ic_launcher.png", 192),
]

for p, sz in targets:
    write_png(p, sz, sz, render_messenger_icon(sz))
    print(f"Generated {p} ({sz}x{sz})")
