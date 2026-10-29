#!/usr/bin/env python3
"""Regenerate every raster icon from the brand's three vector sources.

`icon.svg` is the tile: the mark on a white rounded square in Apple's icon
grid. It becomes the macOS .icns, the Linux PNG sets and the tile PNGs here.
`icon-server.svg` is Hearthscale Server's tile: the mark in white on a dark
glass square on the same grid. It becomes the Server's macOS .icns and its
Linux PNGs.
`mark.svg` is the bare mark; scaled to the width of a transparent square less
one pixel each side, it becomes the Windows icons, gold for the client, the
installer and the platform's programs and white for Hearthscale Server, the
client's tray icons, plain and with the red
dot they carry while an app captures or acts, and the favicons here.

The constants below mirror the two SVGs exactly. If you change the mark or
the palette, change the tokens in `.design-sync/conventions.md` first, then
the SVGs, then the constants here, then re-run:

    python web/brand/generate-icons.py

Renders at a supersample and downsamples with LANCZOS; the .ico files hold
one exact rendering per size as 32-bit bitmaps. Requires Pillow.
"""
from PIL import Image, ImageChops, ImageDraw
import pathlib

BRAND = pathlib.Path(__file__).resolve().parent
REPO = BRAND.parent.parent
DESKTOP = REPO / "apps" / "desktop" / "resources"
SERVER = REPO / "apps" / "inference" / "shell" / "icons"
HEARTHD = REPO / "apps" / "inference" / "hearthd"
PLATFORM = REPO / "apps" / "platform"
INSTALLER = REPO / "apps" / "installer" / "icons"

# --- the tile (mirrors icon.svg, on its 1024 canvas) ---
TILE_INSET, TILE_RX = 100, 185
TILE_BARS = [(269, 491.5), (390.5, 397), (512, 330), (633.5, 397), (755, 491.5)]  # (x, top)
TILE_BASE, TILE_SW = 694, 81

# --- the bare mark (mirrors mark.svg): stroke 6, five bars up from the baseline ---
MARK = [(14, 15), (23, 22), (32, 27), (41, 22), (50, 15)]   # (x, length)
MARK_SW = 6

# --- the Server's glass (mirrors icon-server.svg) ---
SERVER_TOP, SERVER_BOT = (43, 43, 47), (19, 19, 22)   # #2b2b2f over #131316
SERVER_LIGHT, SERVER_LIGHT_END = 0.16, 0.62            # white, fading out at 62% of the tile
SERVER_EDGE = 6                                        # the top line, the bottom shade, the rim
SERVER_TOP_LINE, SERVER_BOTTOM_SHADE, SERVER_RIM = 0.35, 0.5, 0.16

# --- palette (the accent tokens in .design-sync/conventions.md) ---
GOLD_TOP = (255, 208, 116)  # #ffd074  gradient top
GOLD_BOT = (255, 157, 46)   # #ff9d2e  gradient base
WHITE = (255, 255, 255)
BLACK = (0, 0, 0)
BAD = (213, 87, 63)         # #d5573f  --bad, the status colour of a failure (dark scheme)

# --- the tray's dot while an app captures or acts, in parts of the icon's width ---
DOT_R = 0.2                 # the dot's radius; the dot touches the bottom right corner
DOT_RING = 0.07             # the clear ring that parts the dot from the bars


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
    tile.paste(_paint(S, None, u(TILE_BARS[2][1]), u(TILE_BASE)), (0, 0), _bars_mask(S, u))
    return tile.resize((size, size), Image.LANCZOS)


def _bars_mask(S, u):
    """The five bars of the tile, as a mask at the supersampled size."""
    mask = Image.new("L", (S, S), 0)
    md = ImageDraw.Draw(mask)
    for x, top in TILE_BARS:
        _capsule(md, u(x), u(top), u(TILE_BASE), u(TILE_SW / 2), 255)
    return mask


