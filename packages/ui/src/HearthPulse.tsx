import { useEffect, useId, useRef } from 'react';

export type PulseVariant = 'medley' | 'flame' | 'ember' | 'spark' | 'fan' | 'wave';

export interface HearthPulseProps {
  /** `medley` (the default) drifts randomly between the five behaviours. */
  variant?: PulseVariant;
  /** `idle` is pixel-identical to `<Mark>`; `thinking` animates the same bars. */
  state?: 'idle' | 'thinking';
  /** Mark height in px, the same unit as `<Mark height>`. 15 on the composer rail. */
  size?: number;
  /** Appended after the component's own classes on the root `<svg>`. */
  className?: string;
}

/**
 * Geometry, identical to `<Mark>`: five bars on a `y = 46` floor, heights
 * mirrored around the middle. Each bar is drawn as a cubic rather than a line
 * so it can bow — with all three x-offsets at zero it renders exactly as the
 * straight mark bar, which is what makes `idle` indistinguishable from `<Mark>`.
 */
const BARS = [
  { x: 14, rest: 15 },
  { x: 23, rest: 22 },
  { x: 32, rest: 27 },
  { x: 41, rest: 22 },
  { x: 50, rest: 15 },
] as const;
const FLOOR = 46;
const STROKE = 6;

/** How far one bar has moved from rest. `hs` scales height, `b1`/`b2`/`b3` bow
 *  it (x-offsets in mark units at 34% / 70% / the tip), `hl` is the pale overlay. */
interface Delta {
  hs: number;
  b1: number;
  b2: number;
  b3: number;
  op: number;
  w: number;
  hl: number;
}

type Behaviour = 'flame' | 'ember' | 'spark' | 'fan' | 'wave';

interface BehaviourSpec {
  /** Scales the whole delta, so a behaviour with a period returns to the exact mark. */
  env: (u: number) => number;
  fn: (u: number, i: number, rest: number) => Delta;
}

const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
const smooth = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};

/**
 * The five behaviours. The coefficients came from the design prototype and are
 * the spec, not a starting point — retune them there, not here.
 */
const V: Record<Behaviour, BehaviourSpec> = {
  // A reply being composed: bars soften, lick sideways and lift, then settle
  // back onto the exact mark every 3.4s.
  flame: {
    env: (u) => 0.5 - 0.5 * Math.cos((2 * Math.PI * (u % 3.4)) / 3.4),
    fn: (u, i, _rest) => {
      const p = i * 0.9;
      const s = Math.sin(u * 3.1 + p);
      const s2 = Math.sin(u * 5.3 + p * 1.7);
      return {
        hs: 1 + 0.34 * Math.sin(u * 4.2 + p * 1.3) + 0.1 * s2,
        b1: 0.2 * s,
        b2: 1.5 * s + 0.35 * s2,
        b3: 2.7 * s + 0.9 * s2,
        op: 0.84 + 0.16 * Math.abs(Math.sin(u * 6 + p)),
        w: STROKE - 1.2 * Math.abs(s),
        hl: 0,
      };
    },
  },
  // Background work nobody is waiting on: a slow breath, no change of shape.
  ember: {
    env: () => 1,
    fn: (u, i, _rest) => {
      const p = i * 0.8;
      const s = Math.sin(u * 1.7 + p * 0.75);
      return {
        hs: 1 + 0.17 * Math.sin(u * 2.2 + p),
        b1: 0,
        b2: 0.45 * s,
        b3: 0.8 * s,
        op: 0.72 + 0.28 * (0.5 + 0.5 * Math.sin(u * 2.6 + p * 1.4)),
        w: STROKE,
        hl: 0,
      };
    },
  },
  // Scanning. The travel is carried by the pale highlight overlay — the base
  // bars stay full gold, they are never dimmed to make the ember read.
  spark: {
    env: () => 1,
    fn: (u, i, _rest) => {
      const pos = ((u * 2.1) % 6.6) - 0.8;
      const g = Math.exp(-((i - pos) ** 2) / 0.55);
      return {
        hs: 1 + 0.4 * g,
        b1: 0,
        b2: 0,
        b3: 0,
        op: 0.9 + 0.1 * g,
        w: STROKE + 1.1 * g,
        hl: 0.85 * g,
      };
    },
  },
  // A long reasoning pass: the bars pivot about their feet.
  fan: {
    env: (u) => 0.5 - 0.5 * Math.cos((2 * Math.PI * (u % 2.8)) / 2.8),
    fn: (u, i, rest) => {
      const a = (i - 2) * 0.22 * Math.sin(u * 1.9);
      const tip = rest * Math.sin(a);
      return {
        hs: Math.cos(a),
        b1: tip * 0.2,
        b2: tip * 0.62,
        b3: tip,
        op: 0.86 + 0.14 * Math.cos(a * 2),
        w: STROKE,
        hl: 0,
      };
    },
  },
  // The mark as a level meter: a swell running left to right.
  wave: {
    env: () => 1,
    fn: (u, i, _rest) => {
      const ph = u * 3 - i * 0.85;
      const r = 0.5 + 0.5 * Math.sin(ph);
      return {
        hs: 0.6 + 0.55 * r,
        b1: 0,
        b2: 0.35 * Math.sin(ph),
        b3: 0.6 * Math.sin(ph),
        op: 0.66 + 0.34 * r,
        w: STROKE,
        hl: 0,
      };
    },
  },
};

