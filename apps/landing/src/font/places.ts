/* The phrase out in the world, after the tester: a wheat-paste poster on
   concrete, a stencil on a server rack door, paint marker on a roller
   shutter and a die-cut sticker, each drawn on a canvas of its own.

   A surface bakes its material once per size, and only when it first comes
   near the screen. After that a change of phrase repaints from the baked
   layers, and only while the surface is near the screen; otherwise it waits
   until it is. */

import {
  SOFT,
  SOFT_MASK,
  TILE,
  TILE_MASK,
  clamp,
  context2d,
  fitPhrase,
  fitStack,
  goldFill,
  goldOf,
  offscreen,
  rand,
  setType,
  smoothstep,
  tiles,
  writeLight,
  type Fit,
  type Gold,
  type Rand,
} from './paint.ts';

const MAX_PIXELS = 1_800_000;

/** A canvas on the page and its size in pixels. */
interface Stage {
  canvas: HTMLCanvasElement;
  c: CanvasRenderingContext2D;
  W: number;
  H: number;
  S: number;
}

interface Material {
  bake: (s: Stage, gold: Gold) => void;
  paint: (s: Stage, text: string, gold: Gold) => void;
}

interface Surface extends Material {
  stage: Stage;
  baked: boolean;
  dirty: boolean;
  visible: boolean;
}

// ── shared drawing ──────────────────────────────────────────────────────────

/** A hand-torn outline around a rectangle, as points: a slow wander with a little grit. */
function tornRect(
  r: Rand,
  x: number,
  y: number,
  w: number,
  h: number,
  S: number,
): [number, number][] {
  const points: [number, number][] = [];
  const side = (ax: number, ay: number, bx: number, by: number): void => {
    const len = Math.hypot(bx - ax, by - ay);
    const n = Math.max(4, Math.round(len / (5 * S)));
    const nx = (by - ay) / len;
    const ny = -(bx - ax) / len;
    const slow = 2 + r() * 3;
    const quick = 9 + r() * 8;
    const phaseA = r() * Math.PI * 2;
    const phaseB = r() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const off =
        (Math.sin(t * slow * Math.PI * 2 + phaseA) * 5 +
          Math.sin(t * quick * Math.PI * 2 + phaseB) * 2 +
          (r() - 0.5) * 2.4) *
        S;
      points.push([ax + (bx - ax) * t + nx * off, ay + (by - ay) * t + ny * off]);
    }
  };
  side(x, y, x + w, y);
  side(x + w, y, x + w, y + h);
  side(x + w, y + h, x, y + h);
  side(x, y + h, x, y);
  return points;
}

function trace(c: CanvasRenderingContext2D | Path2D, points: readonly [number, number][]): void {
  points.forEach(([x, y], i) => {
    if (i === 0) c.moveTo(x, y);
    else c.lineTo(x, y);
  });
  c.closePath();
}

/** A phrase's lines centred on a point, in whatever transform is current. */
function drawCentred(
  c: CanvasRenderingContext2D,
  fit: Fit,
  cx: number,
  cy: number,
  stroke = false,
) {
  setType(c, fit.size);
  const block = fit.lines.length * fit.size * fit.leading;
  fit.lines.forEach((line, i) => {
    const y = cy - block / 2 + fit.size * (0.84 + i * fit.leading);
    if (stroke) c.strokeText(line.text, cx - line.width / 2, y);
    else c.fillText(line.text, cx - line.width / 2, y);
  });
}

/** Each line of a centred phrase filled with the mark's gold, from its cap
 *  height down to its baseline. */
function fillGold(c: CanvasRenderingContext2D, fit: Fit, cx: number, cy: number, gold: Gold) {
  setType(c, fit.size);
  const block = fit.lines.length * fit.size * fit.leading;
  fit.lines.forEach((line, i) => {
    const y = cy - block / 2 + fit.size * (0.84 + i * fit.leading);
    c.fillStyle = goldFill(c, gold, y - fit.size * 0.8, y);
    c.fillText(line.text, cx - line.width / 2, y);
  });
}

// ── wheat paste on concrete ─────────────────────────────────────────────────

