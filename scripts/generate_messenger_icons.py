import math
import os
import struct
import zlib


def write_png(path: str, width: int, height: int, rgba_bytes: bytearray):
    def chunk(tag: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    raw = bytearray()
    stride = width * 4
    for y in range(height):
        raw.append(0)
        raw.extend(rgba_bytes[y * stride : (y + 1) * stride])

    png = bytearray(b"\x89PNG\r\n\x1a\n")
    png.extend(chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)))
    png.extend(chunk(b"IDAT", zlib.compress(bytes(raw), 9)))
    png.extend(chunk(b"IEND", b""))
    with open(path, "wb") as f:
        f.write(png)


def point_in_triangle(px, py, ax, ay, bx, by, cx, cy) -> bool:
    d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by)
    d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy)
    d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay)
    has_neg = (d1 < 0) or (d2 < 0) or (d3 < 0)
    has_pos = (d1 > 0) or (d2 > 0) or (d3 > 0)
    return not (has_neg and has_pos)


def in_rounded_rect(x, y, x0, y0, x1, y1, r) -> bool:
    if x < x0 or x > x1 or y < y0 or y > y1:
        return False
    if x0 + r <= x <= x1 - r or y0 + r <= y <= y1 - r:
        return True
    corners = [(x0 + r, y0 + r), (x1 - r, y0 + r), (x0 + r, y1 - r), (x1 - r, y1 - r)]
    return any((x - cx) ** 2 + (y - cy) ** 2 <= r * r for cx, cy in corners)


def blend(bg, fg):
    fa = fg[3] / 255.0
    ba = bg[3] / 255.0
    oa = fa + ba * (1.0 - fa)
    if oa <= 0:
        return (0, 0, 0, 0)
    r = int((fg[0] * fa + bg[0] * ba * (1.0 - fa)) / oa)
    g = int((fg[1] * fa + bg[1] * ba * (1.0 - fa)) / oa)
    b = int((fg[2] * fa + bg[2] * ba * (1.0 - fa)) / oa)
    return (r, g, b, int(oa * 255))


