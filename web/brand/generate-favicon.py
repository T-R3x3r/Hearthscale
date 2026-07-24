#!/usr/bin/env python3
"""Generate the standalone-mark favicon set: the Molten Gold bars only, on a
transparent background, scaled to the FULL WIDTH of the square canvas (bars touch
the left/right edges), centred vertically. No tile.

This is distinct from the app-icon set (generate-icons.py) which keeps the navy
rounded tile. See docs/BRAND.md §4.

Outputs favicon-16/32/48.png + favicon.ico into apps/web/public. favicon.svg is
hand-authored (vector) alongside. Pillow only.
"""
from PIL import Image, ImageDraw
import pathlib

OUT = pathlib.Path(__file__).resolve().parents[2] / "apps" / "web" / "public"

# --- mark geometry (the standalone mark, docs/BRAND.md §1) ---
BARS = [(14, 31), (23, 24), (32, 19), (41, 24), (50, 31)]  # (x, top)
BASE = 46
SW = 6
R = SW / 2
# Bounding box of the stroked mark (centres ± cap radius).
X0, X1 = 14 - R, 50 + R   # 11 .. 53  (width 42)
Y0, Y1 = 19 - R, 46 + R   # 16 .. 49  (height 33)
MW, MH = X1 - X0, Y1 - Y0

GOLD_TOP = (255, 208, 116)   # #ffd074
GOLD_BOT = (255, 157, 46)    # #ff9d2e
G_Y0, G_Y1 = 19, 46          # gradient span (mark units)

MASTER = 512  # render once here, downsample to each size


def render(n):
    scale = n / MW                       # full width: mark width -> canvas width
    top_pad = (n - MH * scale) / 2       # centre vertically
    x = lambda u: (u - X0) * scale
    y = lambda v: top_pad + (v - Y0) * scale
    r = R * scale

    mask = Image.new("L", (n, n), 0)
    md = ImageDraw.Draw(mask)
    for cx, top in BARS:
        px, y0, y1 = x(cx), y(top), y(BASE)
        md.rectangle([px - r, y0, px + r, y1], fill=255)
        md.ellipse([px - r, y0 - r, px + r, y0 + r], fill=255)
        md.ellipse([px - r, y1 - r, px + r, y1 + r], fill=255)

    grad = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    gd = ImageDraw.Draw(grad)
    gy0, gy1 = y(G_Y0), y(G_Y1)
    for row in range(n):
        t = 0.0 if row <= gy0 else 1.0 if row >= gy1 else (row - gy0) / (gy1 - gy0)
        col = tuple(round(a + (b - a) * t) for a, b in zip(GOLD_TOP, GOLD_BOT)) + (255,)
        gd.line([(0, row), (n, row)], fill=col)

    out = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    out.paste(grad, (0, 0), mask)
    return out


if __name__ == "__main__":
    master = render(MASTER)
    for n in (16, 32, 48):
        master.resize((n, n), Image.LANCZOS).save(OUT / f"favicon-{n}.png")
    master.resize((256, 256), Image.LANCZOS).save(
        OUT / "favicon.ico",
        format="ICO",
        sizes=[(16, 16), (32, 32), (48, 48)],
    )
    print(f"Wrote favicon-16/32/48.png + favicon.ico to {OUT}")
