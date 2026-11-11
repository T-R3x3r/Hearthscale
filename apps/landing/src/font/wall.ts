/* The first screen of the specimen: a row of server racks in a data centre
   at night, under one lamp, with whatever is typed sprayed across their doors
   in the face.

   The racks bake once per size into three layers, in slices so a phone keeps
   scrolling while it runs:
     base    the cabinets and the floor as lit, what shows with no paint on
     cover   how much paint each pixel takes: less in the gaps between cabinets
     light   the lamp and the relief, drawn over the paint so the doors read
             through it
   A fourth layer goes over everything: the servers behind each door's
   perforation, the door handles and the cable tray. The holes go through
   door and paint alike, and paint lands behind what stands off the doors.

   A word is painted in passes on one canvas, all with plain canvas drawing,
   so a keystroke costs a few draw calls and no pixel loop: the haze around
   the letters, the letters, the speckle, then `destination-in` the cover,
   the drips, the gold where the can holds it, and `source-atop` the light.
   Speckle and drips are seeded from a letter's place and character and kept
   in that letter's own coordinates, so they stay put while more is typed. A
   new letter shows through a growing set of circles, the way a can passes
   over it, and its drips run on after; reduced motion paints the final
   picture at once. */

import {
  SOFT,
  SOFT_MASK,
  TILE,
  TILE_MASK,
  clamp,
  context2d,
  download,
  fitStack,
  goldFill,
  goldOf,
  offscreen,
  rand,
  seedOf,
  setType,
  smoothstep,
  tiles,
  writeLight,
  type Gold,
} from './paint.ts';

/** The cans on the wall: the mark's gold, white, and black with a pale
 *  first coat, which would otherwise vanish on dark steel. */
export type Paint = 'gold' | 'white' | 'black';

const FLAT: Record<Paint, string> = { gold: '#ffb64a', white: '#f4f4ef', black: '#0b0c0f' };
const UNDER: Partial<Record<Paint, string>> = { black: '#e4e4de' };

/** Most pixels the wall bakes, on a screen with a mouse and on a phone. */
const MAX_PIXELS = 3_000_000;
const MAX_PIXELS_TOUCH = 1_000_000;

/** How long a can takes to pass over a letter, in ms. */
const SPRAY_MS = 190;
/** The gap between letters when a whole phrase goes on by itself, in ms. */
const INTRO_GAP_MS = 62;
const RESPRAY_GAP_MS = 26;
/** How long one paint of the phrase may take before typing skips the spray-in, in ms. */
const SLOW_RENDER_MS = 34;
/** Share of the font size the speckle spreads beyond a letter's box. */
const SPECKLE_REACH = 0.24;
/** Size of the phrase's mask read back for placing drips and speckle, as a share of the wall. */
const LOW = 0.2;
/** Size of the far haze layer, as a share of the wall. */
const HAZE = 0.25;
/** The width at and under which the wall takes the phone's layout, in CSS px. */
const PHONE = 760;

interface Drip {
  x: number;
  y: number;
  len: number;
  w: number;
  bend: number;
}

interface Letter {
  index: number;
  /** The font size of the letter's line. */
  size: number;
  /** Speckle as x, y, side triplets in wall pixels. */
  dots: Float32Array;
  /** Larger droplets as x, y, radius triplets. */
  drops: Float32Array;
  drips: Drip[];
  /** The can's path over the letter as x, y, radius triplets. */
  passes: Float32Array;
  /** The letter's box on the wall. */
  box: { x: number; y: number; w: number; h: number };
  /** When its last drip stops, in ms after the letter starts. */
  ends: number;
}

interface Line {
  chars: string[];
  /** Index of the letter for each character, -1 on a space. */
  map: number[];
  x: number;
  y: number;
  size: number;
}

interface Layout {
  key: string;
  /** The largest line's font size. */
  size: number;
  lines: Line[];
  letters: Letter[];
  cos: number;
  sin: number;
  cx: number;
  cy: number;
}

/** A cabinet's door, in wall pixels. */
interface Door {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** The perforated field inside the door's solid frame. */
  field: { x0: number; y0: number; x1: number; y1: number };
}

interface Racks {
  /** Where the cabinets start and end, top to floor. */
  top: number;
  floor: number;
  /** Each cabinet's left and right edge. */
  cabinets: { x0: number; x1: number }[];
  doors: Door[];
  /** The scale of the cabinets' detail against the CSS pixel. */
  unit: number;
}

/** Where the cabinets stand on a wall of `W` by `H` pixels. */
function placeRacks(W: number, H: number, S: number, floor: number): Racks {
  const cssTop = 62;
  const top = Math.round(cssTop * S);
  const height = floor - top;
  const width = Math.round(clamp(height * 0.31, 150 * S, 300 * S));
  const unit = width / (222 * S);
  const gap = Math.max(2, Math.round(3 * S));
  const post = Math.round(7 * S * unit);
  const cover = Math.round(14 * S * unit);
  const plinth = Math.round(30 * S * unit);
  const shut = Math.max(1, Math.round(1.5 * S));
  const cabinets: Racks['cabinets'] = [];
  const doors: Door[] = [];
  // The row starts part-way into a cabinet, so the screen's edges cut doors.
  for (let x = -Math.round(width * 0.37); x < W; x += width) {
    const x1 = x + width - gap;
    cabinets.push({ x0: x, x1 });
    const door = {
      x0: x + post + shut,
      y0: top + cover + shut,
      x1: x1 - post - shut,
      y1: floor - plinth - shut,
    };
    doors.push({
      ...door,
      field: {
        x0: door.x0 + Math.round(13 * S * unit),
        y0: door.y0 + Math.round(30 * S * unit),
        x1: door.x1 - Math.round(24 * S * unit),
        y1: door.y1 - Math.round(30 * S * unit),
      },
    });
  }
  return { top, floor, cabinets, doors, unit };
}

/**
 * The cabinets and the floor, in slices. Height and colour per pixel first,
 * then the lamp over the height. Yields often so the caller can hand the
 * thread back between frames.
 */