def render_server_tile(size):
    ss = 2
    S = 1024 * ss
    u = lambda v: v * ss
    box = [u(TILE_INSET), u(TILE_INSET), u(1024 - TILE_INSET) - 1, u(1024 - TILE_INSET) - 1]
    top, bottom = box[1], box[3]
    height = bottom - top

    shape = Image.new("L", (S, S), 0)
    ImageDraw.Draw(shape).rounded_rectangle(box, radius=u(TILE_RX), fill=255)

    def rows(colour, alpha_at):
        """A layer of one colour whose alpha varies by row, cut to the tile."""
        layer = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        d = ImageDraw.Draw(layer)
        for y in range(top, bottom + 1):
            a = alpha_at((y - top) / height)
            if a > 0:
                d.line([(0, y), (S, y)], fill=colour + (round(a * 255),))
        cut = Image.new("L", (S, S), 0)
        cut.paste(layer.getchannel("A"), mask=shape)
        layer.putalpha(cut)
        return layer

    base = Image.new("RGBA", (S, S))
    d = ImageDraw.Draw(base)
    for y in range(top, bottom + 1):
        t = (y - top) / height
        d.line([(0, y), (S, y)], fill=tuple(round(a + (b - a) * t) for a, b in zip(SERVER_TOP, SERVER_BOT)) + (255,))
    tile = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    tile.paste(base, (0, 0), shape)

    light = lambda t: SERVER_LIGHT * (1 - t / SERVER_LIGHT_END) if t < SERVER_LIGHT_END else 0
    tile.alpha_composite(rows(WHITE, light))
    edge = u(SERVER_EDGE) / height
    tile.alpha_composite(rows(WHITE, lambda t: SERVER_TOP_LINE if t < edge else 0))
    tile.alpha_composite(rows(BLACK, lambda t: SERVER_BOTTOM_SHADE if t > 1 - edge else 0))

    rim = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(rim).rounded_rectangle(
        box, radius=u(TILE_RX), outline=WHITE + (round(SERVER_RIM * 255),), width=u(SERVER_EDGE),
    )
    tile.alpha_composite(rim)

    tile.paste(WHITE + (255,), (0, 0), _bars_mask(S, u))
    return tile.resize((size, size), Image.LANCZOS)


def render_mark(size, colour=None, dot=False):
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
    if dot:
        _dot(out, S)
    return out.resize((size, size), Image.LANCZOS)


def _dot(image, S):
    """The red dot in the bottom right corner, cut out of the bars with a
    clear ring around it."""
    r = DOT_R * S
    ring = r + DOT_RING * S
    c = S - r
    clear = Image.new("L", (S, S), 0)
    ImageDraw.Draw(clear).ellipse([c - ring, c - ring, c + ring, c + ring], fill=255)
    image.putalpha(ImageChops.subtract(image.getchannel("A"), clear))
    ImageDraw.Draw(image).ellipse([c - r, c - r, c + r, c + r], fill=BAD + (255,))


def render_dot(size):
    """The red dot alone, one pixel in from each edge: the overlay Windows
    draws over the bottom right corner of the program's taskbar button."""
    ss = max(4, -(-1024 // size))
    S = size * ss
    out = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(out).ellipse([ss, ss, S - ss, S - ss], fill=BAD + (255,))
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
    tiles[1024].save(DESKTOP / "icon.icns", format="ICNS")

    server = {n: render_server_tile(n) for n in [32, 128, 256, 512, 1024]}
    server[32].save(SERVER / "32x32.png")
    server[128].save(SERVER / "128x128.png")
    server[256].save(SERVER / "128x128@2x.png")
    server[512].save(SERVER / "icon.png")
    server[512].save(BRAND / "icon-server-512.png")
    server[1024].save(SERVER / "icon.icns", format="ICNS")

    app = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256]
    tray = [16, 20, 24, 32, 40, 48, 64]
    write_ico(DESKTOP / "icon.ico", [render_mark(n) for n in app])
    write_ico(INSTALLER / "icon.ico", [render_mark(n) for n in app])
    write_ico(PLATFORM / "icon.ico", [render_mark(n) for n in app])
    render_mark(256).save(INSTALLER / "icon-win-256.png")
    write_ico(DESKTOP / "tray.ico", [render_mark(n) for n in tray])
    # The tray on macOS and Linux, where Electron reads no ICO: one point
    # size and its 2x companion, which Electron picks by the file's suffix.
    render_mark(16).save(DESKTOP / "tray.png")
    render_mark(32).save(DESKTOP / "tray@2x.png")
    write_ico(DESKTOP / "tray-sensing.ico", [render_mark(n, dot=True) for n in tray])
    render_mark(16, dot=True).save(DESKTOP / "tray-sensing.png")
    render_mark(32, dot=True).save(DESKTOP / "tray-sensing@2x.png")
    write_ico(DESKTOP / "taskbar-sensing.ico", [render_dot(n) for n in [16, 20, 24, 32]])
    render_mark(256).save(DESKTOP / "icon.png")
    write_ico(SERVER / "icon.ico", [render_mark(n, WHITE) for n in app])
    write_ico(HEARTHD / "icon.ico", [render_mark(n, WHITE) for n in app])
    render_mark(256, WHITE).save(SERVER / "icon-win-256.png")
    render_mark(32, WHITE).save(SERVER / "tray.png")

    # The bare mark, large, on nothing: for the places that take a PNG and
    # no SVG, such as an OAuth application's picture.
    render_mark(1024).save(BRAND / "mark-1024.png")

    favicons = [render_mark_snapped(16), render_mark_snapped(32), render_mark(48)]
    for f in favicons:
        f.save(BRAND / f"favicon-{f.size[0]}.png")
    write_ico(BRAND / "favicon.ico", favicons)
    print("Wrote the tiles, the Server's tile, the Windows icons of both programs, the tray icons and the favicons")
