#!/usr/bin/env python3
"""Cut a window capture out of its surroundings.

A PrintWindow capture of the desktop client covers the window's whole
rectangle: the rounded corners and the invisible resize borders come out as
one flat fill. This floods that fill from the four corners to transparency,
crops to what is left, and writes a PNG the site can lay on any background.

    python apps/landing/scripts/cut-capture.py <in.png> <out.png>

Requires Pillow.
"""
import sys
from PIL import Image, ImageDraw


def cut(src: str, dst: str) -> None:
    im = Image.open(src).convert('RGBA')
    w, h = im.size
    fill = im.getpixel((0, 0))
    for corner in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]:
        if im.getpixel(corner) == fill:
            ImageDraw.floodfill(im, corner, (0, 0, 0, 0), thresh=0)
    box = im.getchannel('A').getbbox()
    im = im.crop(box)
    im.save(dst, 'PNG')
    print(f'{w}x{h} -> {im.size[0]}x{im.size[1]} {dst}')


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    cut(sys.argv[1], sys.argv[2])