function* bakeRacks(
  W: number,
  H: number,
  S: number,
  racks: Racks,
  out: { base: ImageData; cover: ImageData; light: ImageData },
): Generator<void, void, void> {
  const { fbm, soft, white } = tiles();
  yield;
  const { top, floor, cabinets, doors } = racks;
  const u = S * racks.unit;
  const bevel = 2.6 * u;
  const height = new Float32Array(W * H);
  const albedo = new Float32Array(W * H);
  const M = TILE_MASK;
  const SM = SOFT_MASK;
  // The cabinet and door under each column, found once per column.
  const cabinetAt = new Int16Array(W).fill(-1);
  cabinets.forEach((cab, i) => {
    for (let x = Math.max(0, cab.x0); x < Math.min(W, cab.x1); x++) cabinetAt[x] = i;
  });
  const tileW = cabinets.length > 1 ? cabinets[1]!.x0 - cabinets[0]!.x0 : W;
  const seamY = floor + (H - floor) * 0.42;

  for (let y = 0; y < H; y++) {
    const row = y * W;
    const streakRow = ((y >> 4) & SM) * SOFT;
    const softRow = ((y >> 2) & SM) * SOFT;
    for (let x = 0; x < W; x++) {
      const nA = fbm[(y & M) * TILE + (x & M)]!;
      const nB = fbm[((y * 3) & M) * TILE + ((x * 3) & M)]!;
      const grain = white[(y & M) * TILE + (x & M)]!;
      const stain = soft[softRow + ((x >> 2) & SM)]!;
      let h: number;
      let a: number;
      if (y >= floor) {
        // Raised floor tiles: one seam along the aisle, one under each gap.
        const along = Math.abs(y - seamY);
        const tileX = (((x - (cabinets[0]?.x0 ?? 0)) % tileW) + tileW) % tileW;
        const seam = Math.min(along, tileX, tileW - tileX);
        h = 0.5 + (nB - 0.5) * 0.1 - (seam < 1.4 * S ? 0.3 : 0);
        a = 64 * (0.8 + 0.3 * nA) * (0.88 + 0.24 * stain) * (grain < 0.04 ? 0.8 : 1);
      } else if (y < top) {
        // The dark void above the cabinets.
        h = 0.3;
        a = 15 * (0.8 + 0.4 * nA);
      } else {
        const index = cabinetAt[x]!;
        if (index < 0) {
          // The gap between two cabinets.
          h = 0.02;
          a = 9;
        } else {
          const cab = cabinets[index]!;
          const door = doors[index]!;
          const f = door.field;
          const inDoor = x >= door.x0 && x < door.x1 && y >= door.y0 && y < door.y1;
          if (inDoor) {
            const edge = Math.min(x - door.x0, door.x1 - 1 - x, y - door.y0, door.y1 - 1 - y);
            const inField = x >= f.x0 && x < f.x1 && y >= f.y0 && y < f.y1;
            const fieldEdge = Math.min(x - f.x0, f.x1 - 1 - x, y - f.y0, f.y1 - 1 - y);
            const rounded = smoothstep(0, bevel, edge);
            h = 0.5 + 0.42 * rounded;
            if (inField) h -= 0.08 * smoothstep(0, bevel * 0.7, fieldEdge);
            a = 44;
          } else {
            // The cabinet's frame: posts, top cover and the vented plinth.
            const side = Math.min(x - cab.x0, cab.x1 - 1 - x);
            h = 0.46 + 0.08 * smoothstep(0, bevel, side);
            a = 34;
            if (y >= door.y1) {
              const slot = (y - door.y1 - 8 * u) % (6 * u);
              const inset = x > cab.x0 + 14 * u && x < cab.x1 - 14 * u;
              if (inset && y < floor - 6 * u && slot >= 0 && slot < 2.6 * u) {
                h = 0.18;
                a = 12;
              }
            }
          }
          // Powder coat: a fine orange peel, soft stains and long streaks.
          const streak = soft[streakRow + (x & SM)]!;
          a *= (0.92 + 0.16 * nA) * (0.9 + 0.2 * nB) * (0.8 + 0.4 * stain);
          a *= 1 - 0.18 * smoothstep(0.6, 0.86, streak);
          if (grain < 0.02) a *= 0.8;
          else if (grain > 0.985) a *= 1.25;
        }
      }
      height[row + x] = h;
      albedo[row + x] = a;
    }
    if (y % 12 === 0) yield;
  }

  // ── the lamp, over the height ─────────────────────────────────────────────
  const lampX = W * 0.46;
  const lampY = -H * 0.14;
  const lampZ = Math.max(W, H) * 0.42;
  const spreadX = W * 0.74;
  const spreadY = H * 1.12;
  const K = 2.7 / u;
  const base = out.base.data;
  const cover = out.cover.data;
  const light = out.light.data;
  const fadeFrom = H - 46 * S;
  for (let y = 0; y < H; y++) {
    const row = y * W;
    const onFloor = y >= floor;
    const floorDepth = onFloor ? (y - floor) / Math.max(1, H - floor) : 0;
    const contact = onFloor
      ? smoothstep(0, 18 * S, y - floor)
      : 1 - smoothstep(floor - 14 * S, floor, y) * 0.62;
    const end = y >= fadeFrom ? 1 - smoothstep(fadeFrom, H - 2, y) : 1;
    for (let x = 0; x < W; x++) {
      const i = row + x;
      const h = height[i]!;
      const hl = x > 0 ? height[i - 1]! : h;
      const hr = x < W - 1 ? height[i + 1]! : h;
      const hu = y > 0 ? height[i - W]! : h;
      const hd = y < H - 1 ? height[i + W]! : h;
      const nx = (hl - hr) * K;
      const ny = (hu - hd) * K;
      const toX = lampX - x;
      const toY = lampY - y;
      const reach = Math.sqrt(toX * toX + toY * toY + lampZ * lampZ);
      const nLen = Math.sqrt(nx * nx + ny * ny + 1);
      const lambert = Math.max(0, (nx * toX + ny * toY + lampZ) / (nLen * reach));
      const fx = (x - lampX) / spreadX;
      const fy = (y - lampY) / spreadY;
      const pool = 1 / (1 + fx * fx + fy * fy);
      const fall = pool * pool;
      const ao = 0.5 + 0.5 * smoothstep(0.02, 0.6, h);
      const grain = white[(y & TILE_MASK) * TILE + (x & TILE_MASK)]!;

      let lit = (0.05 + lambert * fall * 1.9) * ao * contact;
      if (onFloor) lit = (0.05 + fall * (1.18 - floorDepth * 0.7)) * contact * (0.9 + 0.2 * h);
      const dither = (grain - 0.5) * 1.6;
      const v = albedo[i]! * lit;
      const px = i * 4;
      base[px] = (v * 0.95 + dither) * end + 7 * (1 - end);
      base[px + 1] = (v * 0.99 + dither) * end + 8 * (1 - end);
      base[px + 2] = (v * 1.08 + dither) * end + 11 * (1 - end);
      base[px + 3] = 255;

      // Paint keeps more of its colour than the steel does far from the lamp.
      const paintAo = 0.78 + 0.22 * smoothstep(0.02, 0.6, h);
      const paintLight =
        (0.42 + 0.82 * Math.pow(fall, 0.5)) * (0.56 + 0.72 * lambert) * paintAo * contact * end;
      writeLight(light, i, onFloor ? paintLight * 0.8 : paintLight);

      const takes = 0.5 + 0.5 * smoothstep(0.05, 0.45, h);
      const tooth = grain < 0.04 ? 0.7 : grain > 0.92 ? 1 : 0.93 + grain * 0.07;
      cover[px + 3] = takes * tooth * 255;
    }
    if (y % 16 === 0) yield;
  }
}