function poster(): Material {
  let back = offscreen(1, 1);
  let wrinkles = offscreen(1, 1);
  let work = offscreen(1, 1);
  let sheet = new Path2D();
  let flap: [number, number][] = [];
  let box = { x: 0, y: 0, w: 0, h: 0 };

  const bake = (s: Stage, gold: Gold): void => {
    const { W, H, S } = s;
    const { fbm, soft, white } = tiles();
    const r = rand(4411);
    const M = TILE_MASK;
    const SM = SOFT_MASK;

    // Board-marked concrete, per pixel at half size.
    const w2 = Math.ceil(W / 2);
    const h2 = Math.ceil(H / 2);
    const half = offscreen(w2, h2);
    const hc = context2d(half);
    const image = hc.createImageData(w2, h2);
    const seamEvery = Math.round(h2 / 3.3);
    const holeX = w2 / 4.2;
    const holeY = seamEvery;
    const holeR = 8 * S;
    for (let y = 0; y < h2; y++) {
      const seam = Math.abs((y % seamEvery) - 2);
      for (let x = 0; x < w2; x++) {
        const i = (y * w2 + x) * 4;
        const nA = fbm[(y & M) * TILE + (x & M)]!;
        const nB = fbm[((y * 3) & M) * TILE + ((x * 3) & M)]!;
        const stain = soft[((y >> 1) & SM) * SOFT + ((x >> 1) & SM)]!;
        const run = soft[((y >> 3) & SM) * SOFT + (x & SM)]!;
        const grain = white[(y & M) * TILE + (x & M)]!;
        let v = 86 + (nA - 0.5) * 34 + (nB - 0.5) * 26 + (stain - 0.5) * 44;
        v *= 1 - 0.34 * smoothstep(0.56, 0.84, run);
        if (seam < 2) v *= 0.62 + seam * 0.14;
        if (nB < 0.2) v *= 0.7;
        if (grain < 0.02) v *= 0.8;
        // Round tie holes left by the formwork.
        const hx = ((x + holeX / 2) % holeX) - holeX / 2;
        const hy = ((y + holeY / 2) % holeY) - holeY / 2;
        const hole = Math.hypot(hx, hy) / holeR;
        if (hole < 1) v *= 0.22 + 0.5 * hole * hole;
        else if (hole < 1.25) v *= 1.14;
        const fx = (x - w2 * 0.74) / (w2 * 0.66);
        const fy = (y + h2 * 0.1) / (h2 * 0.92);
        const lamp = 1 / (1 + fx * fx + fy * fy);
        const lit = 0.1 + 1.26 * lamp * lamp;
        image.data[i] = v * lit * 0.98;
        image.data[i + 1] = v * lit;
        image.data[i + 2] = v * lit * 1.05;
        image.data[i + 3] = 255;
      }
    }
    hc.putImageData(image, 0, 0);

    back = offscreen(W, H);
    const c = context2d(back);
    c.imageSmoothingEnabled = true;
    c.drawImage(half, 0, 0, W, H);

    // Wrinkles and bubbles left by the paste, as light to lay over the paper.
    const wl = offscreen(w2, h2);
    const wc = context2d(wl);
    const wimage = wc.createImageData(w2, h2);
    const height = new Float32Array(w2 * h2);
    const creases: {
      ax: number;
      ay: number;
      bx: number;
      by: number;
      wide: number;
      deep: number;
    }[] = [];
    for (let i = 0; i < 9; i++) {
      const ax = r() * w2;
      const ay = r() * h2;
      const angle = r() * Math.PI;
      const len = (0.2 + r() * 0.5) * w2;
      creases.push({
        ax,
        ay,
        bx: ax + Math.cos(angle) * len,
        by: ay + Math.sin(angle) * len,
        wide: (1.4 + r() * 2.8) * S,
        deep: 0.1 + r() * 0.26,
      });
    }
    for (let y = 0; y < h2; y++) {
      for (let x = 0; x < w2; x++) {
        // Long soft bubbles, and a few thin puckers where the paste dried unevenly.
        const nA = fbm[((y >> 1) & M) * TILE + ((x >> 1) & M)]!;
        const nB = fbm[(((y >> 2) + 90) & M) * TILE + (((x + y) >> 1) & M)]!;
        const pucker = 1 - Math.abs(2 * nB - 1);
        let v = nA * 1.5 + Math.pow(pucker, 14) * 0.26;
        for (const k of creases) {
          const dx = k.bx - k.ax;
          const dy = k.by - k.ay;
          const t = clamp(((x - k.ax) * dx + (y - k.ay) * dy) / (dx * dx + dy * dy), 0, 1);
          const dist = Math.hypot(x - (k.ax + dx * t), y - (k.ay + dy * t));
          if (dist < k.wide * 4) v += k.deep * Math.exp(-(dist * dist) / (k.wide * k.wide));
        }
        height[y * w2 + x] = v;
      }
    }
    for (let y = 1; y < h2 - 1; y++) {
      for (let x = 1; x < w2 - 1; x++) {
        const i = y * w2 + x;
        const dx = height[i - 1]! - height[i + 1]!;
        const dy = height[i - w2]! - height[i + w2]!;
        // Lit from the top right, the side the lamp is on.
        const shade = -dx * 0.8 + dy * 1.0;
        const stain = soft[((y >> 1) & SM) * SOFT + ((x >> 1) & SM)]!;
        const fx = (x - w2 * 0.74) / (w2 * 0.8);
        const fy = (y + h2 * 0.1) / (h2 * 1.1);
        const lamp = 1 / (1 + fx * fx + fy * fy);
        writeLight(
          wimage.data,
          i,
          (0.44 + 0.82 * lamp) * (0.92 + stain * 0.12) * (1 + shade * 0.85),
        );
      }
    }
    wc.putImageData(wimage, 0, 0);
    wrinkles = wl;

    // Older posters underneath, cut back by weather and hands.
    const olds = [
      {
        x: 0.01,
        y: 0.02,
        w: 0.3,
        h: 0.5,
        rot: 0.04,
        paper: '#aeb0ae',
        ink: '#26272b',
        text: 'Your models',
      },
      {
        x: 0.4,
        y: 0.0,
        w: 0.34,
        h: 0.42,
        rot: -0.03,
        paper: '#232529',
        ink: '#8f9195',
        text: 'Hearthscale',
      },
      {
        x: 0.0,
        y: 0.52,
        w: 0.26,
        h: 0.48,
        rot: -0.05,
        paper: gold.lo,
        ink: '#0a0b0e',
        text: 'Your files',
      },
      {
        x: 0.56,
        y: 0.44,
        w: 0.3,
        h: 0.54,
        rot: 0.03,
        paper: '#c9cac6',
        ink: '#1a1b1f',
        text: 'Yours.',
      },
      {
        x: 0.22,
        y: 0.74,
        w: 0.34,
        h: 0.28,
        rot: 0.02,
        paper: '#3a3c41',
        ink: '#c2c4c8',
        text: 'Own your',
      },
      {
        x: 0.8,
        y: 0.62,
        w: 0.22,
        h: 0.4,
        rot: -0.04,
        paper: '#17181c',
        ink: '#b9bbbf',
        text: 'On your devices',
      },
    ];
    const layer = offscreen(W, H);
    const lc = context2d(layer);
    for (const old of olds) {
      const ow = old.w * W;
      const oh = old.h * H;
      lc.save();
      lc.translate(old.x * W + ow / 2, old.y * H + oh / 2);
      lc.rotate(old.rot);
      lc.translate(-ow / 2, -oh / 2);
      const outline = tornRect(r, 0, 0, ow, oh, S);
      const face = outline.map(([px, py]): [number, number] => [
        px + (px < ow / 2 ? 1.8 : -1.8) * S + (r() - 0.5) * 1.4 * S,
        py + (py < oh / 2 ? 1.8 : -1.8) * S + (r() - 0.5) * 1.4 * S,
      ]);
      lc.shadowColor = 'rgba(0,0,0,.5)';
      lc.shadowBlur = 7 * S;
      lc.shadowOffsetY = 2 * S;
      lc.fillStyle = '#d6d6d0';
      lc.beginPath();
      trace(lc, outline);
      lc.fill();
      lc.shadowColor = 'transparent';
      lc.fillStyle = old.paper;
      lc.beginPath();
      trace(lc, face);
      lc.fill();
      lc.save();
      lc.clip();
      lc.fillStyle = old.ink;
      drawCentred(
        lc,
        fitPhrase(lc, old.text, ow * 0.86, oh * 0.8, { maxLines: 3 }),
        ow / 2,
        oh / 2,
      );
      // Sun takes the colour first.
      lc.fillStyle = 'rgba(12,13,16,.32)';
      lc.fillRect(0, 0, ow, oh);
      lc.restore();
      lc.restore();
    }
    lc.globalCompositeOperation = 'source-atop';
    lc.drawImage(wrinkles, 0, 0, W, H);
    lc.globalCompositeOperation = 'source-over';
    c.drawImage(layer, 0, 0);

    // The fresh poster's outline: cut straight, with a rip low on the left,
    // and one corner that has let go of the wall.
    const wide = W > H * 1.15;
    box = wide
      ? { x: W * 0.09, y: H * 0.07, w: W * 0.56, h: H * 0.86 }
      : { x: W * 0.09, y: H * 0.05, w: W * 0.82, h: H * 0.9 };
    const { x, y, w, h } = box;
    const pts: [number, number][] = [];
    const edge = (ax: number, ay: number, bx: number, by: number, jag: number): void => {
      const n = Math.max(3, Math.round(Math.hypot(bx - ax, by - ay) / (26 * S)));
      for (let i = 0; i < n; i++) {
        const t = i / n;
        pts.push([ax + (bx - ax) * t + (r() - 0.5) * jag, ay + (by - ay) * t + (r() - 0.5) * jag]);
      }
    };
    const peelA: [number, number] = [x + w - w * 0.11, y + h];
    const peelB: [number, number] = [x + w, y + h - h * 0.13];
    edge(x, y, x + w, y, 1.6 * S);
    edge(x + w, y, peelB[0], peelB[1], 1.6 * S);
    edge(peelB[0], peelB[1], peelA[0], peelA[1], 4 * S);
    edge(peelA[0], peelA[1], x + w * 0.24, y + h, 1.6 * S);
    // A strip torn out of the bottom edge.
    const tearFrom = x + w * 0.24;
    const tearTo = x + w * 0.02;
    const tearSteps = Math.max(10, Math.round((tearFrom - tearTo) / (6 * S)));
    for (let i = 0; i <= tearSteps; i++) {
      const t = i / tearSteps;
      const bite =
        Math.pow(Math.sin(t * Math.PI), 0.8) * (0.72 + 0.28 * Math.sin(t * 11)) * h * 0.075;
      pts.push([tearFrom + (tearTo - tearFrom) * t, y + h - bite + (r() - 0.5) * 2.4 * S]);
    }
    edge(x, y + h, x, y, 1.6 * S);
    sheet = new Path2D();
    trace(sheet, pts);
    // Where the free corner lands once it has curled back over the sheet.
    const mx = (peelA[0] + peelB[0]) / 2;
    const my = (peelA[1] + peelB[1]) / 2;
    flap = [peelA, peelB, [mx + (mx - (x + w)) * 0.78, my + (my - (y + h)) * 0.78]];

    work = offscreen(W, H);
  };

  const paint = (s: Stage, text: string, gold: Gold): void => {
    const { c, W, H, S } = s;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(back, 0, 0);

    const t = context2d(work);
    t.setTransform(1, 0, 0, 1, 0, 0);
    t.globalCompositeOperation = 'source-over';
    t.clearRect(0, 0, W, H);
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    const place = (o: CanvasRenderingContext2D): void => {
      o.setTransform(1, 0, 0, 1, 0, 0);
      o.translate(cx, cy);
      o.rotate(-0.022);
      o.translate(-cx, -cy);
    };
    place(t);
    // The pale core of the paper shows along every edge; the face is printed
    // in the mark's gold.
    t.fillStyle = '#e7e7e1';
    t.fill(sheet);
    t.save();
    t.translate(cx, cy);
    t.scale(0.993, 0.993);
    t.translate(-cx, -cy);
    t.fillStyle = goldFill(t, gold, box.y, box.y + box.h);
    t.fill(sheet);
    t.restore();
    t.save();
    t.clip(sheet);
    t.fillStyle = '#08090c';
    // The stack sits low enough that the torn strip at the foot leaves the words alone.
    const stack = fitStack(t, text, box.w * 0.9, box.h * 0.82, { maxLines: 4 });
    let baseline = box.y + box.h * 0.06;
    stack.forEach((line) => {
      setType(t, line.size);
      baseline += line.size * 0.98;
      t.fillText(line.text, box.x + box.w * 0.045, baseline - line.size * 0.12);
    });
    t.restore();

    t.setTransform(1, 0, 0, 1, 0, 0);
    t.globalCompositeOperation = 'source-atop';
    t.drawImage(wrinkles, 0, 0, W, H);
    t.globalCompositeOperation = 'source-over';

    // The sheet's shadow falls on the wall under it, tight because it is pasted flat.
    c.save();
    c.shadowColor = 'rgba(0,0,0,.62)';
    c.shadowBlur = 8 * S;
    c.shadowOffsetX = -1 * S;
    c.shadowOffsetY = 3 * S;
    c.drawImage(work, 0, 0);
    c.restore();

    // The back of the corner that has let go.
    const [a, b, d] = flap;
    if (a && b && d) {
      c.save();
      place(c);
      c.shadowColor = 'rgba(0,0,0,.7)';
      c.shadowBlur = 16 * S;
      c.shadowOffsetX = -5 * S;
      c.shadowOffsetY = -3 * S;
      const shine = c.createLinearGradient(a[0], a[1], d[0], d[1]);
      shine.addColorStop(0, '#6f706d');
      shine.addColorStop(0.5, '#c8c8c2');
      shine.addColorStop(1, '#e5e5df');
      c.fillStyle = shine;
      c.beginPath();
      c.moveTo(a[0], a[1]);
      c.quadraticCurveTo((a[0] + d[0]) / 2 - 2 * S, (a[1] + d[1]) / 2 + 8 * S, d[0], d[1]);
      c.quadraticCurveTo((b[0] + d[0]) / 2 + 6 * S, (b[1] + d[1]) / 2 - 2 * S, b[0], b[1]);
      c.closePath();
      c.fill();
      c.restore();
    }
  };

  return { bake, paint };
}

