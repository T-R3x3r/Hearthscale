#!/usr/bin/env python3
"""Regenerate the Hearthscale icon set (PNGs + favicon.ico).

The constants below mirror `icon.svg` exactly — viewBox 0 0 64 64, tile corner
radius 14, five round-capped bars at stroke-width 5.5. If you change the mark or
the palette, change the tokens in `.design-sync/conventions.md` first, then
`icon.svg`, then the constants here, then re-run:

    python web/brand/generate-icons.py

Renders at 8x supersample and downsamples with LANCZOS. Corners are genuinely
transparent, so the tile sits correctly on a dock, tab bar, or light page.

Requires Pillow.
"""
from PIL import Image, ImageDraw
import pathlib

BRAND = pathlib.Path(__file__).resolve().parent
WEB = BRAND.parent

# --- geometry (mirrors icon.svg) ---
VB = 64                                                     # viewBox size
RX = 14                                                     # tile corner radius
SW = 5.5                                                    # bar stroke width
BARS = [(18, 33), (25, 27), (32, 21), (39, 27), (46, 33)]   # (x, top)
BASE = 46                                                   # bar bottom
G_Y0, G_Y1 = 21, 46                                         # gradient span

# --- palette (the accent tokens in .design-sync/conventions.md) ---
NAVY = (12, 22, 43)         # #0c162b  tile background
GOLD_TOP = (255, 208, 116)  # #ffd074  gradient top
GOLD_BOT = (255, 157, 46)   # #ff9d2e  gradient base
BONE = (234, 239, 247)      # #eaeff7  monochrome bars

SS = 8  # supersample factor


def _capsule(draw, x, top, bottom, r, fill):
    """A round-capped vertical line, as SVG stroke-linecap='round' renders it."""
    draw.rectangle([x - r, top, x + r, bottom], fill=fill)
    draw.ellipse([x - r, top - r, x + r, top + r], fill=fill)
    draw.ellipse([x - r, bottom - r, x + r, bottom + r], fill=fill)


def render(size, mono=False):
    S = VB * SS
    s = lambda v: v * SS  # viewBox units -> supersampled px

    tile = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(tile).rounded_rectangle(
        [0, 0, S - 1, S - 1], radius=s(RX), fill=NAVY + (255,)
    )

    mask = Image.new("L", (S, S), 0)
    md = ImageDraw.Draw(mask)
    for x, top in BARS:
        _capsule(md, s(x), s(top), s(BASE), s(SW / 2), 255)

    if mono:
        bars = Image.new("RGBA", (S, S), BONE + (255,))
    else:
        # Vertical gradient, clamped outside the span (SVG spreadMethod="pad").
        bars = Image.new("RGBA", (S, S))
        px = bars.load()
        y0, y1 = s(G_Y0), s(G_Y1)
        for y in range(S):
            t = 0.0 if y <= y0 else 1.0 if y >= y1 else (y - y0) / (y1 - y0)
            row = tuple(round(a + (b - a) * t) for a, b in zip(GOLD_TOP, GOLD_BOT)) + (255,)
            for x in range(S):
                px[x, y] = row

    tile.paste(bars, (0, 0), mask)
    return tile.resize((size, size), Image.LANCZOS)


if __name__ == "__main__":
    for n in [16, 32, 48, 64, 128, 180, 192, 256, 512, 1024]:
        render(n).save(BRAND / f"icon-{n}.png")

    for n in [16, 32, 512]:
        render(n, mono=True).save(BRAND / f"icon-mono-{n}.png")

    render(256).save(
        WEB / "favicon.ico",
        format="ICO",
        sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )
    print("Wrote icon set to web/brand/ and web/favicon.ico")