const POOL: Behaviour[] = ['flame', 'ember', 'spark', 'fan', 'wave'];
/** Medley cross-fade, in seconds. */
const FADE = 1.1;

/** Uniform over the pool, with the one constraint that it cannot repeat `avoid`. */
const pickBehaviour = (avoid?: Behaviour): Behaviour => {
  const roll = (): Behaviour => POOL[(Math.random() * POOL.length) | 0] ?? 'flame';
  let next = roll();
  while (next === avoid) next = roll();
  return next;
};

const barPath = (x: number, rest: number, hs: number, b1: number, b2: number, b3: number) => {
  const h = rest * hs;
  return `M ${x} ${FLOOR} C ${(x + b1).toFixed(2)} ${(FLOOR - h * 0.34).toFixed(2)} ${(x + b2).toFixed(2)} ${(FLOOR - h * 0.7).toFixed(2)} ${(x + b3).toFixed(2)} ${(FLOOR - h).toFixed(2)}`;
};

const enveloped = (k: Behaviour, u: number, i: number, rest: number): Delta => {
  const spec = V[k];
  const d = spec.fn(u, i, rest);
  const e = spec.env(u);
  return {
    hs: 1 + (d.hs - 1) * e,
    b1: d.b1 * e,
    b2: d.b2 * e,
    b3: d.b3 * e,
    op: 1 + (d.op - 1) * e,
    w: STROKE + (d.w - STROKE) * e,
    hl: d.hl * e,
  };
};

/** Cross-fade interpolates the deltas themselves, not opacity, so the bars
 *  never double up or blink at a hand-off. */
const lerp = (a: Delta, b: Delta, w: number): Delta => ({
  hs: a.hs + (b.hs - a.hs) * w,
  b1: a.b1 + (b.b1 - a.b1) * w,
  b2: a.b2 + (b.b2 - a.b2) * w,
  b3: a.b3 + (b.b3 - a.b3) * w,
  op: a.op + (b.op - a.op) * w,
  w: a.w + (b.w - a.w) * w,
  hl: a.hl + (b.hl - a.hl) * w,
});

/**
 * The five-bar mark as the waiting state. At rest it is pixel-identical to
 * `<Mark>`; at `state="thinking"` the *same* five bars move — nothing is ever
 * added to the mark, no spinner, no wisps.
 *
 * Animation is written straight to SVG attributes from a rAF loop, so a running
 * indicator never re-renders React — which matters, because it is mounted
 * inside a transcript that re-renders on every streamed token. The loop cancels
 * itself once the bars have eased back to rest, so an idle one costs zero
 * frames and can be left on screen holding a finished state.
 *
 * `prefers-reduced-motion: reduce` pins it to rest permanently.
 * @category Chat
 */