// ── a stencil on a server rack door ─────────────────────────────────────────

function rack(): Material {
  let plate = offscreen(1, 1);
  let inside = offscreen(1, 1);
  let work = offscreen(1, 1);
  let sprayed = offscreen(1, 1);
  let holes = offscreen(1, 1);
  let rims = offscreen(1, 1);
  let field = { x: 0, y: 0, w: 0, h: 0 };

  const bake = (s: Stage, gold: Gold): void => {
    const { W, H, S } = s;
    const { fbm, soft } = tiles();
    const r = rand(7719);
    field = { x: W * 0.13, y: H * 0.045, w: W * 0.72, h: H * 0.91 };

    // What the perforations show: dark servers and their status lights.
    inside = offscreen(W, H);
    const i = context2d(inside);
    i.fillStyle = '#030405';
    i.fillRect(0, 0, W, H);
    const unit = 46 * S;
    for (let y = field.y; y < field.y + field.h; y += unit) {
      i.fillStyle = r() < 0.5 ? '#0b0d10' : '#07080b';
      i.fillRect(field.x, y + 2 * S, field.w, unit - 5 * S);
      const lights = 1 + Math.floor(r() * 3);
      for (let k = 0; k < lights; k++) {
        const lx = field.x + r() * field.w;
        const ly = y + unit * (0.3 + r() * 0.4);
        const colour = r() < 0.72 ? gold.hi : '#f1f3f5';
        const glow = i.createRadialGradient(lx, ly, 0, lx, ly, 13 * S);
        glow.addColorStop(0, colour);
        glow.addColorStop(0.2, colour);
        glow.addColorStop(0.42, `${colour}55`);
        glow.addColorStop(1, `${colour}00`);
        i.fillStyle = glow;
        i.fillRect(lx - 13 * S, ly - 13 * S, 26 * S, 26 * S);
      }
    }

    // The door: powder-coated steel under a light from above.
    plate = offscreen(W, H);
    const p = context2d(plate);
    const image = p.createImageData(W, H);
    const M = TILE_MASK;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const at = (y * W + x) * 4;
        const nA = fbm[((y * 2) & M) * TILE + ((x * 2) & M)]!;
        const nB = fbm[((y >> 2) & M) * TILE + ((x * 5) & M)]!;
        const big = soft[((y >> 1) & SOFT_MASK) * SOFT + ((x >> 1) & SOFT_MASK)]!;
        const fy = (y + H * 0.05) / (H * 0.72);
        const fx = (x - W * 0.55) / (W * 0.9);
        const lamp = 1 / (1 + fx * fx + fy * fy);
        const v = (32 + (nA - 0.5) * 7 + (nB - 0.5) * 8 + (big - 0.5) * 12) * (0.62 + 1.2 * lamp);
        image.data[at] = v * 0.97;
        image.data[at + 1] = v;
        image.data[at + 2] = v * 1.07;
        image.data[at + 3] = 255;
      }
    }
    p.putImageData(image, 0, 0);
    // Scratches from years of people leaning on it.
    for (let k = 0; k < 26; k++) {
      const sx = r() * W;
      const sy = r() * H;
      const angle = r() * Math.PI * 2;
      const len = (20 + r() * 90) * S;
      p.strokeStyle = `rgba(255,255,255,${0.03 + r() * 0.08})`;
      p.lineWidth = (0.4 + r() * 0.7) * S;
      p.beginPath();
      p.moveTo(sx, sy);
      p.lineTo(sx + Math.cos(angle) * len, sy + Math.sin(angle) * len);
      p.stroke();
    }
    // The rim of the door and the raised field.
    const frame = (x: number, y: number, w: number, h: number): void => {
      p.lineWidth = 1 * S;
      p.strokeStyle = 'rgba(255,255,255,.14)';
      p.strokeRect(x + 0.5 * S, y + 0.5 * S, w - S, h - S);
      p.strokeStyle = 'rgba(0,0,0,.72)';
      p.strokeRect(x + 1.5 * S, y + 1.5 * S, w - 3 * S, h - 3 * S);
    };
    frame(0, 0, W, H);
    frame(field.x - 5 * S, field.y - 5 * S, field.w + 10 * S, field.h + 10 * S);
    // Hinges on the left, the swing handle on the right.
    for (const at of [0.14, 0.5, 0.86]) {
      const hy = H * at;
      const g = p.createLinearGradient(0, hy - 20 * S, 0, hy + 20 * S);
      g.addColorStop(0, '#34373c');
      g.addColorStop(0.5, '#1b1d20');
      g.addColorStop(1, '#0e0f11');
      p.fillStyle = g;
      p.fillRect(W * 0.018, hy - 20 * S, W * 0.06, 40 * S);
      p.strokeStyle = 'rgba(255,255,255,.12)';
      p.lineWidth = S;
      p.strokeRect(W * 0.018, hy - 20 * S, W * 0.06, 40 * S);
    }
    const hx = W * 0.9;
    const hw = W * 0.062;
    const hh = H * 0.15;
    const hy = H * 0.5 - hh / 2;
    p.fillStyle = 'rgba(0,0,0,.6)';
    p.beginPath();
    p.roundRect(hx - 2 * S, hy + 4 * S, hw + 6 * S, hh, 5 * S);
    p.fill();
    const grip = p.createLinearGradient(hx, 0, hx + hw, 0);
    grip.addColorStop(0, '#62666c');
    grip.addColorStop(0.35, '#34373c');
    grip.addColorStop(1, '#131417');
    p.fillStyle = grip;
    p.beginPath();
    p.roundRect(hx, hy, hw, hh, 5 * S);
    p.fill();
    p.fillStyle = '#050506';
    p.beginPath();
    p.arc(hx + hw / 2, hy + hh * 0.22, hw * 0.2, 0, Math.PI * 2);
    p.fill();
    p.fillRect(hx + hw / 2 - 1.2 * S, hy + hh * 0.22, 2.4 * S, hw * 0.34);

    // One staggered pair of holes, as a tile.
    const pitch = Math.round(7.5 * S);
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
    holes = tile((t, x, y) => {
      t.fillStyle = '#000';
      t.beginPath();
      t.arc(x, y, radius, 0, Math.PI * 2);
      t.fill();
    });
    rims = tile((t, x, y) => {
      t.lineWidth = Math.max(0.5, 0.5 * S);
      t.strokeStyle = 'rgba(255,255,255,.14)';
      t.beginPath();
      t.arc(x, y, radius + 0.4 * S, 0.1 * Math.PI, 0.65 * Math.PI);
      t.stroke();
      t.strokeStyle = 'rgba(0,0,0,.45)';
      t.beginPath();
      t.arc(x, y, radius + 0.4 * S, 1.1 * Math.PI, 1.65 * Math.PI);
      t.stroke();
    });
    work = offscreen(W, H);
    sprayed = offscreen(W, H);
  };

  const paint = (s: Stage, text: string): void => {
    const { c, W, H, S } = s;
    const t = context2d(work);
    t.setTransform(1, 0, 0, 1, 0, 0);
    t.globalCompositeOperation = 'source-over';
    t.clearRect(0, 0, W, H);
    t.drawImage(plate, 0, 0);

    // The stencil's cut letters, sprayed white, then the thin bridges that
    // held the letters' insides in the sheet. The phrase runs up the door's
    // length, because the door is tall.
    const cx = field.x + field.w / 2;
    const cy = field.y + field.h / 2;
    const fit = fitPhrase(t, text, field.h * 0.9, field.w * 0.84, { maxLines: 3, leading: 1.02 });
    const p = context2d(sprayed);
    p.setTransform(1, 0, 0, 1, 0, 0);
    p.globalCompositeOperation = 'source-over';
    p.clearRect(0, 0, W, H);
    p.translate(cx, cy);
    p.rotate(-Math.PI / 2);
    p.fillStyle = '#ecece6';
    p.shadowColor = 'rgba(236,236,230,.85)';
    p.shadowBlur = Math.max(1, fit.size * 0.012);
    drawCentred(p, fit, 0, 0);
    p.shadowBlur = 0;

    p.globalCompositeOperation = 'destination-out';
    p.fillStyle = '#000';
    const r = rand(303);
    const reach = field.h * 0.5;
    const bridge = Math.max(1.6 * S, fit.size * 0.024);
    const lean = 0.42;
    for (let x = -reach; x < reach; x += fit.size * (0.3 + r() * 0.34)) {
      const top = -field.w / 2;
      const bottom = field.w / 2;
      p.beginPath();
      p.moveTo(x + bottom * lean, top);
      p.lineTo(x + bottom * lean + bridge, top);
      p.lineTo(x + top * lean + bridge, bottom);
      p.lineTo(x + top * lean, bottom);
      p.closePath();
      p.fill();
    }
    p.globalCompositeOperation = 'source-over';

    t.drawImage(sprayed, 0, 0);

    // The light on the door falls on the paint too.
    t.globalCompositeOperation = 'source-atop';
    const dim = t.createLinearGradient(0, 0, 0, H);
    dim.addColorStop(0, 'rgba(0,0,0,0)');
    dim.addColorStop(0.5, 'rgba(0,0,0,.1)');
    dim.addColorStop(1, 'rgba(0,0,0,.34)');
    t.fillStyle = dim;
    t.fillRect(0, 0, W, H);

    // The perforations go through door and paint alike.
    t.globalCompositeOperation = 'destination-out';
    const hole = t.createPattern(holes, 'repeat');
    if (hole) {
      t.fillStyle = hole;
      t.fillRect(field.x, field.y, field.w, field.h);
    }
    t.globalCompositeOperation = 'source-over';
    const rim = t.createPattern(rims, 'repeat');
    if (rim) {
      t.fillStyle = rim;
      t.fillRect(field.x, field.y, field.w, field.h);
    }

    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(inside, 0, 0);
    c.drawImage(work, 0, 0);
  };

  return { bake, paint };
}