/** Scratches and a label on each door, drawn on the baked steel. */
function wearDoors(c: CanvasRenderingContext2D, racks: Racks, S: number): void {
  const r = rand(7719);
  const u = S * racks.unit;
  for (const door of racks.doors) {
    for (let k = 0; k < 7; k++) {
      const sx = door.x0 + r() * (door.x1 - door.x0);
      const sy = door.y0 + r() * (door.y1 - door.y0);
      const angle = r() * Math.PI * 2;
      const len = (14 + r() * 70) * u;
      c.strokeStyle = `rgba(255,255,255,${0.025 + r() * 0.06})`;
      c.lineWidth = (0.4 + r() * 0.7) * S;
      c.beginPath();
      c.moveTo(sx, sy);
      c.lineTo(sx + Math.cos(angle) * len, sy + Math.sin(angle) * len);
      c.stroke();
    }
    // The asset label on the top rail, gone grey in the dark.
    const lw = 34 * u;
    const lh = 11 * u;
    const lx = door.field.x0;
    const ly = door.y0 + 10 * u;
    c.fillStyle = 'rgba(205,207,210,.34)';
    c.fillRect(lx, ly, lw, lh);
    c.fillStyle = 'rgba(10,11,13,.5)';
    for (let bar = lx + 3 * u; bar < lx + lw - 3 * u; bar += (1 + Math.floor(r() * 3)) * u) {
      c.fillRect(bar, ly + 2.5 * u, Math.max(1, 0.8 * u), lh - 5 * u);
    }
  }
}

/**
 * What stands in front of the paint: the servers behind each door's
 * perforation, which show through the holes in door and paint alike; the
 * door handles; a cable tray hung under the ceiling, with its drops into the
 * cabinets; and the status lights on the cabinets' top covers.
 */
function drawFront(
  target: CanvasRenderingContext2D,
  W: number,
  H: number,
  S: number,
  racks: Racks,
  gold: Gold,
): void {
  const u = S * racks.unit;
  const r = rand(1207);

  // The servers, with their status lights.
  const inside = offscreen(W, H);
  const i = context2d(inside);
  i.fillStyle = '#030405';
  i.fillRect(0, 0, W, H);
  const rackUnit = 17.5 * u;
  for (const door of racks.doors) {
    const f = door.field;
    for (let y = f.y0; y < f.y1;) {
      const units = 1 + Math.floor(r() * r() * 4);
      const tall = units * rackUnit;
      const blank = r() < 0.18;
      i.fillStyle = blank ? '#050607' : r() < 0.5 ? '#0d0f12' : '#090a0d';
      i.fillRect(f.x0, y + 1.5 * u, f.x1 - f.x0, tall - 3 * u);
      if (!blank) {
        const lights = r() < 0.3 ? 0 : 1 + Math.floor(r() * 2);
        for (let k = 0; k < lights; k++) {
          const lx = f.x0 + (0.06 + r() * 0.88) * (f.x1 - f.x0);
          const ly = y + rackUnit * (0.3 + r() * 0.4);
          const colour = r() < 0.45 ? gold.hi : '#f1f3f5';
          const reach = (8 + r() * 6) * u;
          const glow = i.createRadialGradient(lx, ly, 0, lx, ly, reach);
          glow.addColorStop(0, colour);
          glow.addColorStop(0.2, colour);
          glow.addColorStop(0.42, `${colour}55`);
          glow.addColorStop(1, `${colour}00`);
          i.fillStyle = glow;
          i.fillRect(lx - reach, ly - reach, reach * 2, reach * 2);
        }
      }
      y += tall;
    }
  }

  // One staggered pair of holes, as a tile. The phrase shrinks with a narrow
  // screen while the cabinets keep their size, so the holes shrink with it
  // and never grow large beside the letters.
  const fine = clamp(W / S / 1100, 0.55, 1);
  const pitch = Math.max(4, Math.round(5.6 * u * fine));
  const rowGap = Math.round(pitch * 1.732);
  const radius = pitch * 0.27;
  const tile = (draw: (t: CanvasRenderingContext2D, x: number, y: number) => void) => {
    const canvas = offscreen(pitch, rowGap);
    const t = context2d(canvas);
    for (const [x, y] of [
      [pitch / 2, rowGap / 4],
      [0, (rowGap * 3) / 4],
      [pitch, (rowGap * 3) / 4],
    ] as const) {
      draw(t, x, y);
    }
    return canvas;
  };
  const holes = tile((t, x, y) => {
    t.fillStyle = '#000';
    t.beginPath();
    t.arc(x, y, radius, 0, Math.PI * 2);
    t.fill();
  });
  const rims = tile((t, x, y) => {
    t.lineWidth = Math.max(0.5, 0.5 * S);
    t.strokeStyle = 'rgba(255,255,255,.12)';
    t.beginPath();
    t.arc(x, y, radius + 0.4 * S, 0.1 * Math.PI, 0.65 * Math.PI);
    t.stroke();
    t.strokeStyle = 'rgba(0,0,0,.5)';
    t.beginPath();
    t.arc(x, y, radius + 0.4 * S, 1.1 * Math.PI, 1.65 * Math.PI);
    t.stroke();
  });
  const holePattern = i.createPattern(holes, 'repeat');
  const rimPattern = target.createPattern(rims, 'repeat');
  if (!holePattern || !rimPattern) throw new Error('A canvas pattern is not available.');
  i.globalCompositeOperation = 'destination-in';
  const mask = offscreen(W, H);
  const m = context2d(mask);
  m.fillStyle = holePattern;
  for (const { field: f } of racks.doors) m.fillRect(f.x0, f.y0, f.x1 - f.x0, f.y1 - f.y0);
  i.drawImage(mask, 0, 0);
  i.globalCompositeOperation = 'source-over';
  target.drawImage(inside, 0, 0);
  target.fillStyle = rimPattern;
  for (const { field: f } of racks.doors) target.fillRect(f.x0, f.y0, f.x1 - f.x0, f.y1 - f.y0);

  // The hardware stands off the doors and the wall, so it is drawn on a
  // layer of its own and casts a shadow down and away from the lamp.
  const layer = offscreen(W, H);
  const c = context2d(layer);
  const steel = (x0: number, y0: number, x1: number, y1: number, across: 'x' | 'y') => {
    const g =
      across === 'x' ? c.createLinearGradient(x0, 0, x1, 0) : c.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, '#5a5d63');
    g.addColorStop(0.3, '#a9acb2');
    g.addColorStop(0.58, '#4d5056');
    g.addColorStop(1, '#141518');
    c.fillStyle = g;
    c.fillRect(x0, y0, x1 - x0, y1 - y0);
  };

  // A swing handle on each door's right stile.
  for (const door of racks.doors) {
    const hw = 9 * u;
    const hh = 64 * u;
    const hx = door.x1 - 16.5 * u;
    const hy = (door.y0 + door.y1) / 2 - hh / 2;
    c.fillStyle = 'rgba(0,0,0,.6)';
    c.beginPath();
    c.roundRect(hx - 1.5 * u, hy + 3 * u, hw + 4 * u, hh, 3 * u);
    c.fill();
    const grip = c.createLinearGradient(hx, 0, hx + hw, 0);
    grip.addColorStop(0, '#6a6e74');
    grip.addColorStop(0.35, '#383b40');
    grip.addColorStop(1, '#131417');
    c.fillStyle = grip;
    c.beginPath();
    c.roundRect(hx, hy, hw, hh, 3 * u);
    c.fill();
    c.fillStyle = '#050506';
    c.beginPath();
    c.arc(hx + hw / 2, hy + hh * 0.2, hw * 0.24, 0, Math.PI * 2);
    c.fill();
  }

  // The cable tray: a ladder of steel on threaded rods, with bundles of
  // cable lying in it and dropping into the cabinets.
  const trayTop = racks.top - 40 * u;
  const trayBottom = racks.top - 22 * u;
  for (let x = W * 0.04; x < W; x += 260 * u) {
    c.fillStyle = '#3a3d42';
    c.fillRect(x, 0, Math.max(1, 1.6 * u), trayTop);
  }
  c.lineCap = 'round';
  for (let k = 0; k < 9; k++) {
    const y = trayBottom - (2 + k * 1.7 + r() * 1.2) * u;
    c.strokeStyle = k % 3 === 0 ? '#1d1f23' : k % 3 === 1 ? '#121316' : '#26292e';
    c.lineWidth = (2.6 + r() * 1.4) * u;
    c.beginPath();
    c.moveTo(-10, y);
    for (let x = 0; x <= W + 40; x += 120 * u) c.lineTo(x, y + (r() - 0.5) * 1.2 * u);
    c.stroke();
  }
  for (const [index, cab] of racks.cabinets.entries()) {
    if (index % 2 === 0 || cab.x1 < 0 || cab.x0 > W) continue;
    const at = cab.x0 + (cab.x1 - cab.x0) * (0.25 + r() * 0.2);
    for (let k = 0; k < 3; k++) {
      c.strokeStyle = k === 1 ? '#1b1d21' : '#101114';
      c.lineWidth = 3 * u;
      c.beginPath();
      c.moveTo(at + k * 4 * u, trayBottom - 4 * u);
      c.quadraticCurveTo(
        at + k * 4 * u + 6 * u,
        trayBottom + 6 * u,
        at + k * 4 * u + 2 * u,
        racks.top + 4 * u,
      );
      c.stroke();
    }
  }
  steel(0, trayBottom - 1, W, trayBottom + 4 * u, 'y');
  steel(0, trayTop - 4 * u, W, trayTop, 'y');

  // The lamp reaches the near end of the hardware better than the far end.
  c.globalCompositeOperation = 'source-atop';
  const falloff = c.createRadialGradient(W * 0.46, 0, W * 0.08, W * 0.46, 0, W * 0.72);
  falloff.addColorStop(0, 'rgba(0,0,0,.1)');
  falloff.addColorStop(0.6, 'rgba(0,0,0,.5)');
  falloff.addColorStop(1, 'rgba(0,0,0,.82)');
  c.fillStyle = falloff;
  c.fillRect(0, 0, W, H);
  c.globalCompositeOperation = 'source-over';

  target.save();
  target.shadowColor = 'rgba(0,0,0,.72)';
  target.shadowBlur = 9 * S;
  target.shadowOffsetX = 2 * S;
  target.shadowOffsetY = 7 * S;
  target.drawImage(layer, 0, 0);
  target.restore();

  // The status lights on each top cover make their own light.
  for (const cab of racks.cabinets) {
    for (let k = 0; k < 3; k++) {
      if (r() < 0.3) continue;
      const lx = cab.x1 - (14 + k * 7) * u;
      const ly = racks.top + 7 * u;
      const colour = k === 0 ? gold.hi : '#f1f3f5';
      const reach = 10 * u;
      const glow = target.createRadialGradient(lx, ly, 0, lx, ly, reach);
      glow.addColorStop(0, colour);
      glow.addColorStop(0.12, colour);
      glow.addColorStop(0.3, `${colour}66`);
      glow.addColorStop(1, `${colour}00`);
      target.fillStyle = glow;
      target.fillRect(lx - reach, ly - reach, reach * 2, reach * 2);
    }
  }
}

