#!/usr/bin/env python3
"""Regenerate every raster icon from the brand's two vector sources.

`icon.svg` is the tile: the mark on a white rounded square in Apple's icon
grid. It becomes the macOS .icns, the Linux PNG sets and the tile PNGs here.
`mark.svg` is the bare mark; scaled to the width of a transparent square less
one pixel each side, it becomes the Windows icons, gold for the client and
white for Hearthscale Server, and the favicons here.

The constants below mirror the two SVGs exactly. If you change the mark or
the palette, change the tokens in `.design-sync/conventions.md` first, then
the SVGs, then the constants here, then re-run:

    python web/brand/generate-icons.py

Renders at a supersample and downsamples with LANCZOS; the .ico files hold
one exact rendering per size as 32-bit bitmaps. Requires Pillow.
"""
from PIL import Image, ImageDraw
import pathlib

BRAND = pathlib.Path(__file__).resolve().parent
REPO = BRAND.parent.parent
DESKTOP = REPO / "apps" / "desktop" / "resources"
SERVER = REPO / "apps" / "inference" / "shell" / "icons"
HEARTHD = REPO / "apps" / "inference" / "hearthd"
INSTALLER = REPO / "apps" / "installer" / "icons"

# --- the tile (mirrors icon.svg, on its 1024 canvas) ---
TILE_INSET, TILE_RX = 100, 185
TILE_BARS = [(269, 491.5), (390.5, 397), (512, 330), (633.5, 397), (755, 491.5)]  # (x, top)
TILE_BASE, TILE_SW = 694, 81

# --- the bare mark (mirrors mark.svg): stroke 6, five bars up from the baseline ---
MARK = [(14, 15), (23, 22), (32, 27), (41, 22), (50, 15)]   # (x, length)
MARK_SW = 6

# --- palette (the accent tokens in .design-sync/conventions.md) ---
GOLD_TOP = (255, 208, 116)  # #ffd074  gradient top
GOLD_BOT = (255, 157, 46)   # #ff9d2e  gradient base
WHITE = (255, 255, 255)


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
    d = ImageDraw.Draw(paint)
    for y in range(size):
        t = 0.0 if y <= y0 else 1.0 if y >= y1 else (y - y0) / (y1 - y0)
        d.line([(0, y), (size, y)], fill=tuple(round(a + (b - a) * t) for a, b in zip(GOLD_TOP, GOLD_BOT)) + (255,))
    return paint


def render_tile(size):
    ss = 2
    S = 1024 * ss
    u = lambda v: v * ss
    tile = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(tile).rounded_rectangle(
        [u(TILE_INSET), u(TILE_INSET), u(1024 - TILE_INSET) - 1, u(1024 - TILE_INSET) - 1],
        radius=u(TILE_RX), fill=WHITE + (255,),
    )
    mask = Image.new("L", (S, S), 0)
    md = ImageDraw.Draw(mask)
    for x, top in TILE_BARS:
        _capsule(md, u(x), u(top), u(TILE_BASE), u(TILE_SW / 2), 255)
    tile.paste(_paint(S, None, u(TILE_BARS[2][1]), u(TILE_BASE)), (0, 0), mask)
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


def render_mark_snapped(size, colour=None):
    """The mark on the pixel grid, for the sizes where anti-aliasing dims it:
    whole-pixel bars and gaps at the mark's own 2:1 ratio, whole-pixel
    heights at its own proportions, the gradient row by row. No resampling,
    so every bar pixel carries the full colour."""
    scale = (size - 2) / (50 - 14 + MARK_SW)
    bar = max(1, round(MARK_SW * scale))
    gap = max(1, round(bar / 2))
    pitch = bar + gap
    heights = [round((length + MARK_SW) * scale) for _, length in MARK]
    left = (size - (5 * bar + 4 * gap)) // 2
    bottom = (size + max(heights)) // 2            # the row below the baseline
    top = bottom - max(heights)                    # the tallest bar's first row

    mask = Image.new("L", (size, size), 0)
    md = ImageDraw.Draw(mask)
    for i, height in enumerate(heights):
        x = left + i * pitch
        box = [x, bottom - height, x + bar - 1, bottom - 1]
        if bar >= 4:
            md.rounded_rectangle(box, radius=bar // 2, fill=255)
        else:
            md.rectangle(box, fill=255)

    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(_paint(size, colour, top + bar // 2, bottom - 1), (0, 0), mask)
    return out


def write_ico(path, frames):
    # Largest first: Pillow keeps only the sizes the first frame covers.
    frames = sorted(frames, key=lambda f: -f.size[0])
    frames[0].save(path, format="ICO", sizes=[f.size for f in frames],
                   append_images=frames[1:], bitmap_format="bmp")


if __name__ == "__main__":
    tiles = {n: render_tile(n) for n in [16, 32, 48, 64, 128, 180, 192, 256, 512, 1024]}
    for n, tile in tiles.items():
        tile.save(BRAND / f"icon-{n}.png")
    for n in [16, 32, 48, 64, 128, 256, 512]:
        tiles[n].save(DESKTOP / "icons" / f"{n}x{n}.png")
    tiles[32].save(SERVER / "32x32.png")
    tiles[128].save(SERVER / "128x128.png")
    tiles[256].save(SERVER / "128x128@2x.png")
    tiles[512].save(SERVER / "icon.png")
    for path in [SERVER / "icon.icns", DESKTOP / "icon.icns"]:
        tiles[1024].save(path, format="ICNS")

    app = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256]
    tray = [16, 20, 24, 32, 40, 48, 64]
    write_ico(DESKTOP / "icon.ico", [render_mark(n) for n in app])
    write_ico(INSTALLER / "icon.ico", [render_mark(n) for n in app])
    render_mark(256).save(INSTALLER / "icon-win-256.png")
    write_ico(DESKTOP / "tray.ico", [render_mark(n) for n in tray])
    # The tray on macOS and Linux, where Electron reads no ICO: one point
    # size and its 2x companion, which Electron picks by the file's suffix.
    render_mark(16).save(DESKTOP / "tray.png")
    render_mark(32).save(DESKTOP / "tray@2x.png")
    render_mark(256).save(DESKTOP / "icon.png")
    write_ico(SERVER / "icon.ico", [render_mark(n, WHITE) for n in app])
    write_ico(HEARTHD / "icon.ico", [render_mark(n, WHITE) for n in app])
    render_mark(256, WHITE).save(SERVER / "icon-win-256.png")
    render_mark(32, WHITE).save(SERVER / "tray.png")

    favicons = [render_mark_snapped(16), render_mark_snapped(32), render_mark(48)]
    for f in favicons:
        f.save(BRAND / f"favicon-{f.size[0]}.png")
    write_ico(BRAND / "favicon.ico", favicons)
    print("Wrote the tiles, the Windows icons of both programs and the favicons")