// ── paint marker on a roller shutter ────────────────────────────────────────

function shutter(): Material {
  let base = offscreen(1, 1);
  let light = offscreen(1, 1);
  let skip = offscreen(1, 1);
  let work = offscreen(1, 1);
  let period = 26;
  let bottomBar = 0;
  let railW = 0;

  /** Brightness across one slat from top to bottom: the lip, the belly and the groove. */
  const profile = (v: number): number => {
    if (v < 0.07) return 0.2 + v * 4;
    if (v < 0.17) return 1.34;
    if (v < 0.88) return 1.18 - ((v - 0.17) / 0.71) * 0.42;
    return 0.74 - ((v - 0.88) / 0.12) * 0.56;
  };

  const bake = (s: Stage): void => {
    const { W, H, S } = s;
    const { fbm, soft, white } = tiles();
    const r = rand(1212);
    period = Math.round(clamp(H / (14 * S), 19, 30) * S);
    bottomBar = Math.round(38 * S);
    railW = Math.round(clamp(W * 0.028, 18 * S, 42 * S));
    const M = TILE_MASK;
    const SM = SOFT_MASK;
    const tone = Array.from({ length: Math.ceil(H / period) + 2 }, () => 0.92 + r() * 0.16);

    base = offscreen(W, H);
    light = offscreen(W, H);
    const bc = context2d(base);
    const lc = context2d(light);
    const image = bc.createImageData(W, H);
    const shade = lc.createImageData(W, H);
    const lampX = W * 0.2;
    for (let y = 0; y < H; y++) {
      const slat = Math.floor(y / period);
      const v = (y % period) / period;
      const prof =
        y > H - bottomBar ? 1 - Math.abs((y - H + bottomBar) / bottomBar - 0.3) * 0.9 : profile(v);
      const slatTone = tone[slat] ?? 1;
      const top = smoothstep(0, 28 * S, y);
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const at = i * 4;
        const nA = fbm[(y & M) * TILE + (x & M)]!;
        const nB = fbm[((y * 3) & M) * TILE + ((x * 3) & M)]!;
        const grain = white[(y & M) * TILE + (x & M)]!;
        const big = soft[((y >> 1) & SM) * SOFT + ((x >> 1) & SM)]!;
        const run = soft[((y >> 4) & SM) * SOFT + (x & SM)]!;
        let albedo = 88 * slatTone * (0.74 + 0.52 * nA) * (0.9 + 0.2 * nB) * (0.66 + 0.68 * big);
        albedo *= 1 - 0.32 * smoothstep(0.6, 0.86, run);
        if (grain < 0.02) albedo *= 0.72;
        const fx = (x - lampX) / (W * 0.72);
        const fy = (y + H * 0.2) / (H * 1.6);
        const lamp = 1 / (1 + fx * fx + fy * fy);
        const lit = (0.1 + 1.28 * lamp * lamp) * prof * (0.3 + 0.7 * top);
        const inRail = x < railW || x >= W - railW;
        const railShade = inRail ? 0.42 + (x < railW ? x / railW : (W - x) / railW) * 0.4 : 1;
        image.data[at] = albedo * lit * railShade * 0.96;
        image.data[at + 1] = albedo * lit * railShade;
        image.data[at + 2] = albedo * lit * railShade * 1.08;
        image.data[at + 3] = 255;
        writeLight(shade.data, i, (0.46 + 0.84 * lamp) * (0.34 + 0.72 * prof) * (0.4 + 0.6 * top));
      }
    }
    bc.putImageData(image, 0, 0);
    lc.putImageData(shade, 0, 0);

    // Bolts in the guide rails, and a shadow where the curtain enters each one.
    for (const x of [railW / 2, W - railW / 2]) {
      for (let y = period * 2; y < H; y += period * 5) {
        bc.fillStyle = '#0a0b0d';
        bc.beginPath();
        bc.arc(x, y, 3.4 * S, 0, Math.PI * 2);
        bc.fill();
        bc.fillStyle = 'rgba(255,255,255,.2)';
        bc.beginPath();
        bc.arc(x - 0.8 * S, y - 0.8 * S, 1.7 * S, 0, Math.PI * 2);
        bc.fill();
      }
    }
    for (const [from, to] of [
      [railW, railW + 16 * S],
      [W - railW, W - railW - 16 * S],
    ] as const) {
      const g = bc.createLinearGradient(from, 0, to, 0);
      g.addColorStop(0, 'rgba(0,0,0,.72)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      bc.fillStyle = g;
      bc.fillRect(Math.min(from, to), 0, Math.abs(to - from), H);
    }

    // A marker skips the grooves between slats and thins out as it dries.
    skip = offscreen(W, H);
    const sk = context2d(skip);
    const skipImage = sk.createImageData(W, H);
    for (let y = 0; y < H; y++) {
      const v = (y % period) / period;
      const groove = v < 0.09 || v > 0.93;
      for (let x = 0; x < W; x++) {
        const at = (y * W + x) * 4;
        const dry = fbm[((y * 2) & M) * TILE + ((x >> 1) & M)]!;
        const pit = white[(y & M) * TILE + (x & M)]!;
        let hold = groove ? 0.12 : 1;
        if (dry > 0.78) hold *= 0.84;
        if (pit < 0.012) hold *= 0.55;
        skipImage.data[at + 3] = hold * 255;
      }
    }
    sk.putImageData(skipImage, 0, 0);
    work = offscreen(W, H);
  };

  const paint = (s: Stage, text: string): void => {
    const { c, W, H, S } = s;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(base, 0, 0);
    const t = context2d(work, { willReadFrequently: true });
    t.setTransform(1, 0, 0, 1, 0, 0);
    t.globalCompositeOperation = 'source-over';
    t.clearRect(0, 0, W, H);
    const fit = fitPhrase(t, text, W - railW * 2 - 70 * S, (H - bottomBar) * 0.8, {
      maxLines: 2,
      leading: 1.02,
    });
    t.translate(W / 2, (H - bottomBar) / 2 + 6 * S);
    t.rotate(-0.028);
    t.fillStyle = '#f2f2ec';
    drawCentred(t, fit, 0, 0);

    t.setTransform(1, 0, 0, 1, 0, 0);
    t.globalCompositeOperation = 'destination-in';
    t.drawImage(skip, 0, 0);
    t.globalCompositeOperation = 'source-over';

    // Thin runs, where the nib sat too long at the end of a stroke.
    const r = rand(Array.from(text).reduce((sum, ch) => sum + (ch.codePointAt(0) ?? 0), 41));
    const runs = Math.min(9, 2 + Math.floor(fit.size / (42 * S)));
    t.fillStyle = '#f2f2ec';
    const scan = t.getImageData(0, 0, W, H).data;
    for (let i = 0; i < runs * 5; i++) {
      const x = railW + r() * (W - railW * 2);
      let y = H - bottomBar;
      while (y > 0 && scan[(Math.floor(y) * W + Math.floor(x)) * 4 + 3]! < 120) y -= 2 * S;
      if (y <= 0 || i >= runs) continue;
      const len = (10 + r() * r() * 70) * S;
      const w = (0.9 + r() * 0.9) * S;
      t.beginPath();
      t.roundRect(x - w, y - 2 * S, w * 2, Math.min(len, H - bottomBar - y), w);
      t.fill();
    }

    t.globalCompositeOperation = 'source-atop';
    t.drawImage(light, 0, 0);
    t.globalCompositeOperation = 'source-over';
    c.drawImage(work, 0, 0);
  };

  return { bake, paint };
}

