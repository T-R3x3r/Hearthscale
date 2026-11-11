#!/usr/bin/env python3
"""Write src/brush-strokes.ts: the strokes a brush follows to paint each
word the site sets in Hearthscale Rebellion.

The words are "Hearthscale" and the words of the home page's headline in
every locale whose letters the face has. Each word is shaped with the
face's kerning and contextual forms, as a browser shapes it; each glyph is
thinned to its centre lines, which are joined straight through crossings
into strokes. A glyph's strokes run left to right, or down where they
stand upright, and a long bar comes after the strokes it crosses. The
glyphs follow one another from the left, each starting before the last
one ends.

    python apps/landing/scripts/brush-strokes.py

Run it after a change to the face or to a headline. Requires fontTools,
uharfbuzz, scikit-image and Pillow.
"""
import io
import json
import math
import re
from pathlib import Path

import numpy as np
import uharfbuzz as hb
from fontTools.pens.basePen import BasePen
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw
from scipy import ndimage
from skimage.morphology import disk, opening, remove_small_holes, skeletonize

LANDING = Path(__file__).resolve().parent.parent
FONT = LANDING / 'src/fonts/hearthscale-rebellion-latin.woff2'
MESSAGES = LANDING / 'src/messages'
OUT = LANDING / 'src/brush-strokes.ts'

SCALE = 0.5  # raster pixels per font unit
HAIR = 14  # font units: strands thinner than twice this are left out of the centre lines
PINHOLE = 400  # square font units: a hole smaller than this is a gap between bristles, not a counter
SPUR = 70  # font units: a branch shorter than this, or than 1.6 radii, is a frayed end
JOIN = 60  # font units: crossings closer than this, or than 2.5 radii, are one crossing
LEAN = 0.42  # run per unit of rise of the face's upright strokes
SPEED = 7000  # font units the brush travels per second
SHORTEST = 0.05  # seconds of the shortest stroke
NEXT_STROKE = 0.6  # share of a stroke that runs before the glyph's next stroke starts
NEXT_GLYPH = 0.5  # share of a glyph that runs before the next glyph starts
STEPS = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]


class FlatPen(BasePen):
    """A glyph's contours as polygons, curves cut into straight steps."""

    def __init__(self, glyphs):
        super().__init__(glyphs)
        self.contours = []
        self.points = []

    def _moveTo(self, p):
        self.points = [p]

    def _lineTo(self, p):
        self.points.append(p)

    def _curveToOne(self, p1, p2, p3):
        p0 = self.points[-1]
        for i in range(1, 9):
            t = i / 8
            a, b, c, d = (1 - t) ** 3, 3 * (1 - t) ** 2 * t, 3 * (1 - t) * t * t, t**3
            self.points.append(
                (
                    a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0],
                    a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1],
                )
            )

    def _closePath(self):
        self.contours.append(self.points)
        self.points = []

    _endPath = _closePath


def glyph_image(glyphs, name):
    """The glyph's ink as a boolean raster, with the font-unit origin of
    its top-left pixel."""
    pen = FlatPen(glyphs)
    glyphs[name].draw(pen)
    if not pen.contours:
        return None, 0, 0
    xs = [x for c in pen.contours for x, _ in c]
    ys = [y for c in pen.contours for _, y in c]
    x0, top = min(xs) - 20, max(ys) + 20
    w = int((max(xs) + 20 - x0) * SCALE) + 1
    h = int((top - min(ys) + 20) * SCALE) + 1
    ink = np.zeros((h, w), bool)
    for contour in pen.contours:
        layer = Image.new('1', (w, h), 0)
        ImageDraw.Draw(layer).polygon(
            [((x - x0) * SCALE, (top - y) * SCALE) for x, y in contour], fill=1
        )
        ink ^= np.array(layer, bool)
    return ink, x0, top


