/* The parts of the specimen that move with the page: tall sections that pin
   their content and play it as the page scrolls through them, the lines of
   the weights drifting sideways, and the divider between the face with and
   without its contextual alternates. */

import { WEIGHT_METRICS } from './glyphs.ts';
import { paintDryBrush } from './paint.ts';
import { LEAN, fitText } from './tester.ts';

/** Where the pinned sections are ordinary sections instead: with reduced
 *  motion, and on a screen too short to hold them. font.css holds the same. */
const STILL = '(prefers-reduced-motion: reduce), (max-height: 640px)';

/** How far the brush section zooms into the stroke, as a factor of the word's size. */
const BRUSH_ZOOM = 7;

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));
/** Progress of `value` from `from` to `to`, eased at both ends. */
const smooth = (from: number, to: number, value: number): number => {
  const t = clamp01((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};

interface Stage {
  section: HTMLElement;
  now: number;
  apply: (progress: number) => void;
  layOut: () => void;
}

/**
 * The pinned sections of the page. Each tall section hands its content a
 * progress from 0 to 1 as the page scrolls through it; the value eases
 * toward the scroll position, so a wheel's whole steps still play smoothly.
 */
export function pinnedStages() {
  const still = window.matchMedia(STILL);
  const stages: Stage[] = [];
  let raf = 0;
  const tick = (): void => {
    raf = 0;
    let moving = false;
    for (const stage of stages) {
      const box = stage.section.getBoundingClientRect();
      const target = still.matches
        ? 1
        : clamp01(-box.top / Math.max(1, box.height - window.innerHeight));
      const eased = stage.now < 0 ? target : stage.now + (target - stage.now) * 0.15;
      const next = Math.abs(target - eased) < 0.0008 ? target : eased;
      if (next !== stage.now) {
        stage.now = next;
        stage.apply(next);
      }
      if (next !== target) moving = true;
    }
    if (moving) raf = requestAnimationFrame(tick);
  };
  const wake = (): void => {
    if (!raf) raf = requestAnimationFrame(tick);
  };
  /** A size change has to reach a stage even when its progress has not moved. */
  const relayout = (): void => {
    for (const stage of stages) {
      stage.layOut();
      stage.now = -1;
    }
    wake();
  };
  const resize = new ResizeObserver(relayout);
  window.addEventListener('scroll', wake, { passive: true });
  still.addEventListener('change', relayout);

  return {
    still: () => still.matches,
    add: (stage: Omit<Stage, 'now'>): void => {
      stages.push({ ...stage, now: -1 });
      resize.observe(stage.section);
      stage.layOut();
      wake();
    },
    relayout,
    dispose: (): void => {
      cancelAnimationFrame(raf);
      resize.disconnect();
      window.removeEventListener('scroll', wake);
      still.removeEventListener('change', relayout);
    },
  };
}

type Stages = ReturnType<typeof pinnedStages>;

const setMask = (node: HTMLElement, reveal: number): void => {
  const position = `${100 - reveal * 100}% 0`;
  node.style.setProperty('-webkit-mask-position', position);
  node.style.setProperty('mask-position', position);
};

/** The colours of the story's dry brush strokes, in the order they go on. */
const SMEARS: readonly (readonly [number, number, number])[] = [
  [38, 40, 45],
  [52, 54, 59],
  [244, 244, 239],
];

/**
 * Why the face exists: scrolling lays down the brush strokes, then paints
 * the tagline over them, and the first paragraph gives way to the second.
 */
export function mountStory(
  stages: Stages,
  parts: {
    section: HTMLElement;
    paint: HTMLElement;
    phrase: HTMLElement;
    smears: HTMLCanvasElement[];
    beats: HTMLElement[];
  },
): void {
  const { section, paint, phrase, smears, beats } = parts;
  smears.forEach((smear, i) => paintDryBrush(smear, SMEARS[i]!, [3, 8, 21][i]!));
  stages.add({
    section,
    layOut: () => fitText(phrase, paint, paint.clientHeight * 0.62),
    apply: (p) => {
      setMask(phrase, smooth(0.2, 0.82, p));
      smears.forEach((smear, i) => setMask(smear, smooth(0.08 + i * 0.12, 0.42 + i * 0.12, p)));
      // One paragraph is fully gone before the next one starts to show.
      const [first, second] = beats;
      if (first) first.style.opacity = String(1 - smooth(0.3, 0.37, p));
      if (second) second.style.opacity = String(smooth(0.39, 0.46, p));
    },
  });
}

/** The zoom into a stroke: the word grows until one letter's frayed feet fill the screen. */
export function mountZoom(
  stages: Stages,
  parts: { section: HTMLElement; stick: HTMLElement; word: HTMLElement },
): void {
  const { section, stick, word } = parts;
  // The word is measured unscaled; the zoom then only ever sets a transform.
  let moveX = 0;
  let moveY = 0;
  stages.add({
    section,
    layOut: () => {
      word.style.transform = 'none';
      word.style.fontSize = '100px';
      const size = (100 * stick.clientWidth * 0.9) / (word.offsetWidth || 1);
      word.style.fontSize = `${size}px`;
      const metrics = WEIGHT_METRICS[400]!;
      const unit = size / 1000;
      const baseline =
        (word.offsetHeight - (metrics.asc + metrics.desc) * unit) / 2 + metrics.asc * unit;
      // The frayed feet of the H, with both legs and its crossbar in the frame.
      const focusX = 520 * unit;
      const focusY = baseline - 60 * unit;
      moveX = stick.clientWidth / 2 - (word.offsetLeft + focusX);
      moveY = stick.clientHeight / 2 - (word.offsetTop + focusY);
      word.style.transformOrigin = `${focusX}px ${focusY}px`;
    },
    apply: (p) => {
      const zoom = stages.still() ? 0 : smooth(0.1, 0.92, p);
      const scale = Math.pow(BRUSH_ZOOM, zoom);
      word.style.transform = `translate(${(moveX * zoom).toFixed(1)}px,${(moveY * zoom).toFixed(1)}px) scale(${scale.toFixed(3)})`;
      word.style.setProperty('--z', zoom.toFixed(3));
    },
  });
}

/** The lines of the weights drift sideways as the page scrolls, every other one the other way. */
export function mountDrift(section: HTMLElement, tracks: HTMLElement[]): () => void {
  let raf = 0;
  const update = (): void => {
    raf = 0;
    const box = section.getBoundingClientRect();
    if (box.bottom < -40 || box.top > window.innerHeight + 40) return;
    const travelled = window.innerHeight - box.top;
    tracks.forEach((track, i) => {
      const offset = i % 2 ? -window.innerWidth * 1.1 + travelled * 0.34 : -travelled * 0.34;
      track.style.transform = `translate3d(${offset.toFixed(1)}px,0,0)`;
    });
  };
  const onScroll = (): void => {
    if (!raf) raf = requestAnimationFrame(update);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  onScroll();
  return () => {
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', onScroll);
    cancelAnimationFrame(raf);
  };
}

/**
 * The divider between two layers, a line at the angle of the letters. It
 * follows a drag and the arrow keys, and sweeps once the first time it comes
 * into view, to show that it moves.
 */
export function mountWipe(
  parts: { wrap: HTMLElement; top: HTMLElement; line: HTMLElement },
  calm: boolean,
): () => void {
  const { wrap, top, line } = parts;
  const lean = (Math.atan(LEAN) * 180) / Math.PI;
  let pos = 0.82;
  let touched = false;
  let raf = 0;
  const apply = (): void => {
    const w = wrap.clientWidth;
    const run = (wrap.clientHeight * LEAN) / 2;
    const x = w * pos;
    top.style.clipPath = `polygon(${x + run}px 0,100% 0,100% 100%,${x - run}px 100%)`;
    line.style.transform = `translateX(${x}px) skewX(-${lean}deg)`;
    line.setAttribute('aria-valuenow', String(Math.round(pos * 100)));
  };
  const moveTo = (clientX: number): void => {
    const r = wrap.getBoundingClientRect();
    pos = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    apply();
  };
  const takeOver = (): void => {
    touched = true;
    cancelAnimationFrame(raf);
  };
  const onDown = (e: PointerEvent): void => {
    takeOver();
    wrap.setPointerCapture(e.pointerId);
    moveTo(e.clientX);
  };
  const onMove = (e: PointerEvent): void => {
    if (wrap.hasPointerCapture(e.pointerId)) moveTo(e.clientX);
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    takeOver();
    pos = Math.min(1, Math.max(0, pos + (e.key === 'ArrowLeft' ? -0.04 : 0.04)));
    apply();
  };
  wrap.addEventListener('pointerdown', onDown);
  wrap.addEventListener('pointermove', onMove);
  line.addEventListener('keydown', onKey);

  const io = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      io.disconnect();
      if (calm || touched) {
        pos = 0.5;
        apply();
        return;
      }
      const t0 = performance.now();
      const step = (now: number): void => {
        const t = Math.min(1, (now - t0) / 1700);
        const eased = 1 - Math.pow(1 - t, 3);
        // Out past the middle, then settling back onto it.
        pos = 0.82 - 0.62 * eased + 0.3 * Math.pow(t, 3);
        apply();
        if (t < 1 && !touched) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    },
    { threshold: 0.45 },
  );
  io.observe(wrap);
  const resize = new ResizeObserver(apply);
  resize.observe(wrap);
  apply();
  return () => {
    io.disconnect();
    resize.disconnect();
    cancelAnimationFrame(raf);
    wrap.removeEventListener('pointerdown', onDown);
    wrap.removeEventListener('pointermove', onMove);
    line.removeEventListener('keydown', onKey);
  };
}