// ── a die-cut sticker ───────────────────────────────────────────────────────

function sticker(): Material {
  const paint = (s: Stage, text: string, gold: Gold): void => {
    const { c, W, H, S } = s;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, W, H);
    const fit = fitPhrase(c, text, W * 0.86, H * 0.74, { maxLines: 3, leading: 1.02 });
    c.translate(W / 2, H / 2);
    c.rotate(-0.07);
    c.lineJoin = 'round';
    c.lineCap = 'round';
    // The white vinyl edge, then a black keyline, then the letters in gold.
    c.strokeStyle = '#f5f5f1';
    c.lineWidth = Math.max(9 * S, fit.size * 0.2);
    drawCentred(c, fit, 0, 0, true);
    c.strokeStyle = '#08090c';
    c.lineWidth = Math.max(4.5 * S, fit.size * 0.1);
    drawCentred(c, fit, 0, 0, true);
    fillGold(c, fit, 0, 0, gold);

    // A band of light across the gloss of the vinyl.
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-atop';
    const gloss = c.createLinearGradient(W * 0.1, 0, W * 0.5, H);
    gloss.addColorStop(0.32, 'rgba(255,255,255,0)');
    gloss.addColorStop(0.42, 'rgba(255,255,255,.26)');
    gloss.addColorStop(0.5, 'rgba(255,255,255,.08)');
    gloss.addColorStop(0.62, 'rgba(255,255,255,0)');
    c.fillStyle = gloss;
    c.fillRect(0, 0, W, H);
    c.globalCompositeOperation = 'source-over';
  };

  return { bake: () => undefined, paint };
}