def skeleton_graph(skeleton):
    """Nodes (ends, and clusters of crossing pixels) and the pixel paths
    between them."""
    pixels = set(map(tuple, np.argwhere(skeleton)))
    near = {p: [(p[0] + a, p[1] + b) for a, b in STEPS if (p[0] + a, p[1] + b) in pixels] for p in pixels}
    node = {}
    count = 0
    for p in pixels:
        if len(near[p]) == 2 or p in node:
            continue
        node[p] = count
        stack = [p] if len(near[p]) >= 3 else []
        while stack:
            for r in near[stack.pop()]:
                if r not in node and len(near[r]) >= 3:
                    node[r] = count
                    stack.append(r)
        count += 1
    edges, walked = [], set()
    for p in node:
        for q in near[p]:
            if (node.get(q) == node[p]) or (p, q) in walked:
                continue
            path, previous = [p, q], p
            while path[-1] not in node:
                current = path[-1]
                path.append(next(r for r in near[current] if r != previous))
                previous = current
            walked.add((path[-1], path[-2]))
            edges.append(path)
    on_edges = {px for path in edges for px in path}
    for p in pixels - on_edges - set(node):
        if p in on_edges:
            continue
        loop, previous = [p], None
        while True:
            options = [r for r in near[loop[-1]] if r != previous and r not in on_edges]
            if not options or (len(loop) > 2 and p in near[loop[-1]]):
                break
            previous = loop[-1]
            loop.append(options[0])
            on_edges.add(options[0])
        on_edges.add(p)
        edges.append(loop + [p])
    singles = [p for p in pixels if not near[p]]
    return node, near, edges, singles


def length(points):
    return sum(math.dist(a, b) for a, b in zip(points, points[1:]))


def prune(skeleton, radius):
    """Takes off the branches that are frayed ends rather than strokes."""
    while True:
        node, near, edges, _ = skeleton_graph(skeleton)
        cut = False
        for path in edges:
            ends = [len(near[path[0]]) == 1, len(near[path[-1]]) == 1]
            if ends[0] == ends[1]:
                continue
            joint = path[-1] if ends[0] else path[0]
            if length(path) / SCALE < max(SPUR, 1.6 * radius[joint] / SCALE):
                for px in path:
                    if node.get(px) != node[joint]:
                        skeleton[px] = False
                cut = True
        if not cut:
            return skeleton


def heading(path, radius):
    """The direction a path leaves its first pixel in, over about two radii."""
    reach = max(3, int(2 * radius[path[0]]))
    a, b = np.array(path[0], float), np.array(path[min(reach, len(path) - 1)], float)
    d = b - a
    n = np.hypot(*d)
    return d / n if n else d


def strokes_of(skeleton, radius):
    """Pixel paths joined straight through each crossing, so a bar that
    crosses a stem stays one stroke. A slanted crossing thins to two forks
    a little apart, which count as one."""
    node, near, edges, singles = skeleton_graph(skeleton)
    joined = {}

    def crossing(n):
        while joined.get(n, n) != n:
            n = joined[n]
        return n

    kept = []
    for path in edges:
        forks = len(near[path[0]]) >= 3 and len(near[path[-1]]) >= 3 and path[0] in node and path[-1] in node
        reach = max(JOIN, 2.5 * max(radius[path[0]], radius[path[-1]]) / SCALE)
        if forks and length(path) / SCALE < reach:
            joined[crossing(node[path[0]])] = crossing(node[path[-1]])
        else:
            kept.append(path)
    edges = kept
    ends = {}
    for i, path in enumerate(edges):
        for side, px in ((0, path[0]), (1, path[-1])):
            if px in node and len(path) > 1:
                ends.setdefault(crossing(node[px]), []).append((i, side))
    link = {}
    for members in ends.values():
        free = list(members)
        while len(free) > 1:
            best = None
            for x in range(len(free)):
                for y in range(x + 1, len(free)):
                    (i, s), (j, t) = free[x], free[y]
                    if i == j:
                        continue
                    a = heading(edges[i] if s == 0 else edges[i][::-1], radius)
                    b = heading(edges[j] if t == 0 else edges[j][::-1], radius)
                    turn = float(a @ b)
                    if turn < -0.5 and (best is None or turn < best[0]):
                        best = (turn, x, y)
            if best is None:
                break
            _, x, y = best
            link[free[x]], link[free[y]] = free[y], free[x]
            free = [m for k, m in enumerate(free) if k not in (x, y)]
    used, strokes = set(), []
    starts = [(i, s) for i in range(len(edges)) for s in (0, 1) if (i, s) not in link]
    starts += [(i, 0) for i in range(len(edges))]
    for i, side in starts:
        if i in used:
            continue
        points = []
        while i is not None and i not in used:
            used.add(i)
            path = edges[i] if side == 0 else edges[i][::-1]
            points += path if not points else path[1:]
            onward = link.get((i, 1 - side))
            i, side = onward if onward else (None, 0)
        strokes.append(points)
    strokes += [[p] for p in singles]
    return strokes