def render_whatsapp_icon(size: int) -> bytearray:
    buf = bytearray(size * size * 4)
    # 2x2 supersampling for crisp smooth edges
    sub = 2
    inv_sub2 = 1.0 / (sub * sub)

    for py in range(size):
        for px in range(size):
            ar = ag = ab = aa = 0.0
            for sy in range(sub):
                for sx in range(sub):
                    # Normalized coordinates [0, 1]
                    u = (px + (sx + 0.5) / sub) / size
                    v = (py + (sy + 0.5) / sub) / size

                    # 1. Vibrant WhatsApp-inspired Emerald-Teal gradient background
                    if v < 0.5:
                        k = v * 2.0
                        r = int(37 + (0 - 37) * k)
                        g = int(211 + (168 - 211) * k)
                        b = int(102 + (132 - 102) * k)
                    else:
                        k = (v - 0.5) * 2.0
                        r = int(0 + (7 - 0) * k)
                        g = int(168 + (94 - 168) * k)
                        b = int(132 + (84 - 132) * k)
                    col = (r, g, b, 255)

                    # Subtle glossy top highlight
                    if ((u - 0.5) / 0.75) ** 2 + ((v + 0.05) / 0.48) ** 2 <= 1.0:
                        col = blend(col, (255, 255, 255, 28))

                    # 2. Speech bubble geometry
                    cx, cy, rad = 0.50, 0.48, 0.315
                    du = u - cx
                    dv = v - cy
                    dist = math.hypot(du, dv)

                    # Soft drop shadow under bubble
                    sh_dist = math.hypot(u - cx, v - (cy + 0.025))
                    in_sh_tail = point_in_triangle(
                        u, v,
                        cx - rad * 0.72, cy + rad * 0.55 + 0.025,
                        cx - rad * 1.02, cy + rad * 1.04 + 0.025,
                        cx - rad * 0.22, cy + rad * 0.86 + 0.025,
                    )
                    if sh_dist <= rad + 0.015 or in_sh_tail:
                        col = blend(col, (4, 52, 46, 75))

                    # White WhatsApp-style speech bubble + tail
                    in_tail = point_in_triangle(
                        u, v,
                        cx - rad * 0.72, cy + rad * 0.50,
                        cx - rad * 1.02, cy + rad * 1.04,
                        cx - rad * 0.20, cy + rad * 0.85,
                    )
                    if dist <= rad or in_tail:
                        col = (255, 255, 255, 255)
                        # Inner emerald halo ring
                        if rad * 0.80 <= dist <= rad * 0.84:
                            col = blend(col, (0, 168, 132, 45))

                    # 3. Unique Deep-Emerald Padlock inside the bubble
                    lx0, ly0, lx1, ly1 = 0.385, 0.445, 0.615, 0.615
                    # Shackle arc
                    sh_cx, sh_cy = 0.50, 0.445
                    sh_d = math.hypot(u - sh_cx, v - sh_cy)
                    in_shackle = (
                        (0.055 <= sh_d <= 0.092 and v <= sh_cy)
                        or (abs(u - (sh_cx - 0.073)) <= 0.018 and sh_cy - 0.01 <= v <= ly0 + 0.01)
                        or (abs(u - (sh_cx + 0.073)) <= 0.018 and sh_cy - 0.01 <= v <= ly0 + 0.01)
                    )
                    if in_shackle:
                        col = (7, 94, 84, 255)

                    if in_rounded_rect(u, v, lx0, ly0, lx1, ly1, 0.036):
                        col = (7, 94, 84, 255)
                        # Glowing WhatsApp-green keyhole dot & stem
                        kd = math.hypot(u - 0.50, v - 0.515)
                        in_stem = (0.486 <= u <= 0.514) and (0.520 <= v <= 0.578)
                        if kd <= 0.028 or in_stem:
                            col = (37, 211, 102, 255)

                    # 4. Golden encrypted status dot at top-right of bubble
                    bd = math.hypot(u - 0.735, v - 0.255)
                    if bd <= 0.078:
                        col = (255, 255, 255, 255)
                    if bd <= 0.058:
                        col = (245, 158, 11, 255)

                    ar += col[0]
                    ag += col[1]
                    ab += col[2]
                    aa += col[3]

            idx = (py * size + px) * 4
            buf[idx] = int(ar * inv_sub2)
            buf[idx + 1] = int(ag * inv_sub2)
            buf[idx + 2] = int(ab * inv_sub2)
            buf[idx + 3] = int(aa * inv_sub2)
    return buf


def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    icons_dir = os.path.join(root, "public", "icons")
    os.makedirs(icons_dir, exist_ok=True)

    # PWA & iPhone Apple Touch Icons
    for name, px in [
        ("messenger-apple-touch.png", 180),
        ("messenger-192.png", 192),
        ("messenger-512.png", 512),
    ]:
        write_png(os.path.join(icons_dir, name), px, px, render_whatsapp_icon(px))

    # Android Launcher Mipmaps
    res_dir = os.path.join(root, "android-messenger-app", "res")
    for folder, px in [
        ("mipmap-mdpi", 48),
        ("mipmap-hdpi", 72),
        ("mipmap-xhdpi", 96),
        ("mipmap-xxhdpi", 144),
        ("mipmap-xxxhdpi", 192),
    ]:
        out_dir = os.path.join(res_dir, folder)
        os.makedirs(out_dir, exist_ok=True)
        write_png(os.path.join(out_dir, "ic_launcher.png"), px, px, render_whatsapp_icon(px))

    print("SUCCESS! Generated crisp WhatsApp-style SecureComm icons for iPhone PWA, Android PWA & APK!")


if __name__ == "__main__":
    main()
