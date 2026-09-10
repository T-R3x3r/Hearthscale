#!/usr/bin/env python3
"""Regenerate the Hearthscale icon set: the tile PNGs and favicon.ico here, and
the Windows icons of the client (gold mark) and Hearthscale Server (white mark).

The constants below mirror `icon.svg` and `mark.svg` exactly. If you change the
mark or the palette, change the tokens in `.design-sync/conventions.md` first,
then the SVGs, then the constants here, then re-run:

    python web/brand/generate-icons.py

Renders at a supersample and downsamples with LANCZOS. The Windows icons hold
the bare mark scaled to the width of a transparent square less one pixel each
side, centred vertically, one exact rendering per size. Requires Pillow.
"""
from PIL import Image, ImageDraw
import pathlib

BRAND = pathlib.Path(__file__).resolve().parent
WEB = BRAND.parent
REPO = WEB.parent

# --- geometry (mirrors icon.svg) ---
VB = 64                                                     # viewBox size
RX = 14                                                     # tile corner radius
SW = 5.5                                                    # bar stroke width
BARS = [(18, 33), (25, 27), (32, 21), (39, 27), (46, 33)]   # (x, top)
BASE = 46                                                   # bar bottom
G_Y0, G_Y1 = 21, 46                                         # gradient span

# --- geometry (mirrors mark.svg): stroke 6, five bars up from the baseline ---
MARK = [(14, 15), (23, 22), (32, 27), (41, 22), (50, 15)]   # (x, length)
MARK_SW = 6

# --- palette (the accent tokens in .design-sync/conventions.md) ---
NAVY = (12, 22, 43)         # #0c162b  tile background
GOLD_TOP = (255, 208, 116)  # #ffd074  gradient top
GOLD_BOT = (255, 157, 46)   # #ff9d2e  gradient base
BONE = (234, 239, 247)      # #eaeff7  monochrome bars
WHITE = (255, 255, 255)

SS = 8  # supersample factor


def _capsule(draw, x, top, bottom, r, fill):
    """A round-capped vertical line, as SVG stroke-linecap='round' renders it."""
    draw.rectangle([x - r, top, x + r, bottom], fill=fill)
    draw.ellipse([x - r, top - r, x + r, top + r], fill=fill)
    draw.ellipse([x - r, bottom - r, x + r, bottom + r], fill=fill)


def _paint(size, colour, y0, y1):
    """A square of one colour, or of the Molten Gold gradient from y0 to y1,
    clamped outside the span (SVG spreadMethod="pad")."""
    if colour:
        return Image.new("RGBA", (size, size), colour + (255,))
    paint = Image.new("RGBA", (size, size))
    px = paint.load()
    for y in range(size):
        t = 0.0 if y <= y0 else 1.0 if y >= y1 else (y - y0) / (y1 - y0)
        row = tuple(round(a + (b - a) * t) for a, b in zip(GOLD_TOP, GOLD_BOT)) + (255,)
        for x in range(size):
            px[x, y] = row
    return paint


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

    tile.paste(_paint(S, BONE if mono else None, s(G_Y0), s(G_Y1)), (0, 0), mask)
    return tile.resize((size, size), Image.LANCZOS)


def render_mark(size, colour=None):
    ss = max(4, -(-1024 // size))
    S = size * ss
    scale = (S - 2 * ss) / (50 - 14 + MARK_SW)      # the bars with their caps fill the width, one pixel in
    r = MARK_SW / 2 * scale
    bottom = (S + (27 + MARK_SW) * scale) / 2 - r   # the tallest bar centred vertically

    mask = Image.new("L", (S, S), 0)
    md = ImageDraw.Draw(mask)
    for x, length in MARK:
        _capsule(md, S / 2 + (x - 32) * scale, bottom - length * scale, bottom, r, 255)

    out = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    out.paste(_paint(S, colour, bottom - 27 * scale, bottom), (0, 0), mask)
    return out.resize((size, size), Image.LANCZOS)


def write_ico(path, sizes, colour=None):
    # Largest first: Pillow keeps only the sizes the first frame covers.
    frames = [render_mark(n, colour) for n in sorted(sizes, reverse=True)]
    frames[0].save(path, format="ICO", sizes=[f.size for f in frames],
                   append_images=frames[1:], bitmap_format="bmp")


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

    app = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256]
    tray = [16, 20, 24, 32, 40, 48, 64]
    desktop = REPO / "apps" / "desktop" / "resources"
    server = REPO / "apps" / "inference" / "shell" / "icons"
    write_ico(desktop / "icon.ico", app)
    write_ico(REPO / "apps" / "installer" / "icons" / "icon.ico", app)
    write_ico(desktop / "tray.ico", tray)
    render_mark(256).save(desktop / "icon.png")
    write_ico(server / "icon.ico", app, WHITE)
    render_mark(256, WHITE).save(server / "icon-win-256.png")
    render_mark(32, WHITE).save(server / "tray.png")
    print("Wrote the icon set to web/brand/, web/favicon.ico and the Windows icons of both programs")