// ── the section ─────────────────────────────────────────────────────────────

/** The canvases of the four surfaces, each inside the figure that sizes it. */
interface PlaceCanvases {
  poster: HTMLCanvasElement;
  rack: HTMLCanvasElement;
  shutter: HTMLCanvasElement;
  sticker: HTMLCanvasElement;
}

export interface Places {
  fontReady: () => void;
  setText: (text: string) => void;
  dispose: () => void;
}

export function mountPlaces(canvases: PlaceCanvases, text: string): Places {
  const materials: Record<keyof PlaceCanvases, Material> = {
    poster: poster(),
    rack: rack(),
    shutter: shutter(),
    sticker: sticker(),
  };
  const surfaces = (Object.keys(canvases) as (keyof PlaceCanvases)[]).map((name): Surface => ({
    ...materials[name],
    stage: { canvas: canvases[name], c: context2d(canvases[name]), W: 0, H: 0, S: 1 },
    baked: false,
    dirty: true,
    visible: false,
  }));
  const figureOf = (surface: Surface): HTMLElement => surface.stage.canvas.parentElement!;

  let phrase = text;
  let fontIn = false;
  const touch = window.matchMedia('(pointer:coarse)').matches;

  const refresh = (surface: Surface): void => {
    if (!surface.visible || !fontIn) return;
    const { stage } = surface;
    const gold = goldOf(stage.canvas);
    if (!surface.baked) {
      const fig = figureOf(surface);
      if (!fig.offsetWidth || !fig.offsetHeight) return;
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      const cap = touch ? MAX_PIXELS * 0.55 : MAX_PIXELS;
      stage.S = Math.min(dpr, Math.sqrt(cap / (fig.offsetWidth * fig.offsetHeight)));
      stage.W = Math.round(fig.offsetWidth * stage.S);
      stage.H = Math.round(fig.offsetHeight * stage.S);
      stage.canvas.width = stage.W;
      stage.canvas.height = stage.H;
      surface.bake(stage, gold);
      surface.baked = true;
      surface.dirty = true;
    }
    if (surface.dirty) {
      surface.dirty = false;
      surface.paint(stage, phrase, gold);
    }
  };

  // Surfaces that come near the screen together bake one at a time, so
  // scrolling never carries more than one bake in a frame.
  const waiting: Surface[] = [];
  let pumpTimer = 0;
  const pump = (): void => {
    pumpTimer = 0;
    const next = waiting.shift();
    if (!next) return;
    refresh(next);
    pumpTimer = window.setTimeout(pump, 40);
  };

  const seen = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const surface = surfaces.find((s) => figureOf(s) === entry.target);
        if (!surface) continue;
        surface.visible = entry.isIntersecting;
        if (surface.visible && !waiting.includes(surface)) waiting.push(surface);
      }
      if (waiting.length && !pumpTimer) pumpTimer = window.setTimeout(pump, 0);
    },
    { rootMargin: '500px 0px' },
  );
  surfaces.forEach((surface) => seen.observe(figureOf(surface)));

  let sizeTimer = 0;
  const sized = new ResizeObserver(() => {
    window.clearTimeout(sizeTimer);
    sizeTimer = window.setTimeout(() => {
      for (const surface of surfaces) {
        const fig = figureOf(surface);
        const { stage } = surface;
        if (!surface.baked) continue;
        const stale =
          Math.abs(fig.offsetWidth * stage.S - stage.W) > 2 ||
          Math.abs(fig.offsetHeight * stage.S - stage.H) > 2;
        if (!stale) continue;
        surface.baked = false;
        refresh(surface);
      }
    }, 200);
  });
  surfaces.forEach((surface) => sized.observe(figureOf(surface)));

  let frame = 0;
  return {
    fontReady: () => {
      fontIn = true;
      surfaces.forEach(refresh);
    },
    setText: (value) => {
      if (value === phrase) return;
      phrase = value;
      surfaces.forEach((surface) => {
        surface.dirty = true;
      });
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        surfaces.forEach(refresh);
      });
    },
    dispose: () => {
      seen.disconnect();
      sized.disconnect();
      window.clearTimeout(sizeTimer);
      window.clearTimeout(pumpTimer);
      cancelAnimationFrame(frame);
    },
  };
}