export function HearthPulse({
  variant = 'medley',
  state = 'idle',
  size = 15,
  className,
}: HearthPulseProps) {
  const uid = useId().replace(/[^\w-]/g, '');
  const svgRef = useRef<SVGSVGElement>(null);
  const bars = useRef<(SVGPathElement | null)[]>([]);
  const highlights = useRef<(SVGPathElement | null)[]>([]);
  const live = useRef({
    mix: 0,
    t0: 0,
    cur: pickBehaviour(),
    nxt: null as Behaviour | null,
    hold: 3.2,
    fadeAt: 0,
  });
  const target = useRef(state);
  const variantRef = useRef(variant);
  const startRef = useRef<() => void>(() => {});

  // Props reach the loop through refs; it reads them per frame rather than
  // being torn down and rebuilt whenever one changes.
  useEffect(() => {
    target.current = state;
    variantRef.current = variant;
  });

  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const L = live.current;
    let frame = 0;

    /** Medley: hold a behaviour, then cross-fade into a different one. Hold
     *  durations are deliberately unaligned with the behaviours' own periods,
     *  so hand-offs land mid-behaviour and a long wait never visibly loops. */
    const schedule = (u: number) => {
      if (!L.nxt && u > L.fadeAt + L.hold) {
        L.nxt = pickBehaviour(L.cur);
        L.fadeAt = u;
      }
      if (L.nxt && u > L.fadeAt + FADE) {
        L.cur = L.nxt;
        L.nxt = null;
        L.hold = 2.6 + Math.random() * 2.4;
        L.fadeAt = u;
      }
      return L.nxt ? smooth((u - L.fadeAt) / FADE) : 0;
    };

    const settle = () => {
      BARS.forEach((bar, i) => {
        const path = bars.current[i];
        if (!path) return;
        path.setAttribute('d', barPath(bar.x, bar.rest, 1, 0, 0, 0));
        path.setAttribute('opacity', '1');
        path.setAttribute('stroke-width', String(STROKE));
        highlights.current[i]?.setAttribute('opacity', '0');
      });
      if (svgRef.current) svgRef.current.style.filter = 'none';
    };

    const draw = (now: number) => {
      const on = target.current === 'thinking' && !reduce;
      const u = (now - L.t0) / 1000;
      L.mix += ((on ? 1 : 0) - L.mix) * 0.09;
      const m = smooth(L.mix);

      const key = variantRef.current;
      let get: (i: number, rest: number) => Delta;
      if (key === 'medley') {
        const w = schedule(u);
        const a = L.cur;
        const b = L.nxt;
        get = (i, rest) =>
          w && b
            ? lerp(enveloped(a, u, i, rest), enveloped(b, u, i, rest), w)
            : enveloped(a, u, i, rest);
      } else {
        get = (i, rest) => enveloped(key, u, i, rest);
      }

      let energy = 0;
      BARS.forEach((bar, i) => {
        const path = bars.current[i];
        if (!path) return;
        const d = get(i, bar.rest);
        energy = Math.max(energy, Math.abs(d.hs - 1) + Math.abs(1 - d.op));
        // Every delta is scaled by `m`, so idle is *exactly* the static mark
        // and there is no pop at either end of the transition.
        const geometry = barPath(bar.x, bar.rest, 1 + (d.hs - 1) * m, d.b1 * m, d.b2 * m, d.b3 * m);
        const width = (STROKE + (d.w - STROKE) * m).toFixed(2);
        path.setAttribute('d', geometry);
        path.setAttribute('opacity', (1 + (d.op - 1) * m).toFixed(3));
        path.setAttribute('stroke-width', width);
        const highlight = highlights.current[i];
        if (highlight) {
          highlight.setAttribute('d', geometry);
          highlight.setAttribute('opacity', (d.hl * m).toFixed(3));
          highlight.setAttribute('stroke-width', width);
        }
      });

      const glow = m * clamp01(energy * 1.6);
      if (svgRef.current) {
        svgRef.current.style.filter =
          glow > 0.01
            ? `drop-shadow(0 0 ${(4 * glow).toFixed(2)}px rgba(255,157,46,${(0.42 * glow).toFixed(3)}))`
            : 'none';
      }

      if (!on && L.mix < 0.002) {
        L.mix = 0;
        settle();
        frame = 0;
        return;
      }
      frame = requestAnimationFrame(draw);
    };

    startRef.current = () => {
      if (frame) return;
      // A fresh run starts its phase at zero — every behaviour's envelope is 0
      // there, so the first frame is the resting mark — and draws a new
      // behaviour, so two waits in a row don't open identically.
      L.t0 = performance.now();
      L.cur = pickBehaviour(L.cur);
      L.nxt = null;
      L.hold = 2.6 + Math.random() * 2.4;
      L.fadeAt = 0;
      frame = requestAnimationFrame(draw);
    };

    settle();
    if (target.current === 'thinking') startRef.current();

    return () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      startRef.current = () => {};
    };
  }, []);

  // Restart the self-cancelling loop when a run begins.
  useEffect(() => {
    if (state === 'thinking') startRef.current();
  }, [state]);

  return (
    <svg
      ref={svgRef}
      className={['hs-hearth-pulse', className ?? ''].filter(Boolean).join(' ')}
      data-variant={variant}
      data-state={state}
      // Wider than the mark's own `9 14 46 36` purely to give the motion
      // headroom; `size` stays interchangeable with `<Mark height>`.
      viewBox="1 2 62 48"
      width={(size * 62) / 36}
      height={(size * 48) / 36}
      fill="none"
      aria-hidden="true"
      style={{
        display: 'block',
        flexShrink: 0,
        overflow: 'visible',
        transition: 'filter .35s ease',
      }}
    >
      <defs>
        <linearGradient
          id={`hp-g-${uid}`}
          x1="32"
          y1="12"
          x2="32"
          y2="46"
          gradientUnits="userSpaceOnUse"
        >
          <stop style={{ stopColor: 'var(--mark-hi)' }} />
          <stop offset="1" style={{ stopColor: 'var(--mark-lo)' }} />
        </linearGradient>
        <linearGradient
          id={`hp-h-${uid}`}
          x1="32"
          y1="12"
          x2="32"
          y2="46"
          gradientUnits="userSpaceOnUse"
        >
          <stop style={{ stopColor: 'color-mix(in srgb, var(--mark-hi) 25%, #fff)' }} />
          <stop offset="1" style={{ stopColor: 'var(--mark-hi)' }} />
        </linearGradient>
      </defs>
      <g stroke={`url(#hp-g-${uid})`} strokeWidth={STROKE} strokeLinecap="round">
        {BARS.map((bar, i) => (
          <path
            key={bar.x}
            ref={(el) => {
              bars.current[i] = el;
            }}
            d={barPath(bar.x, bar.rest, 1, 0, 0, 0)}
          />
        ))}
      </g>
      <g stroke={`url(#hp-h-${uid})`} strokeWidth={STROKE} strokeLinecap="round">
        {BARS.map((bar, i) => (
          <path
            key={bar.x}
            ref={(el) => {
              highlights.current[i] = el;
            }}
            opacity="0"
          />
        ))}
      </g>
    </svg>
  );
}
