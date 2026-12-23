"""Generate neutral runtime artwork. Uses Python's standard library only."""
from pathlib import Path
import argparse
import json
import struct
import zlib

SLATE = (30, 41, 59, 255)
PAPER = (248, 250, 252, 255)
TRANSPARENT = (0, 0, 0, 0)
ROWS = ((24, 27, 76, 37), (24, 45, 76, 55), (24, 63, 59, 73))


def bars(fill):
    return "".join(
        f'<rect x="{left}" y="{top}" width="{right-left}" height="{bottom-top}" rx="2" fill="{fill}"/>'
        for left, top, right, bottom in ROWS
    )


def svg(path, width, height):
    name = Path(path).name
    if "tagline" in name:
        body = ('<text x="0" y="17" font-family="sans-serif" font-size="15" fill="#111">Keep your days.</text>'
                '<text x="0" y="37" font-family="sans-serif" font-size="15" fill="#111">See your story.</text>')
        view = "0 0 106 45"
    elif "wordmark" in name:
        body = ('<text x="3" y="77" font-family="sans-serif" font-size="83" font-weight="700" '
                'textLength="540" lengthAdjust="spacingAndGlyphs" fill="#111">All My Days</text>')
        view = "0 0 556 97"
    elif "lockup" in name:
        body = (f'<rect width="100" height="100" rx="15" fill="#1e293b"/>{bars("#f8fafc")}'
                '<text x="119" y="67" font-family="sans-serif" font-size="47" font-weight="700" '
                'textLength="279" lengthAdjust="spacingAndGlyphs" fill="#1e293b">All My Days</text>')
        view = "0 0 407 100"
    else:
        body = f'<rect width="100" height="100" rx="15" fill="#1e293b"/>{bars("#f8fafc")}'
        view = "0 0 100 100"
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="{view}">'
            f'{body}</svg>\n').encode()


def chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))


def png(path, width, height, opaque):
    name = Path(path).name.lower()
    ground = "splashground" in name or "splashorb" in name
    splash = "splash" in name
    card = "og-v" in name
    dark = "dark" in name or card
    base = (SLATE if dark else PAPER) if opaque else TRANSPARENT
    tile = PAPER if dark else SLATE
    ink = SLATE if dark else PAPER
    edge = min(width, height)
    size = max(1, round(edge * (0.31 if splash else 0.47 if card else 0.72)))
    left, top = (width - size) // 2, (height - size) // 2
    planes = 3 if opaque else 4
    rows = []
    for y in range(height):
        if not ground and top <= y < top + size:
            colors = [base] * width
            colors[left:left + size] = [tile] * size
            for x1, y1, x2, y2 in ROWS:
                if top + round(y1 * size / 100) <= y < top + round(y2 * size / 100):
                    start, end = left + round(x1 * size / 100), left + round(x2 * size / 100)
                    colors[start:end] = [ink] * (end - start)
            rows.append(b"\0" + b"".join(bytes(color[:planes]) for color in colors))
        else:
            rows.append(b"\0" + bytes(base[:planes]) * width)
    header = struct.pack(">IIBBBBB", width, height, 8, 2 if opaque else 6, 0, 0, 0)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) +
            chunk(b"IDAT", zlib.compress(b"".join(rows), 9)) + chunk(b"IEND", b""))


def ico(path, sizes):
    records, pics = [], []
    offset = 6 + 16 * len(sizes)
    for width, height in sizes:
        pic = png(path, width, height, False)
        records.append(struct.pack("<BBBBHHII", width % 256, height % 256, 0, 0, 1, 32, len(pic), offset))
        pics.append(pic)
        offset += len(pic)
    return struct.pack("<HHH", 0, 1, len(sizes)) + b"".join(records + pics)


def android(path, size, dimension, viewport):
    ns = 'xmlns:android="http://schemas.android.com/apk/res/android"'
    if size == "background":
        body = f'<shape {ns}><solid android:color="#e2e8f0"/></shape>'
    else:
        monochrome = "monochrome" in path or "ic_stat_notify" in path
        pad = viewport * (0.15 if "ic_stat_notify" in path else 0.23)
        scale = (viewport - 2 * pad) / 100
        shapes = []
        boxes = ROWS if monochrome else ((0, 0, 100, 100), *ROWS)
        for index, (l, t, r, b) in enumerate(boxes):
            a, c, d, e = [round(pad + value * scale, 3) for value in (l, t, r, b)]
            fill = "#ffffff" if monochrome or index else "#1e293b"
            shapes.append(f'<path android:fillColor="{fill}" android:pathData="M{a},{c}H{d}V{e}H{a}Z"/>')
        body = (f'<vector {ns} android:width="{dimension}dp" android:height="{dimension}dp" '
                f'android:viewportWidth="{viewport}" android:viewportHeight="{viewport}">'
                f'{"".join(shapes)}</vector>')
    return f'<?xml version="1.0" encoding="utf-8"?>\n{body}\n'.encode()


MAKERS = {"svg": svg, "png": png, "ico": ico, "android": android}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    options = parser.parse_args()
    root = Path(__file__).resolve().parent.parent
    assets = json.loads((root / "scripts/public-art.json").read_text())
    for name, (kind, *arguments) in assets.items():
        target = root / name
        generated = MAKERS[kind](name, *arguments)
        if options.check:
            if target.read_bytes() != generated:
                raise SystemExit(f"Placeholder needs regeneration: {name}")
        else:
            target.write_bytes(generated)


if __name__ == "__main__":
    main()
