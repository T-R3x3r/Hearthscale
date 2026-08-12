/* <hearth-face> — the Hearthscale avatar FACE as a parametric rig.
   Five bars in their fixed columns: bars 1 & 5 are ARMS, 2–4 the face, two eyes are
   punched through bars 2 and 4 as true holes in a gradient plate, and the BOTTOM EDGE
   of all five bars is the MOUTH — per-bar `bot` lifts a foot off the mouth line, so a
   bot profile is an expression ([5,2,0,2,5] smiles, [0,1.5,5,1.5,0] frowns).

   `spec.anim` names a BEHAVIOUR: a scripted, partly random idle that rewrites the
   target spec every frame (bursts, alternating arms, saccades, particles) so nothing
   reads as a fixed loop. Everything stays serialisable JSON.
   Attributes: spec · stops (3 hex) · size (px). */
(() => {
  const XS = [14, 23, 32, 41, 50], REST = [15, 22, 27, 22, 15], FLOOR = 46;
  const B = (len, swayAmp) => ({ len, bot: 0, a: 0, b1: 0, b2: 0, b3: 0, w: 6, x: 0, dy: 0, op: 1, swayAmp, swaySpeed: 1.1, swayPhase: 0, pulseAmp: 0, pulseSpeed: 2 });
  const E = (w, h, cy) => ({ w, h, cx: 0, cy, rx: 1.9, rot: 0 });

  const DEFAULTS = {
    ease: 0.16, tilt: 0, tiltAmp: 0, tiltSpeed: 0.6, anim: null, morphIn: null,
    bars: [B(15, -0.35), B(22, 0), B(27, 0), B(22, 0), B(15, 0.35)],
    eyes: { l: E(4, 7.6, 33), r: E(4, 7.6, 33) },
    blink: { on: 1, closed: 1.1, dur: 0.11, min: 2.5, max: 6 },
    gaze: { x: 0, y: 0, ampX: 0, ampY: 0, speed: 1 }
  };

  const clone = o => JSON.parse(JSON.stringify(o));
  const R = (a, b) => a + Math.random() * (b - a);
  const cl01 = t => t < 0 ? 0 : t > 1 ? 1 : t;
  const sm = t => { t = cl01(t); return t * t * (3 - 2 * t); };
  const bump = t => Math.sin(Math.PI * cl01(t));

  /* ---------- behaviours: scripted idles, re-rolled as they run ---------- */
  const damp = (c, t, dt, rate) => c + (t - c) * Math.min(1, dt * rate);
  const clampAbs = (v, m) => v < -m ? -m : v > m ? m : v;

  /* one arm rides up beside the head and scratches — a FIXED side, so a single
     thinking pass only ever uses one hand. Eyes think along with it. */
  const scratchArm = side => ({
    init: st => { st.ph = 'rest'; st.t = R(0.35, 1.1); st.w = 0; st.gt = 0; st.gx = 0; st.gy = -0.8; st.jt = 0; st.jx = 0; st.jy = 0; st.f = 9.5; st.amp = 1.6; st.rl = 0; st.roll = 0; },
    step(L, st, u, dt) {
      if (u > st.t) {
        if (st.ph === 'rest') { st.ph = 'up'; st.t = u + 0.6; st.f = R(7.5, 11); st.amp = R(1.1, 2.2); }
        else if (st.ph === 'up') { st.ph = 'scratch'; st.t = u + R(1.4, 3.2); }
        else if (st.ph === 'scratch') { st.ph = 'down'; st.t = u + 0.6; }
        else { st.ph = 'rest'; st.t = u + R(1.1, 2.8); }
      }
      const want = st.ph === 'up' || st.ph === 'scratch' ? 1 : 0;
      st.w = damp(st.w, want, dt, 3.2);
      const w = sm(st.w), i = side, sgn = i === 0 ? 1 : -1, b = L.bars[i];
      b.len += (34 - b.len) * w; b.bot += (19 - b.bot) * w;
      b.a += (sgn * 21 - b.a) * w; b.b2 += (sgn * 1.6 - b.b2) * w; b.b3 += (sgn * 4.5 - b.b3) * w;
      if (st.ph === 'scratch') { b.a += st.amp * Math.sin(u * st.f) * w; b.bot += 0.7 * Math.sin(u * st.f + 1) * w; }
      L.bars[i === 0 ? 4 : 0].a += -sgn * 3.5 * w;
      L.tilt += -sgn * 5 * w;
      /* the eyes think too: saccades mostly upward, a slow roll, constant micro-drift */
      if (u > st.gt) {
        st.gt = u + R(0.6, 1.7);
        st.gx = R(0.15, 1.15) * (Math.random() < 0.62 ? -sgn : sgn);
        st.gy = Math.random() < 0.72 ? R(-1.35, -0.4) : R(0.15, 0.85);
      }
      if (u > st.jt) { st.jt = u + R(0.11, 0.32); st.jx = R(-0.18, 0.18); st.jy = R(-0.14, 0.14); }
      st.rl = damp(st.rl, st.gx, dt, 5.2); st.roll = damp(st.roll, st.gy, dt, 4.4);
      L.gaze.x += st.rl + st.jx + 0.2 * Math.sin(u * 0.83);
      L.gaze.y += st.roll + st.jy + 0.16 * Math.sin(u * 1.27 + 0.6);
      const nar = 1 - 0.2 * w - 0.1 * Math.max(0, -st.roll);
      L.eyes.l.h *= nar; L.eyes.r.h *= nar;
      L.eyes.l.w *= 1.05; L.eyes.r.w *= 1.05;
      const busy = side === 0 ? L.eyes.l : L.eyes.r;
      busy.h *= 1 - 0.16 * w; busy.rot += sgn * 7 * w;
      (side === 0 ? L.eyes.r : L.eyes.l).rot += sgn * 2.5 * w;
      L.bars.forEach((bb, jj) => { bb.len *= 1 + 0.018 * Math.sin(u * 0.85 + jj * 0.4); });
    }
  });

  /* waving: raise, swing, drop. loop = the arm never comes down again. */
  const waveArm = (side, loop) => ({
    init: st => { st.ph = loop ? 'wave' : 'rest'; st.t = loop ? 1e9 : R(0.2, 0.8); st.w = 0; st.n = 3; st.f = 5; st.phase = 0; },
    step(L, st, u, dt) {
      if (u > st.t) {
        if (loop) { /* never resets: one unbroken swing */ }
        else if (st.ph === 'rest') { st.ph = 'up'; st.t = u + 0.45; st.n = R(2.4, 4.4); st.f = R(4.2, 6.2); }
        else if (st.ph === 'up') { st.ph = 'wave'; st.t = u + st.n; }
        else if (st.ph === 'wave') { st.ph = 'down'; st.t = u + 0.5; }
        else { st.ph = 'rest'; st.t = u + R(1.4, 3.4); }
      }
      const want = loop || st.ph === 'up' || st.ph === 'wave' ? 1 : 0;
      st.w = damp(st.w, want, dt, 3.2);
      const w = sm(st.w), i = side, sgn = i === 0 ? -1 : 1, b = L.bars[i];
      b.len += (32 - b.len) * w; b.bot += (17 - b.bot) * w;
      b.a += (sgn * 12 - b.a) * w; b.b3 += (sgn * 1.5 - b.b3) * w;
      if (loop) {
        /* a continuous phase, so the frequency can breathe without the hand jumping */
        st.phase += dt * (4.6 + 0.8 * Math.sin(u * 0.23));
        const swing = Math.sin(st.phase);
        b.a += sgn * (6.5 + 1.5 * Math.sin(u * 0.31)) * swing * w;
        b.bot += 0.6 * Math.cos(st.phase * 2) * w;
        L.tilt += sgn * 0.5 * swing * w;
      } else if (st.ph === 'wave') b.a += sgn * 8 * Math.sin(u * st.f) * w;
      L.tilt += sgn * 2.6 * w;
      L.eyes.l.h *= 1 - 0.12 * w; L.eyes.r.h *= 1 - 0.12 * w;
      L.bars.forEach((bb, jj) => { if (jj !== i) bb.len *= 1 + 0.022 * (0.4 + w) * Math.sin(u * 1.6 + jj * 0.5); });
      L.bars.forEach((bb, jj) => { const c = Math.abs(jj - 2) / 2; bb.bot += (0.5 + 0.5 * Math.sin(u * 1.1)) * (0.3 + c) * 0.6 * w; });
    }
  });

  const BEHAVIOURS = {
    /* laughing: the LAUGH lives in the mouth — the bar feet pump on the mouth line —
       and every burst fades in and out on a smoothed envelope, so nothing cuts. */
    chuckle: {
      init: st => { st.next = R(0.5, 1.3); st.on = 0; st.env = 0; st.mt = 0; st.mA = 1; st.mSk = 0; st.dir = 1; st.mode = 'bob'; st.t0 = -9; st.dur = 1; st.f = 6; st.amp = 1; },
      step(L, st, u, dt) {
        if (u > st.mt) { st.mt = u + R(1.3, 3.1); st.mA = R(0.55, 1.5); st.mSk = R(-0.5, 0.5); }
        if (u > st.next) {
          if (st.on) { st.on = 0; st.next = u + R(1.3, 3.6); }
          else {
            st.on = 1; st.t0 = u; st.dur = R(0.9, 2.1); st.f = R(4.4, 7.2); st.amp = R(0.65, 1.25);
            st.dir = Math.random() < 0.5 ? -1 : 1; st.mode = ['bob', 'lean', 'shoulder'][(Math.random() * 3) | 0];
            st.next = u + st.dur;
          }
        }
        st.env = damp(st.env, st.on ? 1 : 0, dt, st.on ? 5.5 : 3);
        const a = sm(st.env) * st.amp, s = Math.sin((u - st.t0) * st.f);
        /* idle mouth: the smile widens and softens on its own */
        const open = 0.5 + 0.5 * Math.sin(u * 0.72 + 0.4);
        L.bars.forEach((b, i) => {
          const c = Math.abs(i - 2) / 2;
          b.bot += (0.35 + 0.55 * open) * (0.25 + 1.15 * c) * st.mA * 0.55;
          b.bot += st.mSk * (i - 2) * 0.3;
          b.len *= 1 + 0.016 * Math.sin(u * 0.9 + i * 0.3);
        });
        L.tilt += 0.7 * Math.sin(u * 0.5);
        if (a < 0.002) return;
        /* the laugh itself: corners snap up on every beat, the middle drops between */
        L.bars.forEach((b, i) => {
          const c = Math.abs(i - 2) / 2;
          b.bot += a * (0.25 + 1.9 * c) * Math.max(0, s);
          b.bot -= a * 0.7 * (1 - c) * Math.max(0, -s);
          b.len *= 1 + 0.055 * a * (i === 2 ? 0.5 : 1) * s;
        });
        if (st.mode === 'bob') {
          L.bars.forEach((b, i) => { b.len *= 1 + 0.05 * a * (i % 2 ? 0.7 : 1) * s; });
          L.tilt += 1.4 * a * st.dir * Math.sin((u - st.t0) * st.f * 0.5);
        } else if (st.mode === 'lean') {
          L.bars.forEach((b, i) => { b.a += st.dir * 2.4 * a * s * (i === 2 ? 0.45 : 1); });
          L.tilt += st.dir * 2.2 * a * s;
        } else {
          L.bars[0].a += -3.2 * a * s; L.bars[4].a += 3.2 * a * s;
          L.bars[0].len *= 1 + 0.06 * a * s; L.bars[4].len *= 1 - 0.06 * a * s;
          L.tilt += 1.2 * a * st.dir * Math.sin((u - st.t0) * st.f + 1.2);
        }
        const sq = 1 - 0.3 * a * Math.abs(s);
        L.eyes.l.h *= sq; L.eyes.r.h *= sq;
        L.eyes.l.w *= 1 + 0.06 * a; L.eyes.r.w *= 1 + 0.06 * a;
      }
    },

    /* sadness: wide, thin eyes that slump down; long sighs; a heavy weight shift */
    sad: {
      init: st => { st.sigh = R(1.2, 2.4); st.gx = 0; st.gy = 0.6; st.gt = 0; st.lid = R(2, 4); st.dr = R(2.5, 5); st.d = 0; },
      step(L, st, u, dt) {
        if (u > st.sigh) { st.s0 = u; st.sdur = R(2.4, 3.4); st.sigh = u + st.sdur + R(1.8, 4); }
        let e = 0;
        if (st.s0 != null) { const t = (u - st.s0) / st.sdur; if (t >= 0 && t <= 1) e = t < 0.3 ? sm(t / 0.3) : sm(1 - (t - 0.3) / 0.7); }
        L.bars.forEach((b, i) => { b.len *= 1 + (i === 2 ? 0.07 : 0.04) * e; });
        L.bars[0].a += 3.4 * e; L.bars[4].a -= 3.4 * e;
        L.bars[0].bot -= 0.9 * e; L.bars[4].bot -= 0.9 * e; L.bars[2].bot += 1.7 * e;
        L.gaze.y += 0.8 * e; L.tilt += -1.6 * e;
        L.tilt += 1.7 * Math.sin(u * 0.24) + 0.6 * Math.sin(u * 0.11 + 1);
        L.bars[0].len *= 1 + 0.03 * Math.sin(u * 0.42); L.bars[4].len *= 1 - 0.03 * Math.sin(u * 0.42);
        L.bars[2].bot += 0.5 + 0.5 * Math.sin(u * 0.5);
        if (u > st.gt) { st.gt = u + R(1.6, 3.4); st.gx = R(-1.1, 1.1); st.gy = R(0.5, 1.3); }
        L.gaze.x += st.gx * 0.7; L.gaze.y += st.gy * 0.5;
        /* the eyes carry it: always wider and thinner than neutral, and every so
           often they lump right down into a flat, heavy slit */
        if (u > st.dr) { st.d0 = u; st.ddur = R(1.6, 2.8); st.dr = u + st.ddur + R(1.4, 3.6); st.damt = R(0.6, 1); }
        let d = 0;
        if (st.d0 != null) { const t = (u - st.d0) / st.ddur; if (t >= 0 && t <= 1) d = (t < 0.35 ? sm(t / 0.35) : sm(1 - (t - 0.35) / 0.65)) * st.damt; }
        st.d = damp(st.d, d, dt, 6);
        const wide = 1.2 + 0.34 * st.d + 0.05 * Math.sin(u * 0.6) + 0.16 * e;
        const thin = 0.72 - 0.34 * st.d - 0.12 * e;
        L.eyes.l.w *= wide; L.eyes.r.w *= wide;
        L.eyes.l.h *= Math.max(0.18, thin); L.eyes.r.h *= Math.max(0.18, thin);
        L.eyes.l.cy += 0.7 * e + 1.9 * st.d + 0.35 * Math.sin(u * 0.33);
        L.eyes.r.cy += 0.7 * e + 1.9 * st.d + 0.35 * Math.sin(u * 0.33);
        L.eyes.l.rot += 5 * st.d + 2 * e; L.eyes.r.rot += -5 * st.d - 2 * e;
        L.eyes.l.rx *= 1 + 0.5 * st.d; L.eyes.r.rx *= 1 + 0.5 * st.d;
        if (u > st.lid) { st.l0 = u; st.lid = u + R(3, 6); }
        if (st.l0 != null) { const lt = (u - st.l0) / 1.2; if (lt >= 0 && lt <= 1) { const dd = bump(lt); L.eyes.l.h *= 1 - 0.78 * dd; L.eyes.r.h *= 1 - 0.78 * dd; } }
      }
    },

    'scratch-l': scratchArm(0),
    'scratch-r': scratchArm(4),
    scratch: scratchArm(0),

    /* pondering: the ember travels the mark and the eyes withdraw — small, high,
       rolled back into the head — then swim forward again. */
    spark: {
      init: st => { st.t = R(1.4, 2.6); st.w = 0; st.dur = 2.4; },
      step(L, st, u, dt) {
        const pos = ((u * 1.8) % 7.4) - 1;
        let mg = 0; const G = [];
        L.bars.forEach((b, i) => { const g = Math.exp(-((i - pos) ** 2) / 0.55); G[i] = g; if (g > mg) mg = g; b.len *= 1 + 0.36 * g; b.w += 1.1 * g; b.op = 0.9 + 0.1 * g; });
        /* each eye rises with its own bar, and the gaze lifts with the ember */
        L.eyes.l.cy -= 3.2 * G[1]; L.eyes.r.cy -= 3.2 * G[3];
        L.eyes.l.h *= 1 + 0.12 * G[1]; L.eyes.r.h *= 1 + 0.12 * G[3];
        L.gaze.y -= 1.2 * mg;
        L.tilt += 1.2 * Math.sin(u * 0.6);
        L.glow = 0.3 + 0.55 * mg;
        if (u > st.t) { st.i0 = u; st.dur = R(1.8, 3.2); st.t = u + st.dur + R(1.2, 3); st.amt = R(0.7, 1); }
        let inw = 0;
        if (st.i0 != null) { const t = (u - st.i0) / st.dur; if (t >= 0 && t <= 1) inw = (t < 0.4 ? sm(t / 0.4) : sm(1 - (t - 0.4) / 0.6)) * st.amt; }
        st.w = damp(st.w, inw, dt, 4);
        const k = st.w;
        /* withdrawn: shrunk on both axes, lifted, turned up and away */
        const shrink = 1 - 0.55 * k;
        L.eyes.l.h *= shrink * (1 - 0.06 * mg); L.eyes.r.h *= shrink * (1 - 0.06 * mg);
        L.eyes.l.w *= 1 - 0.3 * k; L.eyes.r.w *= 1 - 0.3 * k;
        L.eyes.l.cy -= 1.5 * k; L.eyes.r.cy -= 1.5 * k;
        L.eyes.l.rot += 6 * k; L.eyes.r.rot -= 6 * k;
        L.gaze.y += -1.5 * k + 0.25 * Math.sin(u * 0.7);
        L.gaze.x += clampAbs((pos - 2) * 0.5, 1.1) * (1 - 0.75 * k) + 0.35 * k * Math.sin(u * 0.45);
        L.bars.forEach((b, i) => { const c = Math.abs(i - 2) / 2; b.bot += 0.6 * c * k; });
      }
    },

    /* shock: one hard hit, a fast ring-out, then a surprised IDLE — it relaxes but
       never returns to neutral, and now and then it takes a smaller second look. */
    shock: {
      init: st => { st.h0 = 0.12; st.k = 1; st.bl = R(1.8, 3.2); st.re = R(7, 13); st.gt = 0; st.gx = 0; st.gy = 0; },
      step(L, st, u) {
        L.ease = 0.42;
        if (u > st.re) { st.h0 = u; st.k = R(0.3, 0.55); st.re = u + R(7, 14); }
        const t = Math.max(0, u - st.h0), k = st.k;
        const pop = Math.exp(-t * 2.2) * k, ring = t < 2.6 ? Math.exp(-t * 3.2) * Math.cos(t * 16) * k : 0;
        const relax = Math.exp(-t * 0.6);
        const settle = 0.8 + 0.2 * relax;
        L.eyes.l.h *= settle + 0.34 * pop + 0.1 * ring; L.eyes.r.h *= settle + 0.34 * pop + 0.1 * ring;
        L.eyes.l.w *= 1 + 0.07 * pop; L.eyes.r.w *= 1 + 0.07 * pop;
        L.bars[0].a -= 8 * pop; L.bars[4].a += 8 * pop;
        L.bars.forEach((b, i) => { b.len *= 1 + (i === 2 ? 0.1 : 0.07) * pop + 0.02 * ring; });
        const mouth = 0.5 + 0.5 * relax;
        L.bars.forEach((b, i) => { const c = 1 - Math.abs(i - 2) / 2; b.bot *= mouth + 0.12 * c; b.bot += (2.6 * c + 0.4) * pop; });
        L.gaze.y += -1 * pop + 0.5 * ring; L.tilt += 1.8 * ring;
        /* the held-breath idle */
        L.eyes.l.h *= 1 + 0.05 * Math.sin(u * 3.1); L.eyes.r.h *= 1 + 0.05 * Math.sin(u * 3.1 + 0.4);
        L.bars.forEach((b, i) => { b.len *= 1 + 0.012 * Math.sin(u * 1.5 + i * 0.5); });
        if (u > st.gt) { st.gt = u + R(0.9, 2.4); st.gx = R(-0.9, 0.9); st.gy = R(-0.5, 0.5); }
        L.gaze.x += st.gx * 0.55 + 0.2 * Math.sin(u * 1.7 + 0.8);
        L.gaze.y += st.gy * 0.4 + 0.25 * Math.sin(u * 2.2);
        L.tilt += 1.1 * Math.sin(u * 0.42);
        if (u > st.bl) { st.b0 = u; st.bl = u + R(2.6, 5.4); }
        if (st.b0 != null) { const bt = u - st.b0; if (bt >= 0 && bt < 0.14) { const d = 1 - Math.abs(bt / 0.07 - 1); L.eyes.l.h *= 1 - 0.85 * d; L.eyes.r.h *= 1 - 0.85 * d; } }
      }
    },

    /* looking: neutral mark that comes alive — a smile that fades in and out, eyes
       that travel to any angle. If the host calls .lookAt(x, y) it TRACKS instead. */
    look: {
      init: st => { st.t = 0; st.x = 0; st.y = 0; st.sx = 0; st.sy = 0; st.hx = 0; st.hy = 0; st.sml = 0; st.smt = 0; st.smTgt = 0.3; st.jt = 0; st.jx = 0; st.jy = 0; st.bl = R(2, 4); },
      step(L, st, u, dt, self) {
        L.ease = 0.5;
        const tr = self && self.track && (performance.now() - self.track.at < 800) ? self.track : null;
        let tx, ty;
        if (tr) { tx = clampAbs(tr.x, 1.15); ty = clampAbs(tr.y, 1.25); st.t = u + 0.5; }
        else {
          if (u > st.t) { st.t = u + R(0.9, 2.2); st.x = R(-1.15, 1.15); st.y = R(-1.2, 1.15); }
          tx = st.x; ty = st.y;
        }
        st.sx = damp(st.sx, tx, dt, tr ? 7 : 5); st.sy = damp(st.sy, ty, dt, tr ? 7 : 5);
        if (u > st.jt) { st.jt = u + R(0.5, 1.4); st.jx = R(-0.1, 0.1); st.jy = R(-0.08, 0.08); }
        L.gaze.x += clampAbs(st.sx + st.jx, 1.2);
        L.gaze.y += clampAbs(st.sy * 1.5 + st.jy + 0.12 * Math.sin(u * 0.7), 2.6);
        /* the head arrives a beat after the eyes */
        st.hx = damp(st.hx, st.sx, dt, 2.4); st.hy = damp(st.hy, st.sy, dt, 2.2);
        L.tilt += st.hx * 5 + 0.7 * Math.sin(u * 0.38);
        L.bars.forEach((b, i) => {
          b.a += st.hx * (i === 2 ? 0.35 : 1.1);
          b.x += st.hx * 0.55 * (i === 2 ? 0.4 : 1);
          b.len *= 1 + 0.02 * Math.sin(u * 0.8 + i * 0.3) - 0.03 * st.hy;
        });
        /* eyes read the angle: rounder looking up, narrower looking down */
        const up = Math.max(0, -st.sy), dn = Math.max(0, st.sy);
        L.eyes.l.h *= 1 + 0.16 * up - 0.22 * dn; L.eyes.r.h *= 1 + 0.16 * up - 0.22 * dn;
        L.eyes.l.cy += 0.5 * dn; L.eyes.r.cy += 0.5 * dn;
        if (st.sx > 0.35) L.eyes.l.w *= 0.92; else if (st.sx < -0.35) L.eyes.r.w *= 0.92;
        /* a smile that grows when something has its attention */
        if (u > st.smt) { st.smt = u + R(1.8, 4); st.smTgt = Math.random() < 0.45 ? R(0.35, 0.7) : R(0, 0.15); }
        const want = tr ? 0.7 : st.smTgt;
        st.sml = damp(st.sml, want, dt, 1.7);
        const m = st.sml;
        L.bars.forEach((b, i) => { const c = Math.abs(i - 2) / 2; b.bot += (0.1 + 1.5 * c) * m; });
        L.bars[0].a += -1.2 * m; L.bars[4].a += 1.2 * m;
        L.eyes.l.h *= 1 - 0.1 * m; L.eyes.r.h *= 1 - 0.1 * m;
      }
    },

    /* sleeping: the neutral mark, only breathing — lids shut, head leaned, long slow
       swells with the odd deeper sigh and a rare twitch. */
    sleep: {
      init: st => { st.sigh = R(4, 9); st.tw = R(6, 14); st.lean = R(0.7, 1); st.side = Math.random() < 0.5 ? -1 : 1; st.pk = R(5, 11); st.pe = 'l'; },
      step(L, st, u) {
        const br = Math.sin(u * 0.62), br2 = Math.sin(u * 0.62 + 0.5);
        if (u > st.sigh) { st.s0 = u; st.sigh = u + R(7, 14); }
        let e = 0;
        if (st.s0 != null) { const t = (u - st.s0) / 3.2; if (t >= 0 && t <= 1) e = t < 0.35 ? sm(t / 0.35) : sm(1 - (t - 0.35) / 0.65); }
        L.bars.forEach((b, i) => {
          const c = Math.abs(i - 2) / 2;
          b.len *= 1 + (0.03 + 0.035 * (1 - c)) * br + 0.05 * e;
          b.bot += 0.35 * (1 - c) * (0.5 + 0.5 * br2) + 0.5 * e * (1 - c);
        });
        L.bars[0].a += 2.6 * st.side * st.lean + 0.5 * br; L.bars[4].a += 2.6 * st.side * st.lean - 0.5 * br;
        L.bars[0].len *= 0.97; L.bars[4].len *= 0.97;
        L.tilt += 5.5 * st.side * st.lean + 0.9 * Math.sin(u * 0.31) + 0.7 * e * st.side;
        /* lids: shut, with the faintest movement underneath */
        const lid = 1 + 0.1 * br + 0.18 * e;
        L.eyes.l.h *= lid; L.eyes.r.h *= lid;
        L.eyes.l.cy += 0.25 * br2; L.eyes.r.cy += 0.25 * br2;
        L.gaze.x += 0.1 * Math.sin(u * 0.27);
        if (u > st.tw) { st.t0 = u; st.tw = u + R(8, 18); st.tside = Math.random() < 0.5 ? 0 : 4; }
        if (st.t0 != null) { const t = (u - st.t0) / 0.5; if (t >= 0 && t <= 1) { const d = bump(t);
          L.bars[st.tside].a += 4 * d; L.bars[st.tside].len *= 1 + 0.05 * d; L.tilt += 0.8 * d * (st.tside === 0 ? -1 : 1); } }
        /* every so often ONE eye cracks open to check whether anything is happening */
        if (u > st.pk) { st.p0 = u; st.pdur = R(1.4, 2.6); st.pk = u + st.pdur + R(6, 14); st.pe = Math.random() < 0.5 ? 'l' : 'r'; st.pg = R(-0.7, 0.7); }
        if (st.p0 != null) {
          const t = (u - st.p0) / st.pdur;
          if (t >= 0 && t <= 1) {
            const d = t < 0.22 ? sm(t / 0.22) : t > 0.78 ? sm(1 - (t - 0.78) / 0.22) : 1;
            const eye = st.pe === 'l' ? L.eyes.l : L.eyes.r;
            eye.h *= 1 + 3.4 * d; eye.w *= 1 - 0.06 * d; eye.rx *= 1 + 1.4 * d;
            eye.cy -= 0.5 * d;
            L.gaze.x += st.pg * d * 0.8; L.gaze.y += -0.25 * d;
            L.tilt += -0.9 * d * st.side;
            L.bars.forEach((b, i) => { b.len *= 1 + 0.012 * d * (i === 2 ? 1 : 0.5); });
          }
        }
      }
    },

    wave: waveArm(0, false),
    'wave-loop': waveArm(0, true),

    /* magic: the right arm becomes a wand — long, bowed, sweeping through the air —
       and the sparks are thrown from its TIP, trailing the direction it travels. */
    magic: {
      init: st => { st.p = []; st.acc = 0; st.w = 0; st.px = null; st.py = null; st.vx = 0; st.vy = 0; },
      step(L, st, u, dt, self) {
        st.w = damp(st.w, 1, dt, 1.5);
        const w = sm(st.w), b = L.bars[4];
        const s1 = Math.sin(u * 1.15), s2 = Math.sin(u * 0.72 + 1.1), s3 = Math.sin(u * 2.4 + 0.5);
        b.len += (27 - b.len) * w; b.bot += (12 - b.bot) * w;
        /* rigid: the wand is dead straight and swings from the shoulder only */
        b.a += ((10 + 12 * s1 + 1.6 * s3) - b.a) * w;
        b.b1 += (0 - b.b1) * w; b.b2 += (0 - b.b2) * w; b.b3 += (0 - b.b3) * w;
        b.w += 0.4 * w;
        L.bars[0].a += (-4 + 4 * s2) * w; L.bars[0].len *= 1 + 0.05 * w * s2;
        L.bars.forEach((bb, i) => { if (i !== 4) { bb.len *= 1 + 0.05 * Math.sin(u * 1.4 - i * 0.7); bb.op = 0.92 + 0.08 * Math.sin(u * 2.3 - i * 0.85); } });
        L.tilt += (-1 + 2.2 * s1) * w;
        const mouth = 0.55 + 0.45 * Math.sin(u * 0.8);
        L.bars.forEach((bb, i) => { const c = Math.abs(i - 2) / 2; bb.bot += i === 4 ? 0 : (0.4 + 1.8 * c) * mouth * w; });
        /* the real, drawn tip of the wand */
        const c4 = self && self.cur && self.cur.bars[4];
        let tx = XS[4], ty = FLOOR - 30;
        if (c4) {
          const rad = c4.a * Math.PI / 180, px = c4.b3, py = -c4.len;
          tx = XS[4] + c4.x + px * Math.cos(rad) - py * Math.sin(rad);
          ty = FLOOR + c4.dy + px * Math.sin(rad) + py * Math.cos(rad);
        }
        if (st.px != null) { st.vx = damp(st.vx, (tx - st.px) / Math.max(dt, 0.001), dt, 12); st.vy = damp(st.vy, (ty - st.py) / Math.max(dt, 0.001), dt, 12); }
        const lx = st.px == null ? tx : st.px, ly = st.py == null ? ty : st.py;
        st.px = tx; st.py = ty;
        const speed = Math.hypot(st.vx, st.vy);
        L.eyes.l.h *= 1 + 0.12 * Math.sin(u * 1.9); L.eyes.r.h *= 1 + 0.12 * Math.sin(u * 1.9 + 0.6);
        L.gaze.x += clampAbs((tx - 32) / 16, 1.15) * w;
        L.gaze.y += clampAbs((ty - 30) / 12, 1.4) * w;
        L.glow = 0.35 + 0.5 * Math.min(1, speed / 26);
        /* emit along the stroke the tip just swept, so fast sweeps leave a ribbon */
        st.acc += dt * (16 + Math.min(46, speed * 1.5)) * w;
        while (st.acc > 1) {
          st.acc -= 1;
          const f = Math.random();
          const ex = lx + (tx - lx) * f + R(-0.5, 0.5), ey = ly + (ty - ly) * f + R(-0.5, 0.5);
          st.p.push({
            x: ex, y: ey,
            vx: st.vx * R(0.08, 0.22) + R(-3, 3), vy: st.vy * R(0.08, 0.22) + R(-7, -1),
            r: R(0.35, 1.25), life: 0, dur: R(0.7, 1.7), sp: Math.random() < 0.3, rot0: R(0, 360), spin: R(-140, 140)
          });
        }
        for (const q of st.p) { q.life += dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 4.5 * dt; q.vx *= 0.972; q.vy *= 0.985; }
        if (st.p.length > 70) st.p.splice(0, st.p.length - 70);
        st.p = st.p.filter(q => q.life < q.dur);
        self.paintFx(st.p.map(q => { const t = q.life / q.dur; return { x: q.x, y: q.y, rot: q.rot0 + q.spin * q.life, r: q.r * (q.sp ? 1.7 : 1) * (1 - 0.3 * t) * (1 + 0.3 * Math.sin(q.life * 15)), o: bump(t) * 0.95 }; }));
      }
    }
  };

  const mk = o => {
    const s = clone(DEFAULTS);
    for (const k of ['len', 'bot', 'a', 'b1', 'b2', 'b3', 'w', 'x', 'dy', 'op', 'swayAmp', 'swaySpeed', 'swayPhase', 'pulseAmp', 'pulseSpeed'])
      if (o[k]) o[k].forEach((v, i) => { if (v != null) s.bars[i][k] = v; });
    if (o.eyes) { s.eyes.l = { ...s.eyes.l, ...o.eyes }; s.eyes.r = { ...s.eyes.r, ...o.eyes }; }
    if (o.eyeL) s.eyes.l = { ...s.eyes.l, ...o.eyeL };
    if (o.eyeR) s.eyes.r = { ...s.eyes.r, ...o.eyeR };
    if (o.blink) s.blink = { ...s.blink, ...o.blink };
    if (o.gaze) s.gaze = { ...s.gaze, ...o.gaze };
    for (const k of ['tilt', 'tiltAmp', 'tiltSpeed', 'ease', 'anim', 'morphIn']) if (o[k] != null) s[k] = o[k];
    return s;
  };

  /* Every preset is a resting POSE (bars + eyes) plus the behaviour that lives on it. */
  const PRESETS = {
    neutral: mk({
      pulseAmp: [0.022, 0.014, 0.018, 0.014, 0.022], pulseSpeed: [0.7, 0.7, 0.7, 0.7, 0.7],
      gaze: { ampX: 0.35, ampY: 0.2, speed: 0.32 }
    }),
    smiling: mk({
      bot: [4.4, 1.4, 0, 1.4, 4.4], a: [-4, 0, 0, 0, 4],
      eyes: { w: 4, h: 5.8, cy: 32.2 }, blink: { min: 3, max: 7 }, ease: 0.2, anim: 'chuckle'
    }),
    unhappy: mk({
      len: [12.5, 22, 27, 22, 12.5], bot: [0, 1.6, 4.6, 1.6, 0], a: [5, 0, 0, 0, -5],
      eyes: { w: 4.1, h: 6.6, cy: 34.2 }, eyeL: { rot: 13 }, eyeR: { rot: -13 },
      gaze: { y: 0.9 }, tilt: -2, blink: { min: 4, max: 9 }, anim: 'sad'
    }),
    thinkingL: mk({
      len: [13, 22, 27, 22, 15], bot: [1.5, 0.6, 2.4, 3.4, 1.5],
      eyeL: { w: 4, h: 6, cy: 32.4, rot: 4 }, eyeR: { w: 4, h: 6.9, cy: 32.6, rot: 4 },
      blink: { min: 3, max: 7 }, anim: 'scratch-l'
    }),
    thinkingR: mk({
      len: [15, 22, 27, 22, 13], bot: [1.5, 3.4, 2.4, 0.6, 1.5],
      eyeL: { w: 4, h: 6.9, cy: 32.6, rot: -4 }, eyeR: { w: 4, h: 6, cy: 32.4, rot: -4 },
      blink: { min: 3, max: 7 }, anim: 'scratch-r'
    }),
    pondering: mk({
      bot: [2.4, 1, 0.6, 1, 2.4],
      eyes: { w: 4, h: 6.6, cy: 32.6 }, blink: { min: 3, max: 6.5 }, anim: 'spark'
    }),
    looking: mk({
      bot: [0.6, 0.2, 0, 0.2, 0.6], eyes: { w: 4.1, h: 7.6, cy: 33 }, ease: 0.5, anim: 'look'
    }),
    sleeping: mk({
      len: [14, 21, 25.5, 21, 14], bot: [0.4, 0.2, 0, 0.2, 0.4],
      eyes: { w: 4.3, h: 1.25, cy: 34.2, rx: 0.6 }, blink: { on: 0 },
      ease: 0.1, morphIn: 1.1, anim: 'sleep'
    }),
    surprised: mk({
      len: [18, 22, 27, 22, 18], bot: [1.5, 4.6, 7.4, 4.6, 1.5], a: [-11, 0, 0, 0, 11],
      eyes: { w: 4.2, h: 11, cy: 31.4, rx: 2 }, blink: { on: 0 }, ease: 0.45, morphIn: 0.14, anim: 'shock'
    }),
    waving: mk({
      bot: [4.6, 1.8, 0, 1.8, 4.6], a: [-4, 0, 0, 0, 4],
      eyes: { w: 4, h: 6, cy: 32.3 }, anim: 'wave'
    }),
    wavingLoop: mk({
      bot: [4.6, 1.8, 0, 1.8, 4.6], a: [-4, 0, 0, 0, 4],
      eyes: { w: 4, h: 6, cy: 32.3 }, anim: 'wave-loop'
    }),
    magic: mk({
      bot: [3.4, 1.2, 0, 1.2, 3.4], a: [-5, 0, 0, 0, 5],
      eyes: { w: 4, h: 7, cy: 32.1 }, blink: { min: 3, max: 7 }, anim: 'magic'
    })
  };

  /* ---------- colour: same three-stop fade shape as the gold mark ---------- */
  const GOLD = ['#fff0c9', '#ffd074', '#ff9d2e'];
  const MID_T = 0.42, CHROMA_BOW = 1.22; // measured off the gold fade
  const s2l = v => v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  const l2s = v => v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
  const hex2rgb = h => { h = h.replace('#', ''); if (h.length === 3) h = [...h].map(c => c + c).join(''); const n = parseInt(h, 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
  function rgb2oklch(r, g, b) {
    r = s2l(r); g = s2l(g); b = s2l(b);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
    const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    const Bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    return [L, Math.hypot(A, Bb), (Math.atan2(Bb, A) * 180 / Math.PI + 360) % 360];
  }
  function oklch2rgb(L, C, H) {
    const h = H * Math.PI / 180, A = C * Math.cos(h), Bb = C * Math.sin(h);
    const l = (L + 0.3963377774 * A + 0.2158037573 * Bb) ** 3;
    const m = (L - 0.1055613458 * A - 0.0638541728 * Bb) ** 3;
    const s = (L - 0.0894841775 * A - 1.291485548 * Bb) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  }
  function oklch2hex(L, C, H) {
    let rgb = oklch2rgb(L, C, H), i = 0;
    while (i++ < 64 && rgb.some(v => v < -0.002 || v > 1.002)) { C *= 0.96; rgb = oklch2rgb(L, C, H); }
    return '#' + rgb.map(v => Math.round(Math.max(0, Math.min(1, l2s(Math.max(0, Math.min(1, v))))) * 255).toString(16).padStart(2, '0')).join('');
  }
  /* Two picked colours → three stops carrying the gold fade's curve:
     lightness rides linearly, chroma bows up through the middle, hue takes the short arc. */
  function fadeFromTwo(a, b) {
    const A = rgb2oklch(...hex2rgb(a)), Z = rgb2oklch(...hex2rgb(b));
    let dh = Z[2] - A[2]; if (dh > 180) dh -= 360; if (dh < -180) dh += 360;
    const L = A[0] + (Z[0] - A[0]) * MID_T;
    const C = (A[1] + (Z[1] - A[1]) * MID_T) * CHROMA_BOW;
    return [a, oklch2hex(L, C, A[2] + dh * MID_T), b];
  }
  window.HearthFade = { GOLD, fadeFromTwo, fromHex: hex2rgb, rgb2oklch, oklch2hex };
  window.HearthFaceDefaults = DEFAULTS;
  window.HearthFacePresets = PRESETS;
  window.HearthFaceBehaviours = Object.keys(BEHAVIOURS);

  const merge = (base, over) => {
    const out = Array.isArray(base) ? base.slice() : { ...base };
    for (const k in over) {
      const v = over[k];
      out[k] = v && typeof v === 'object' && base[k] && typeof base[k] === 'object' ? merge(base[k], v) : v;
    }
    return out;
  };
  const lerp = (a, b, w) => a + (b - a) * w;
  const mixL = (A, B, w) => {
    const O = {
      ease: lerp(A.ease, B.ease, w), tilt: lerp(A.tilt, B.tilt, w),
      tiltAmp: lerp(A.tiltAmp, B.tiltAmp, w), tiltSpeed: lerp(A.tiltSpeed, B.tiltSpeed, w),
      glow: lerp(A.glow || 0, B.glow || 0, w),
      bars: A.bars.map((a, i) => { const b = B.bars[i], o = {}; for (const k in a) o[k] = lerp(a[k], b[k], w); return o; }),
      eyes: { l: {}, r: {} }, blink: {}, gaze: {}
    };
    for (const side of ['l', 'r']) for (const k in A.eyes[side]) O.eyes[side][k] = lerp(A.eyes[side][k], B.eyes[side][k], w);
    for (const k in A.blink) O.blink[k] = lerp(A.blink[k], B.blink[k], w);
    O.blink.on = w < 0.5 ? A.blink.on : B.blink.on;
    for (const k in A.gaze) O.gaze[k] = lerp(A.gaze[k], B.gaze[k], w);
    return O;
  };
  const live = s => ({
    ease: s.ease, tilt: s.tilt, tiltAmp: s.tiltAmp, tiltSpeed: s.tiltSpeed, glow: 0,
    bars: s.bars.map(b => ({ ...b })), eyes: { l: { ...s.eyes.l }, r: { ...s.eyes.r } },
    blink: { ...s.blink }, gaze: { ...s.gaze }
  });

  /* the eye colour used when the avatar sits on a light surface (the holes would
     otherwise show the light page through). A warm near-black, not pure #000. */
  const INK = '#2a1a0d';
  const FX = 80;
  /* a four-point sparkle, unit sized: the particle shape the wand throws */
  const STAR = 'M0 -1 C 0.12 -0.34 0.34 -0.12 1 0 C 0.34 0.12 0.12 0.34 0 1 C -0.12 0.34 -0.34 0.12 -1 0 C -0.34 -0.12 -0.12 -0.34 0 -1 Z';
  let uid = 0;
  class HearthFace extends HTMLElement {
    static get observedAttributes() { return ['spec', 'stops', 'size', 'eye-ink']; }
    connectedCallback() {
      if (!this.root) this.build();
      this.sync();
      this.syncInk();
      /* the eyes are true holes, so on a LIGHT surface they would read light. Backing
         plates sit under the mark and keep them dark; on a dark surface they stay off
         and the eyes are real holes again. Re-checked whenever the theme can change. */
      this._onScheme = () => this.syncInk();
      this._mq = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)');
      if (this._mq) (this._mq.addEventListener || this._mq.addListener).call(this._mq, 'change', this._onScheme);
      this._mo = new MutationObserver(() => this.syncInk());
      for (const n of [document.documentElement, document.body])
        if (n) this._mo.observe(n, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
    }
    disconnectedCallback() {
      cancelAnimationFrame(this.raf); this.raf = 0;
      if (this._mq) (this._mq.removeEventListener || this._mq.removeListener).call(this._mq, 'change', this._onScheme);
      if (this._mo) this._mo.disconnect();
    }
    /* the effective backdrop: first ancestor with a non-transparent background, across
       shadow boundaries. Returns null when nothing opaque is found. */
    backdrop() {
      let n = this;
      while (n) {
        if (n.nodeType === 1) {
          const c = getComputedStyle(n).backgroundColor;
          const m = c && c.match(/rgba?\(([^)]+)\)/);
          if (m) {
            const p = m[1].split(',').map(Number);
            if (p.length < 4 || p[3] > 0.5) return p;
          }
        }
        n = n.parentNode || n.host;
      }
      return null;
    }
    syncInk() {
      if (!this.ink) return;
      const set = this.getAttribute('eye-ink');
      if (set) { this.ink.setAttribute('fill', set === 'none' ? 'none' : set); return; }
      const p = this.backdrop();
      const lum = p ? (0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]) / 255 : 0;
      this.ink.setAttribute('fill', lum > 0.55 ? INK : 'none');
    }
    attributeChangedCallback() { if (this.root) this.sync(); }
    build() {
      const id = 'hf' + (uid++); this.gid = id + 'g'; this.mid = id + 'm';
      this.root = this.attachShadow({ mode: 'open' });
      this.root.innerHTML = `<style>:host{display:inline-flex;line-height:0}svg{display:block;overflow:visible;transform-origin:50% 92%}</style>
<svg viewBox="1 2 62 48" fill="none" aria-hidden="true"><defs>
<linearGradient id="${this.gid}" x1="32" y1="12" x2="32" y2="46" gradientUnits="userSpaceOnUse"><stop offset="0"/><stop offset="${MID_T}"/><stop offset="1"/></linearGradient>
<mask id="${this.mid}" maskUnits="userSpaceOnUse" x="-8" y="-8" width="80" height="80">
<g stroke="#fff" stroke-linecap="round" fill="none">${'<path/>'.repeat(5)}</g>
<rect class="eyeL" fill="#000"/><rect class="eyeR" fill="#000"/></mask>
</defs><g class="ink" fill="none"><rect class="eyeLb"/><rect class="eyeRb"/></g>
<rect x="-8" y="-8" width="80" height="80" fill="url(#${this.gid})" mask="url(#${this.mid})"/>
<g class="fx">${`<path d="${STAR}" opacity="0" fill="url(#${this.gid})"/>`.repeat(FX)}</g></svg>`;
      this.svg = this.root.querySelector('svg');
      this.stopEls = [...this.root.querySelectorAll('stop')];
      this.barEls = [...this.root.querySelectorAll('mask path')];
      this.fxPool = [...this.root.querySelectorAll('.fx path')];
      this.eL = this.root.querySelector('.eyeL'); this.eR = this.root.querySelector('.eyeR');
      this.ink = this.root.querySelector('.ink');
      this.eLb = this.root.querySelector('.eyeLb'); this.eRb = this.root.querySelector('.eyeRb');
      this.spec = clone(DEFAULTS);
      this.cur = null; this.layers = []; this.fxLive = 0; this._fx = [];
      this.blinkAt = 2 + Math.random() * 3;
      this.t0 = performance.now(); this.last = this.t0;
    }
    /* every expression change becomes a LAYER that fades in over the old one, so a
       morph can start at any instant — even in the middle of another morph. */
    morphDur() { const v = parseFloat(this.getAttribute('morph')); return isFinite(v) && v >= 0 ? v : 0.75; }
    layerFor(spec, u, dur) {
      const anim = spec.anim || null, bs = {}, beh = BEHAVIOURS[anim];
      if (beh && beh.init) beh.init(bs);
      return { spec, anim, bs, t0: u, w: 0, dur: dur == null ? this.morphDur() : dur, fx: [] };
    }
    now() { return (performance.now() - (this.t0 || performance.now())) / 1000; }
    morphTo(target, secs) {
      const spec = typeof target === 'string' ? PRESETS[target] : target;
      if (!spec) return;
      this.spec = merge(DEFAULTS, clone(spec));
      const l = this.layerFor(this.spec, this.now(), secs != null ? secs : (this.spec.morphIn || null));
      if (!this.layers.length) { l.w = 1; this.layers = [l]; }
      else { this.layers.push(l); if (this.layers.length > 4) this.layers.splice(0, this.layers.length - 4); }
      if (!this.raf) this.loop();
    }
    lookAt(x, y) { this.track = { x, y, at: performance.now() }; }
    clearLook() { this.track = null; }
    sync() {
      const s = Number(this.getAttribute('size') || 120);
      this.svg.setAttribute('height', (s * 48 / 36).toFixed(1));
      this.svg.setAttribute('width', (s * 62 / 36).toFixed(1));
      try { const raw = this.getAttribute('spec'); if (raw) this.spec = merge(DEFAULTS, JSON.parse(raw)); } catch (e) { }
      const a = this.spec.anim || null;
      const top = this.layers[this.layers.length - 1];
      if (!top) { const l = this.layerFor(this.spec, 0); l.w = 1; this.layers = [l]; }
      else if (a === top.anim) top.spec = this.spec;   /* pose edits stay on the live layer */
      else this.morphTo(this.spec);
      let cols = GOLD;
      try { const raw = this.getAttribute('stops'); if (raw) { const p = JSON.parse(raw); if (Array.isArray(p) && p.length === 3) cols = p; } } catch (e) { }
      cols.forEach((c, i) => this.stopEls[i].setAttribute('stop-color', c));
      if (!this.raf) this.loop();
    }
    paintFx(list) { this._fx = list || []; }
    renderFx(list) {
      if (!list.length && !this.fxLive) return;
      this.fxLive = list.length;
      for (let i = 0; i < FX; i++) {
        const q = list[i], el = this.fxPool[i];
        if (!q) { el.setAttribute('opacity', '0'); continue; }
        const sc = Math.max(0.05, q.r) * 1.7;
        el.setAttribute('transform', `translate(${q.x.toFixed(2)} ${q.y.toFixed(2)}) rotate(${(q.rot || 0).toFixed(1)}) scale(${sc.toFixed(3)})`);
        el.setAttribute('opacity', q.o.toFixed(3));
      }
    }
    loop() { this.raf = requestAnimationFrame(t => { this.tick(t); this.loop(); }); }
    tick(now) {
      const u = (now - this.t0) / 1000, dt = Math.min(0.05, Math.max(0.001, (now - this.last) / 1000));
      this.last = now;
      if (!this.layers.length) { const l0 = this.layerFor(this.spec, u); l0.w = 1; this.layers = [l0]; }
      const layers = this.layers;
      for (let i = 1; i < layers.length; i++) layers[i].w = Math.min(1, layers[i].w + dt / Math.max(0.001, layers[i].dur));
      while (layers.length > 1 && layers[layers.length - 1].w >= 1) layers.splice(0, layers.length - 1);
      let L = null; const ws = [];
      for (let i = 0; i < layers.length; i++) {
        const ly = layers[i], Li = live(ly.spec), beh = BEHAVIOURS[ly.anim];
        this._fx = [];
        if (beh) { try { beh.step(Li, ly.bs, u - ly.t0, dt, this); } catch (e) { } }
        ly.fx = this._fx;
        const w = i === 0 ? 1 : sm(ly.w);
        ws.push(w);
        L = i === 0 ? Li : mixL(L, Li, w);
      }
      const fxOut = [];
      let acc = 1;
      for (let i = layers.length - 1; i >= 0; i--) {
        const al = ws[i] * acc; acc *= (1 - ws[i]);
        if (al > 0.01) for (const q of layers[i].fx) fxOut.push({ x: q.x, y: q.y, r: q.r, rot: q.rot, o: q.o * al });
      }
      this.renderFx(fxOut.slice(0, FX));
      const k = Math.max(0.02, Math.min(1, L.ease));
      const snap = !this.cur;
      if (snap) this.cur = { bars: L.bars.map(b => ({ ...b })), l: { ...L.eyes.l }, r: { ...L.eyes.r } };
      const P = ['len', 'bot', 'a', 'b1', 'b2', 'b3', 'w', 'x', 'dy', 'op'];
      for (let i = 0; i < 5; i++) {
        const b = L.bars[i], c = this.cur.bars[i];
        const t = {
          len: b.len * (1 + (b.pulseAmp || 0) * Math.sin(u * (b.pulseSpeed || 0) + (b.swayPhase || 0))),
          a: b.a + (b.swayAmp || 0) * Math.sin(u * (b.swaySpeed || 0) + (b.swayPhase || 0)),
          bot: b.bot, b1: b.b1, b2: b.b2, b3: b.b3, w: b.w, x: b.x, dy: b.dy, op: b.op
        };
        for (const p of P) c[p] += (t[p] - c[p]) * (snap ? 1 : k);
        const el = this.barEls[i];
        const y0 = -c.bot, span = Math.max(0.4, c.len - c.bot);
        el.setAttribute('d', `M0 ${y0.toFixed(2)} C ${c.b1.toFixed(2)} ${(y0 - span * 0.34).toFixed(2)} ${c.b2.toFixed(2)} ${(y0 - span * 0.7).toFixed(2)} ${c.b3.toFixed(2)} ${(y0 - span).toFixed(2)}`);
        el.setAttribute('transform', `translate(${(XS[i] + c.x).toFixed(2)} ${(FLOOR + c.dy).toFixed(2)}) rotate(${c.a.toFixed(2)})`);
        el.setAttribute('stroke-width', Math.max(0.2, c.w).toFixed(2));
        el.setAttribute('opacity', Math.max(0, Math.min(1, c.op)).toFixed(3));
      }
      const bl = L.blink, g = L.gaze;
      const blinking = bl.on && u > this.blinkAt && u < this.blinkAt + bl.dur;
      if (bl.on && u > this.blinkAt + bl.dur + 0.15) this.blinkAt = u + bl.min + Math.random() * Math.max(0, bl.max - bl.min);
      const gx = Math.max(-1, Math.min(1, g.x + (g.ampX || 0) * Math.sin(u * (g.speed || 0))));
      const gy = g.y + (g.ampY || 0) * Math.sin(u * (g.speed || 0) * 0.71 + 1.1);
      const step = (c, t, blink) => {
        const tgt = { ...t, cx: t.cx + gx, cy: t.cy + gy, h: blink ? Math.min(t.h, bl.closed) : t.h };
        for (const p of ['w', 'h', 'cx', 'cy', 'rx', 'rot']) c[p] += (tgt[p] - c[p]) * (snap ? 1 : k);
      };
      step(this.cur.l, L.eyes.l, blinking); step(this.cur.r, L.eyes.r, blinking);
      const paint = (el, x0, c) => {
        const x = x0 + c.cx;
        el.setAttribute('x', (x - c.w / 2).toFixed(2)); el.setAttribute('y', (c.cy - c.h / 2).toFixed(2));
        el.setAttribute('width', Math.max(0, c.w).toFixed(2)); el.setAttribute('height', Math.max(0, c.h).toFixed(2));
        el.setAttribute('rx', Math.max(0, Math.min(c.rx, c.w / 2, Math.max(0.01, c.h) / 2)).toFixed(2));
        el.setAttribute('transform', `rotate(${c.rot.toFixed(2)} ${x.toFixed(2)} ${c.cy.toFixed(2)})`);
      };
      paint(this.eL, XS[1], this.cur.l); paint(this.eR, XS[3], this.cur.r);
      paint(this.eLb, XS[1], this.cur.l); paint(this.eRb, XS[3], this.cur.r);
      const tilt = (L.tilt || 0) + (L.tiltAmp || 0) * Math.sin(u * (L.tiltSpeed || 0));
      this.svg.style.transform = `rotate(${tilt.toFixed(2)}deg)`;
      if (L.glow > 0.01) this.svg.style.filter = `drop-shadow(0 0 ${(4.5 * L.glow).toFixed(2)}px rgba(255,157,46,${(0.45 * L.glow).toFixed(3)}))`;
      else if (this.svg.style.filter && this.svg.style.filter !== 'none') this.svg.style.filter = 'none';
    }
  }
  if (!customElements.get('hearth-face')) customElements.define('hearth-face', HearthFace);
})();