def simplify(points, tolerance):
    """Ramer-Douglas-Peucker."""
    if len(points) < 3:
        return points
    a, b = np.array(points[0]), np.array(points[-1])
    d = b - a
    n = np.hypot(*d)
    far, index = -1.0, 0
    for k in range(1, len(points) - 1):
        p = np.array(points[k]) - a
        off = abs(d[0] * p[1] - d[1] * p[0]) / n if n else np.hypot(*p)
        if off > far:
            far, index = off, k
    if far <= tolerance:
        return [points[0], points[-1]]
    return simplify(points[: index + 1], tolerance)[:-1] + simplify(points[index:], tolerance)


def glyph_strokes(glyphs, name):
    """The glyph's strokes in font units (y down), each running the way a
    brush paints it, with its width; and the box of its ink (left, top,
    right, bottom). The upright strokes come first from the left, then the
    bars from the top, then the dots."""
    ink, x0, top = glyph_image(glyphs, name)
    if ink is None:
        return [], None
    rows, cols = np.nonzero(ink)
    box = (x0 + cols.min() / SCALE, -top + rows.min() / SCALE, x0 + (cols.max() + 1) / SCALE, -top + (rows.max() + 1) / SCALE)
    body = remove_small_holes(opening(ink, disk(round(HAIR * SCALE))), max_size=PINHOLE * SCALE * SCALE)
    radius = ndimage.distance_transform_edt(body)
    skeleton = prune(skeletonize(body), radius)
    found = []
    for pixels in strokes_of(skeleton, radius):
        points = [(x0 + c / SCALE, -(top - r / SCALE)) for r, c in pixels]
        width = 2 * max(radius[p] for p in pixels) / SCALE + 24
        start, end = points[0], points[-1]
        across = (end[0] + LEAN * end[1]) - (start[0] + LEAN * start[1])
        down = end[1] - start[1]
        upright = abs(across) < abs(down)
        if (upright and down < 0) or (not upright and across < 0):
            points.reverse()
        kind = 2 if length(points) < width else 0 if upright else 1
        place = sum(p[0] + LEAN * p[1] if kind != 1 else p[1] for p in points) / len(points)
        found.append({'points': simplify(points, 4), 'width': width, 'order': (kind, place)})
    return sorted(found, key=lambda stroke: stroke['order']), box


def headlines():
    """The home page's headline of each locale, by the locale's code."""
    found = {}
    for path in sorted(MESSAGES.glob('*.ts')):
        match = re.search(r"\n  home: \{\s*h1: '((?:[^'\\]|\\.)*)'", path.read_text(encoding='utf-8'))
        if not match:
            raise SystemExit(f'{path.name}: no home headline found')
        found[path.stem] = match.group(1).replace("\\'", "'")
    return found