interface WallOptions {
  /** The section the wall fills, measured for its size. */
  host: HTMLElement;
  canvas: HTMLCanvasElement;
  text: string;
  paint: Paint;
  calm: boolean;
}

export interface Wall {
  /** The face's Regular has arrived, so the phrase can go on. */
  fontReady: () => void;
  /** A new phrase; `animate` sprays its new letters on. */
  setText: (text: string, animate: boolean) => void;
  /** A new can, sprayed over the old paint. */
  setPaint: (paint: Paint) => void;
  /** Writes the wall as it shows out as a PNG. */
  save: () => void;
  dispose: () => void;
}

export function mountWall(options: WallOptions): Wall {
  const { calm, host, canvas: main } = options;
  const touch = window.matchMedia('(pointer:coarse)').matches;
  const mc = context2d(main, { alpha: false });

  let alive = true;
  let text = options.text;
  let paint = options.paint;
  let gold = goldOf(host);
  let baked = false;
  let fontIn = false;
  let introDone = false;
  let onScreen = true;

  let W = 0;
  let H = 0;
  let S = 1;
  let cssW = 0;
  let cssH = 0;
  let floorY = 0;

  let base = offscreen(1, 1);
  let frontLayer = offscreen(1, 1);
  let coverLayer = offscreen(1, 1);
  let lightLayer = offscreen(1, 1);
  let inkLayer = offscreen(1, 1);
  let beforeLayer = offscreen(1, 1);
  let ink = context2d(inkLayer);
  let before = context2d(beforeLayer);
  let hazeLayer = offscreen(1, 1);
  let haze = context2d(hazeLayer);
  let lowLayer = offscreen(1, 1);
  let low = context2d(lowLayer, { willReadFrequently: true });
  const measurer = context2d(offscreen(4, 4));

  let layout: Layout | null = null;
  /** The start time of every letter still going on. */
  const active = new Map<number, number>();
  let raf = 0;
  let bakeRaf = 0;

  // ── laying a phrase out on the doors ──────────────────────────────────────
  const wordBox = () => {
    const phone = cssW <= PHONE;
    const left = cssW * (phone ? 0.035 : 0.05);
    const floor = floorY / S;
    const top = phone ? 178 : Math.max(84, cssH * 0.1);
    const bottom = phone ? Math.min(floor - 172, cssH * 0.72) : floor - 92;
    return {
      x: left * S,
      y: top * S,
      w: (cssW - left * 2) * S,
      h: Math.max(80, bottom - top) * S,
      tilt: phone ? -0.058 : -0.04,
    };
  };

  const placeText = (c: CanvasRenderingContext2D, l: Layout, scale: number, shiftX = 0): void => {
    const e = l.cx - l.cx * l.cos + l.cy * l.sin;
    const f = l.cy - l.cx * l.sin - l.cy * l.cos;
    c.setTransform(
      l.cos * scale,
      l.sin * scale,
      -l.sin * scale,
      l.cos * scale,
      e * scale + shiftX,
      f * scale,
    );
  };

  /** Each line's text up to letter `upto`, with the context's font set for that line. */
  const eachLine = (
    c: CanvasRenderingContext2D,
    l: Layout,
    upto: number,
    draw: (line: Line, text: string) => void,
  ): void => {
    for (const line of l.lines) {
      let last = -1;
      line.map.forEach((letter, at) => {
        if (letter >= 0 && letter < upto) last = at;
      });
      if (last < 0) continue;
      setType(c, line.size);
      draw(line, line.chars.slice(0, last + 1).join(''));
    }
  };

  const dripDuration = (d: Drip, size: number): number => 340 + 1050 * Math.min(1, d.len / size);

  const computeLayout = (value: string): Layout => {
    const box = wordBox();
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    const cos = Math.cos(box.tilt);
    const sin = Math.sin(box.tilt);
    const clean = value.replace(/\s+/g, ' ').trim();
    const empty: Layout = { key: clean, size: 0, lines: [], letters: [], cos, sin, cx, cy };
    if (!clean) return empty;

    const leading = 1;
    const fit = fitStack(measurer, clean, box.w, box.h, { maxLines: 3, leading });
    const lines: Line[] = [];
    const letters: Letter[] = [];
    const block = fit.reduce((sum, line) => sum + line.size * leading, 0);
    let top = cy - block / 2;
    let counter = 0;
    fit.forEach((fitted, lineIndex) => {
      const chars = Array.from(fitted.text);
      // Later lines sit a little off the first, as they do when a person sprays them.
      const room = Math.max(0, box.w - fitted.width);
      const stagger =
        fit.length > 1 ? (lineIndex % 2 ? 0.2 : -0.14) * Math.min(room, fitted.size) : 0;
      const x = cx - fitted.width / 2 + stagger;
      const y = top + fitted.size * 0.84;
      top += fitted.size * leading;
      const map = chars.map((ch) => (ch === ' ' ? -1 : counter++));
      lines.push({ chars, map, x, y, size: fitted.size });
    });
    const largest = Math.max(...fit.map((line) => line.size));

    const l: Layout = { key: clean, size: largest, lines, letters, cos, sin, cx, cy };
    const toWorldX = (tx: number, ty: number): number => cx + (tx - cx) * cos - (ty - cy) * sin;
    const toWorldY = (tx: number, ty: number): number => cy + (tx - cx) * sin + (ty - cy) * cos;

    // A small copy of the phrase with its blur, read back for placing marks.
    const lw = lowLayer.width;
    const lh = lowLayer.height;
    low.setTransform(1, 0, 0, 1, 0, 0);
    low.clearRect(0, 0, lw, lh);
    placeText(low, l, LOW);
    low.fillStyle = '#000';
    low.shadowColor = '#000';
    eachLine(low, l, Infinity, (line, v) => {
      low.shadowBlur = Math.max(1, line.size * 0.1 * LOW);
      low.fillText(v, line.x, line.y);
    });
    low.shadowBlur = 0;
    const field = low.getImageData(0, 0, lw, lh).data;
    const fieldAt = (x: number, y: number): number => {
      const px = Math.round(x * LOW);
      const py = Math.round(y * LOW);
      if (px < 0 || py < 0 || px >= lw || py >= lh) return 0;
      return field[(py * lw + px) * 4 + 3]!;
    };

    const floorStop = floorY - 3 * S;
    const lift = S;

    lines.forEach((line) => {
      const size = line.size;
      const rise = size * 0.96;
      const fall = size * 0.34;
      const reach = size * SPECKLE_REACH;
      setType(measurer, size);
      line.map.forEach((letterIndex, at) => {
        if (letterIndex < 0) return;
        const ch = line.chars[at] ?? '';
        const x0 = line.x + measurer.measureText(line.chars.slice(0, at).join('')).width;
        const x1 = line.x + measurer.measureText(line.chars.slice(0, at + 1).join('')).width;
        const seed = seedOf(letterIndex, ch.codePointAt(0) ?? 0, 31);

        // ── speckle ──
        const dotRand = rand(seed);
        const spanX = x1 - x0 + reach * 2;
        const spanY = rise + fall + reach * 2;
        const tries = clamp(((spanX * spanY) / (S * S)) * 0.05, 60, 2400) | 0;
        const dots: number[] = [];
        const drops: number[] = [];
        for (let i = 0; i < tries; i++) {
          const tx = x0 - reach + dotRand() * spanX;
          const ty = line.y - rise - reach + dotRand() * spanY;
          const wx = toWorldX(tx, ty);
          const wy = toWorldY(tx, ty);
          const a = fieldAt(wx, wy) / 255;
          const pick = dotRand();
          const side = (0.55 + Math.pow(dotRand(), 3) * 1.5) * lift;
          if (a > 0.88 || a <= 0) {
            if (a <= 0 && pick < 0.012) dots.push(wx, wy, side);
            continue;
          }
          if (pick < Math.pow(a, 1.15) * 1.1) dots.push(wx, wy, side);
          else if (pick > 0.992) drops.push(wx, wy, (1.1 + dotRand() * 2.2) * lift);
        }

        // ── drips, from the columns that carry the most paint ──
        const dripRand = rand(seedOf(seed, 77));
        const amount = dripRand();
        const wanted =
          size < 44 * S
            ? amount < 0.7
              ? 0
              : 1
            : amount < 0.34
              ? 0
              : amount < 0.74
                ? 1
                : amount < 0.94
                  ? 2
                  : 3;
        const candidates: { x: number; y: number; run: number; luck: number }[] = [];
        for (let c = 0; c < 7; c++) {
          const tx = x0 + (x1 - x0) * (0.06 + dripRand() * 0.88);
          const wx = toWorldX(tx, line.y);
          const scanTop = toWorldY(tx, line.y - rise);
          let wy = toWorldY(tx, line.y + fall);
          while (wy > scanTop && fieldAt(wx, wy) < 190) wy -= 1 / LOW;
          let run = 0;
          let up = wy;
          while (up > scanTop && fieldAt(wx, up) >= 190) {
            up -= 1 / LOW;
            run += 1 / LOW;
          }
          if (run > 0) candidates.push({ x: wx, y: wy, run, luck: dripRand() });
        }
        candidates.sort((a, b) => b.run * (0.5 + b.luck) - a.run * (0.5 + a.luck));
        const drips: Drip[] = [];
        for (const c of candidates) {
          if (drips.length >= wanted) break;
          if (drips.some((d) => Math.abs(d.x - c.x) < size * 0.06)) continue;
          const longest = floorStop - c.y;
          if (longest < size * 0.06) continue;
          const pull = dripRand();
          const len = Math.min(
            longest,
            size * (0.07 + 0.8 * Math.pow(pull, 3.2)) * (0.72 + Math.min(1, c.run / (size * 0.5))),
          );
          drips.push({
            x: c.x,
            y: c.y - lift * 2,
            len,
            w: Math.max(1.6 * S, size * (0.0105 + 0.0125 * dripRand())),
            bend: (dripRand() - 0.5) * 5 * S,
          });
        }

        // ── the can's path across the letter ──
        const pad = size * 0.14;
        const wx0 = Math.min(toWorldX(x0 - pad, line.y + fall), toWorldX(x0 - pad, line.y - rise));
        const wx1 = Math.max(
          toWorldX(x1 + pad * 1.8, line.y + fall),
          toWorldX(x1 + pad * 1.8, line.y - rise),
        );
        const wy0 = Math.min(toWorldY(x0 - pad, line.y - rise), toWorldY(x1 + pad, line.y - rise));
        const wy1 = Math.max(toWorldY(x0 - pad, line.y + fall), toWorldY(x1 + pad, line.y + fall));
        const radius = size * 0.2;
        const cols = Math.max(1, Math.ceil((wx1 - wx0) / (radius * 1.25)));
        const rows = Math.max(2, Math.ceil((wy1 - wy0) / (radius * 1.25)));
        const passes = new Float32Array(cols * rows * 3);
        const passRand = rand(seedOf(seed, 5));
        for (let ry = 0; ry < rows; ry++) {
          for (let rx = 0; rx < cols; rx++) {
            const col = ry % 2 ? cols - 1 - rx : rx;
            const k = (ry * cols + rx) * 3;
            passes[k] =
              wx0 + ((col + 0.5) / cols) * (wx1 - wx0) + (passRand() - 0.5) * radius * 0.5;
            passes[k + 1] =
              wy0 + ((ry + 0.5) / rows) * (wy1 - wy0) + (passRand() - 0.5) * radius * 0.5;
            passes[k + 2] = radius * (0.82 + passRand() * 0.4);
          }
        }
        let ends = SPRAY_MS;
        for (const d of drips) ends = Math.max(ends, SPRAY_MS * 0.6 + dripDuration(d, size));

        letters[letterIndex] = {
          index: letterIndex,
          size,
          dots: Float32Array.from(dots),
          drops: Float32Array.from(drops),
          drips,
          passes,
          box: { x: wx0, y: wy0, w: wx1 - wx0, h: wy1 - wy0 },
          ends,
        };
      });
    });
    return l;
  };

  // ── paint ─────────────────────────────────────────────────────────────────
  const drawDrip = (c: CanvasRenderingContext2D, d: Drip, colour: string): void => {
    const w = d.w;
    const bottom = d.y + d.len;
    const tail = d.x + d.bend;
    c.fillStyle = colour;
    c.beginPath();
    c.moveTo(d.x - w * 1.5, d.y - w * 1.4);
    c.quadraticCurveTo(
      d.x - w * 0.55,
      d.y + w * 0.8,
      d.x - w * 0.5 + d.bend * 0.4,
      d.y + d.len * 0.46,
    );
    c.quadraticCurveTo(
      d.x - w * 0.5 - d.bend * 0.5,
      d.y + d.len * 0.72,
      tail - w * 0.4,
      bottom - w * 1.5,
    );
    c.quadraticCurveTo(tail - w * 0.95, bottom - w * 0.9, tail - w * 0.86, bottom - w * 0.3);
    c.arc(tail, bottom - w * 0.3, w * 0.86, Math.PI, 0, true);
    c.quadraticCurveTo(tail + w * 0.95, bottom - w * 0.9, tail + w * 0.4, bottom - w * 1.5);
    c.quadraticCurveTo(
      d.x + w * 0.5 - d.bend * 0.5,
      d.y + d.len * 0.72,
      d.x + w * 0.5 + d.bend * 0.4,
      d.y + d.len * 0.46,
    );
    c.quadraticCurveTo(d.x + w * 0.55, d.y + w * 0.8, d.x + w * 1.5, d.y - w * 1.4);
    c.closePath();
    c.fill();
  };

  /** Wet paint catches the lamp along one side of a drip. */
  const drawDripShine = (c: CanvasRenderingContext2D, d: Drip): void => {
    const w = d.w;
    c.strokeStyle = 'rgba(255,255,255,.32)';
    c.lineWidth = Math.max(0.6, w * 0.28);
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(d.x - w * 0.2, d.y + w);
    c.quadraticCurveTo(
      d.x - w * 0.2 - d.bend * 0.5,
      d.y + d.len * 0.72,
      d.x + d.bend - w * 0.26,
      d.y + d.len - w * 0.8,
    );
    c.stroke();
  };

  const renderInk = (t: CanvasRenderingContext2D, upto: number): void => {
    t.setTransform(1, 0, 0, 1, 0, 0);
    t.globalCompositeOperation = 'source-over';
    t.globalAlpha = 1;
    t.shadowBlur = 0;
    t.clearRect(0, 0, W, H);
    const l = layout;
    if (!l || !l.letters.length || upto <= 0) return;
    const colour = FLAT[paint];
    const under = UNDER[paint];

    // The far haze, blurred small and scaled up.
    const hw = hazeLayer.width;
    const hh = hazeLayer.height;
    haze.setTransform(1, 0, 0, 1, 0, 0);
    haze.clearRect(0, 0, hw, hh);
    placeText(haze, l, HAZE, -hw * 2);
    const mist = under ?? colour;
    haze.fillStyle = mist;
    haze.shadowColor = mist;
    haze.shadowOffsetX = hw * 2;
    eachLine(haze, l, upto, (line, v) => {
      haze.shadowBlur = Math.max(1, line.size * 0.016 * HAZE);
      haze.globalAlpha = under ? 0.4 : 0.9;
      haze.fillText(v, line.x, line.y);
      haze.shadowBlur = line.size * 0.085 * HAZE;
      haze.globalAlpha = under ? 0.22 : 0.5;
      haze.fillText(v, line.x, line.y);
      haze.shadowBlur = line.size * 0.2 * HAZE;
      haze.globalAlpha = under ? 0.12 : 0.28;
      haze.fillText(v, line.x, line.y);
    });
    haze.globalAlpha = 1;
    haze.shadowBlur = 0;
    haze.shadowOffsetX = 0;
    t.imageSmoothingEnabled = true;
    t.drawImage(hazeLayer, 0, 0, W, H);

    // The letters, with the soft edge a can leaves.
    placeText(t, l, 1);
    t.fillStyle = colour;
    t.lineJoin = 'round';
    eachLine(t, l, upto, (line, v) => {
      if (under) {
        t.strokeStyle = under;
        t.lineWidth = line.size * 0.03;
        t.strokeText(v, line.x, line.y);
      }
      t.fillText(v, line.x, line.y);
      // A fat cap lays a little more than the outline, which keeps hairlines on the steel.
      t.strokeStyle = colour;
      t.lineWidth = line.size * 0.0065;
      t.strokeText(v, line.x, line.y);
    });

    // Speckle.
    t.setTransform(1, 0, 0, 1, 0, 0);
    t.fillStyle = colour;
    for (const letter of l.letters) {
      if (!letter || letter.index >= upto) continue;
      const dots = letter.dots;
      for (let i = 0; i < dots.length; i += 3) {
        const side = dots[i + 2]!;
        t.fillRect(dots[i]!, dots[i + 1]!, side, side);
      }
      const drops = letter.drops;
      if (drops.length) {
        t.beginPath();
        for (let i = 0; i < drops.length; i += 3) {
          const x = drops[i]!;
          const y = drops[i + 1]!;
          const r = drops[i + 2]!;
          t.moveTo(x + r, y);
          t.arc(x, y, r, 0, Math.PI * 2);
        }
        t.fill();
      }
    }

    // The steel takes the paint unevenly.
    t.globalCompositeOperation = 'destination-in';
    t.drawImage(coverLayer, 0, 0);
    t.globalCompositeOperation = 'source-over';

    // Drips are thick enough to bridge the gaps.
    for (const letter of l.letters) {
      if (!letter || letter.index >= upto) continue;
      for (const d of letter.drips) drawDrip(t, d, colour);
    }

    // Gold runs from the mark's light end at each line's cap height to its
    // deep end at the baseline, and the drips below keep the deep end.
    if (paint === 'gold') {
      t.globalCompositeOperation = 'source-atop';
      placeText(t, l, 1);
      l.lines.forEach((line, i) => {
        const prev = l.lines[i - 1];
        const from = prev ? prev.y + prev.size * 0.3 : -H * 3;
        const to = i < l.lines.length - 1 ? line.y + line.size * 0.3 : H * 4;
        t.fillStyle = goldFill(t, gold, line.y - line.size * 0.8, line.y);
        t.fillRect(-W * 3, from, W * 7, to - from);
      });
      t.setTransform(1, 0, 0, 1, 0, 0);
      t.globalCompositeOperation = 'source-over';
    }
    for (const letter of l.letters) {
      if (!letter || letter.index >= upto) continue;
      for (const d of letter.drips) drawDripShine(t, d);
    }

    // The same lamp that lights the steel lights the paint.
    t.globalCompositeOperation = 'source-atop';
    t.drawImage(lightLayer, 0, 0);
    t.globalCompositeOperation = 'source-over';
  };

  const emptyWall = (): void => {
    mc.drawImage(base, 0, 0);
    mc.drawImage(frontLayer, 0, 0);
  };

  const present = (): void => {
    if (!baked) return;
    mc.setTransform(1, 0, 0, 1, 0, 0);
    mc.drawImage(base, 0, 0);
    mc.drawImage(inkLayer, 0, 0);
    mc.drawImage(frontLayer, 0, 0);
  };

  // ── the can going over new letters ────────────────────────────────────────
  const addShape = (letter: Letter, elapsed: number): void => {
    if (elapsed <= 0) return;
    const b = letter.box;
    const t = elapsed / SPRAY_MS;
    if (t >= 1) {
      mc.rect(b.x, b.y, b.w, b.h);
    } else {
      const count = letter.passes.length / 3;
      const shown = Math.ceil(t * count);
      for (let i = 0; i < shown; i++) {
        const x = letter.passes[i * 3]!;
        const y = letter.passes[i * 3 + 1]!;
        const r = letter.passes[i * 3 + 2]!;
        mc.moveTo(x + r, y);
        mc.arc(x, y, r, 0, Math.PI * 2);
      }
    }
    for (const d of letter.drips) {
      const run = clamp((elapsed - SPRAY_MS * 0.6) / dripDuration(d, letter.size), 0, 1);
      if (run <= 0) continue;
      const eased = 1 - (1 - run) * (1 - run);
      mc.rect(d.x - d.w * 2.4, d.y - d.w * 1.5, d.w * 4.8, (d.len + d.w * 2.4) * eased + d.w * 1.5);
    }
  };

  const tick = (now: number): void => {
    raf = 0;
    const l = layout;
    if (!l || !active.size) {
      present();
      return;
    }
    let running = false;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const [index, start] of active) {
      const letter = l.letters[index];
      if (!letter) continue;
      if (now - start < letter.ends) running = true;
      const b = letter.box;
      x0 = Math.min(x0, b.x);
      y0 = Math.min(y0, b.y);
      x1 = Math.max(x1, b.x + b.w);
      y1 = Math.max(y1, b.y + b.h);
      for (const d of letter.drips) y1 = Math.max(y1, d.y + d.len + d.w * 2);
    }
    // Everything around the letters still changing is repainted, and nothing else.
    const margin = l.size * 0.4;
    const dirtyX = Math.max(0, Math.floor(x0 - margin));
    const dirtyY = Math.max(0, Math.floor(y0 - margin));
    const dirtyW = Math.min(W - dirtyX, Math.ceil(x1 - dirtyX + margin));
    const dirtyH = Math.min(H - dirtyY, Math.ceil(y1 - dirtyY + margin));
    if (dirtyW > 0 && dirtyH > 0) {
      const blit = (source: HTMLCanvasElement): void =>
        mc.drawImage(source, dirtyX, dirtyY, dirtyW, dirtyH, dirtyX, dirtyY, dirtyW, dirtyH);
      mc.setTransform(1, 0, 0, 1, 0, 0);
      blit(base);
      blit(beforeLayer);
      mc.save();
      mc.beginPath();
      for (const [index, start] of active) {
        const letter = l.letters[index];
        if (letter) addShape(letter, now - start);
      }
      mc.clip();
      blit(base);
      blit(inkLayer);
      mc.restore();
      blit(frontLayer);
    }
    if (running) {
      raf = requestAnimationFrame(tick);
    } else {
      active.clear();
      present();
    }
  };

  const wake = (): void => {
    if (!raf) raf = requestAnimationFrame(tick);
  };

  const firstActive = (): number => Math.min(...active.keys());

  /** The number of letters two strings share from their start, ignoring spaces. */
  const sharedLetters = (a: string, b: string): number => {
    const left = Array.from(a.replace(/\s+/g, ''));
    const right = Array.from(b.replace(/\s+/g, ''));
    let i = 0;
    while (i < left.length && i < right.length && left[i] === right[i]) i++;
    return i;
  };

  const stopAll = (): void => {
    active.clear();
    cancelAnimationFrame(raf);
    raf = 0;
  };

  const repaint = (value: string, animate: boolean): void => {
    const previous = layout?.key ?? '';
    layout = computeLayout(value);
    if (!baked || !fontIn) return;
    const count = layout.letters.length;
    if (calm || !animate || !onScreen) {
      stopAll();
      renderInk(ink, Infinity);
      present();
      return;
    }
    const shared = sharedLetters(previous, layout.key);
    for (const index of [...active.keys()]) {
      if (index >= count) active.delete(index);
    }
    const now = performance.now();
    for (let i = shared; i < count; i++) {
      if (!active.has(i)) active.set(i, now + (i - shared) * 30);
    }
    const started = performance.now();
    renderInk(ink, Infinity);
    // A slow machine gets the final picture at once, so typing never queues up
    // behind the animation.
    if (performance.now() - started > SLOW_RENDER_MS) active.clear();
    if (!active.size) {
      stopAll();
      present();
      return;
    }
    renderInk(before, firstActive());
    wake();
  };

  /** Every letter goes on in order, over whatever `before` already holds. */
  const sprayWhole = (gap: number): void => {
    const l = layout;
    if (!l) return;
    active.clear();
    const now = performance.now();
    l.letters.forEach((letter) => active.set(letter.index, now + letter.index * gap));
    wake();
  };

  const startIntro = (): void => {
    if (introDone || !baked || !fontIn) return;
    introDone = true;
    layout = computeLayout(text);
    renderInk(ink, Infinity);
    if (calm || !onScreen) {
      present();
      return;
    }
    before.setTransform(1, 0, 0, 1, 0, 0);
    before.clearRect(0, 0, W, H);
    emptyWall();
    sprayWhole(INTRO_GAP_MS);
  };

  // ── baking ────────────────────────────────────────────────────────────────
  const beginBake = (): void => {
    cancelAnimationFrame(bakeRaf);
    cssW = host.clientWidth;
    cssH = host.clientHeight;
    if (!cssW || !cssH) return;
    gold = goldOf(host);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cap = touch ? MAX_PIXELS_TOUCH : MAX_PIXELS;
    S = Math.min(dpr, Math.sqrt(cap / (cssW * cssH)));
    const nextW = Math.round(cssW * S);
    const nextH = Math.round(cssH * S);
    const floorCss = clamp(cssH * 0.115, 76, 124);
    const nextFloor = Math.round((cssH - floorCss) * S);
    const racks = placeRacks(nextW, nextH, S, nextFloor);

    const c = context2d(offscreen(1, 1));
    const out = {
      base: c.createImageData(nextW, nextH),
      cover: c.createImageData(nextW, nextH),
      light: c.createImageData(nextW, nextH),
    };
    const job = bakeRacks(nextW, nextH, S, racks, out);
    const finish = (): void => {
      W = nextW;
      H = nextH;
      floorY = nextFloor;
      main.width = W;
      main.height = H;
      base = offscreen(W, H);
      const bc = context2d(base);
      bc.putImageData(out.base, 0, 0);
      wearDoors(bc, racks, S);
      frontLayer = offscreen(W, H);
      drawFront(context2d(frontLayer), W, H, S, racks, gold);
      coverLayer = offscreen(W, H);
      context2d(coverLayer).putImageData(out.cover, 0, 0);
      lightLayer = offscreen(W, H);
      context2d(lightLayer).putImageData(out.light, 0, 0);
      inkLayer = offscreen(W, H);
      ink = context2d(inkLayer);
      beforeLayer = offscreen(W, H);
      before = context2d(beforeLayer);
      hazeLayer = offscreen(W * HAZE, H * HAZE);
      haze = context2d(hazeLayer);
      lowLayer = offscreen(W * LOW, H * LOW);
      low = context2d(lowLayer, { willReadFrequently: true });
      baked = true;
      main.dataset.baked = '';
      emptyWall();
      if (!fontIn) return;
      if (!introDone) startIntro();
      else repaint(text, false);
    };
    const step = (): void => {
      bakeRaf = 0;
      if (!alive) return;
      const until = performance.now() + 9;
      while (performance.now() < until) {
        if (job.next().done) {
          finish();
          return;
        }
      }
      bakeRaf = requestAnimationFrame(step);
    };
    bakeRaf = requestAnimationFrame(step);
  };

  let resizeTimer = 0;
  const resize = new ResizeObserver(() => {
    const width = host.clientWidth;
    const height = host.clientHeight;
    if (!width || !height) return;
    // A phone's address bar moving is not worth a new wall.
    if (cssW && width === cssW && Math.abs(height - cssH) < 110) return;
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(beginBake, cssW ? 180 : 0);
  });
  resize.observe(host);

  const seen = new IntersectionObserver(
    (entries) => {
      onScreen = entries.some((entry) => entry.isIntersecting);
      if (!onScreen && active.size) {
        stopAll();
        present();
      }
    },
    { threshold: 0.02 },
  );
  seen.observe(host);

  return {
    fontReady: () => {
      fontIn = true;
      startIntro();
    },
    setText: (value, animate) => {
      if (value === text) return;
      text = value;
      repaint(text, animate);
    },
    setPaint: (next) => {
      if (next === paint) return;
      paint = next;
      if (!baked || !fontIn) return;
      // The old colour stays on the wall until the new one has passed over it.
      [inkLayer, beforeLayer] = [beforeLayer, inkLayer];
      [ink, before] = [before, ink];
      renderInk(ink, Infinity);
      if (calm || !onScreen) {
        stopAll();
        present();
        return;
      }
      sprayWhole(RESPRAY_GAP_MS);
    },
    save: () => {
      if (!baked) return;
      stopAll();
      if (fontIn) renderInk(ink, Infinity);
      present();
      main.toBlob((blob) => {
        if (blob) download(blob, 'hearthscale-rebellion-wall.png');
      }, 'image/png');
    },
    dispose: () => {
      alive = false;
      window.clearTimeout(resizeTimer);
      cancelAnimationFrame(raf);
      cancelAnimationFrame(bakeRaf);
      resize.disconnect();
      seen.disconnect();
      for (const canvas of [
        base,
        frontLayer,
        coverLayer,
        lightLayer,
        inkLayer,
        beforeLayer,
        hazeLayer,
        lowLayer,
      ]) {
        canvas.width = 0;
        canvas.height = 0;
      }
    },
  };
}