def main():
    face_file = TTFont(FONT)
    face_file.flavor = None
    otf = io.BytesIO()
    face_file.save(otf)
    font = hb.Font(hb.Face(otf.getvalue()))
    glyphs = face_file.getGlyphSet()
    order = face_file.getGlyphOrder()
    covered = set(face_file.getBestCmap())

    locales = [code for code, line in headlines().items() if all(ord(ch) in covered for ch in line)]
    words = ['Hearthscale'] + sorted({w for code in locales for w in headlines()[code].split(' ')})

    def shaped(text):
        buffer = hb.Buffer()
        buffer.add_str(text)
        buffer.guess_segment_properties()
        hb.shape(font, buffer, {'kern': True, 'calt': True})
        return buffer

    def advance(text):
        return sum(place.x_advance for place in shaped(text).glyph_positions)

    space = advance(' ')
    cache, data = {}, {}
    for word in words:
        buffer = shaped(word)
        x, clock, strokes, boxes = 0, 0.0, [], []
        for info, place in zip(buffer.glyph_infos, buffer.glyph_positions):
            name = order[info.codepoint]
            if name not in cache:
                cache[name] = glyph_strokes(glyphs, name)
            glyph, box = cache[name]
            if box:
                boxes.append((box[0] + x + place.x_offset, box[1] - place.y_offset, box[2] + x + place.x_offset, box[3] - place.y_offset))
            at, start, finish = clock, clock, clock
            for stroke in glyph:
                points = [(px + x + place.x_offset, py - place.y_offset) for px, py in stroke['points']]
                span = max(SHORTEST, length(points) / SPEED)
                strokes.append({'points': points, 'width': stroke['width'], 'at': at, 'for': span})
                finish = max(finish, at + span)
                at += NEXT_STROKE * span
            clock = start + NEXT_GLYPH * (finish - start)
            x += place.x_advance
        reach = max(s['width'] for s in strokes) / 2
        left = min([b[0] for b in boxes] + [p[0] - reach for s in strokes for p in s['points']])
        top = min([b[1] for b in boxes] + [p[1] - reach for s in strokes for p in s['points']])
        right = max([b[2] for b in boxes] + [p[0] + reach for s in strokes for p in s['points']])
        bottom = max([b[3] for b in boxes] + [p[1] + reach for s in strokes for p in s['points']])
        box = [math.floor(left), math.floor(top), math.ceil(right - left), math.ceil(bottom - top)]
        data[word] = {
            'advance': x,
            'lead': advance(' ' + word) - space - x,
            'tail': advance(word + ' ') - space - x,
            'box': box,
            'time': round(max(s['at'] + s['for'] for s in strokes), 3),
            'strokes': [
                {
                    'd': 'M' + 'L'.join(f'{round(px)} {round(py)}' for px, py in s['points'])
                    + ('l0.1 0' if len(s['points']) == 1 else ''),
                    'w': round(s['width']),
                    'at': round(s['at'], 3),
                    'for': round(s['for'], 3),
                }
                for s in strokes
            ],
        }

    OUT.write_text(
        '// Written by scripts/brush-strokes.py from fonts/hearthscale-rebellion-latin.woff2.\n\n'
        "import type { Locale } from './locales.ts';\n\n"
        '/** The locales whose home headline the brush paints. */\n'
        f'export const BRUSH_LOCALES: ReadonlySet<Locale> = new Set({json.dumps(locales)});\n\n'
        '/** A stroke of the brush: its centre line in font units with y down, the\n'
        ' *  width of ink it covers, and when it starts and how long it runs, in\n'
        ' *  seconds from the start of its word. */\n'
        'export interface BrushStroke {\n  d: string;\n  w: number;\n  at: number;\n  for: number;\n}\n\n'
        '/** A word as the brush paints it: its advance; the kerning between a\n'
        ' *  space and its first letter (lead) and between its last letter and a\n'
        ' *  space (tail); the box its ink and its strokes reach (x, y, width,\n'
        ' *  height); how long it takes; and its strokes. */\n'
        'export interface BrushWord {\n  advance: number;\n  lead: number;\n  tail: number;\n'
        '  box: readonly [number, number, number, number];\n'
        '  time: number;\n  strokes: readonly BrushStroke[];\n}\n\n'
        f'export const BRUSH_WORDS: Readonly<Record<string, BrushWord>> = {json.dumps(data, ensure_ascii=False)};\n',
        encoding='utf-8',
        newline='\n',
    )
    print(f'{len(words)} words, {len(cache)} glyphs, {OUT.stat().st_size // 1024} kB')


if __name__ == '__main__':
    main()
