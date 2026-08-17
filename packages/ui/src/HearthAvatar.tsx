import { useEffect, useLayoutEffect, useRef } from 'react';
import type { CSSProperties, DetailedHTMLProps, HTMLAttributes, Ref } from 'react';

/* Side-effect import: defines the <hearth-face> custom element and publishes the rig
   (presets, behaviours, colour maths) on window. The file is vendored byte-for-byte
   from the design tool that authors the rig's animations — its upstream and the
   re-copy procedure are recorded in `.design-sync/NOTES.md`. Never fork or
   hand-edit it here: a new behaviour or preset ships as a fresh copy and appears
   in `window.HearthFacePresets` / `window.HearthFaceBehaviours` with no change to
   this wrapper. */
import './hearth-face.js';

export type AvatarState =
  | 'idle'
  | 'attentive'
  | 'thinking'
  | 'pondering'
  | 'casting'
  | 'happy'
  | 'greeting'
  | 'alert'
  | 'sad'
  | 'asleep';

export type AvatarColorway =
  'ember' | 'coral' | 'rose' | 'berry' | 'violet' | 'sapphire' | 'sky' | 'teal' | 'moss' | 'slate';

export interface HearthAvatarProps {
  /** Product state. Maps to a rig preset; cross-fades from whatever is on screen. */
  state?: AvatarState;
  /** Escape hatch: a raw preset name from `window.HearthFacePresets` (wins over `state`). */
  preset?: string;
  /** Escape hatch: a full rig spec — the shape of a `window.HearthFacePresets` value (wins over both). */
  spec?: Record<string, unknown>;
  /** Named three-stop fade. Default 'ember' — the brand gold. */
  colorway?: AvatarColorway;
  /** Custom two-colour fade; the middle stop is derived with the gold fade's own curve. */
  from?: string;
  to?: string;
  /** Fully explicit three stops (crown, middle, foot). Wins over colorway/from/to. */
  stops?: [string, string, string];
  /** Mark height in px, same units as `<Mark height>`. Default 36. */
  size?: number;
  /** Cross-fade seconds between states. Default 0.75. */
  morph?: number;
  /**
   * Paint for the eyes. The rig cuts them through the gradient plate as true
   * holes and fills the cut with this colour via its `--hs-eye` variable —
   * pass `'transparent'` to keep real holes that show the page through.
   */
  eyeInk?: string;
  /** Follow the pointer while it is near the avatar (only visible on `attentive`). */
  track?: boolean;
  /** Accessible name. Omit and the avatar is aria-hidden decoration. */
  label?: string;
  className?: string;
  style?: CSSProperties;
}

/* ------------------------------------------- state → rig preset (the house map) */

const STATE_PRESET: Record<AvatarState, string> = {
  idle: 'neutral',
  attentive: 'looking',
  thinking: 'thinkingL',
  pondering: 'pondering',
  casting: 'magic',
  happy: 'smiling',
  greeting: 'waving',
  alert: 'surprised',
  sad: 'unhappy',
  asleep: 'sleeping',
};

/* Crown + foot of each colorway; the middle stop is computed, never authored. */
const COLORWAYS: Record<AvatarColorway, [string, string]> = {
  ember: ['#fff0c9', '#ff9d2e'],
  coral: ['#ffe6d2', '#ff5a3c'],
  rose: ['#ffe1ec', '#ef4f92'],
  berry: ['#fbe0ff', '#b23bd6'],
  violet: ['#ece2ff', '#7c53e6'],
  sapphire: ['#e0ebff', '#4a6fe8'],
  sky: ['#dcf5ff', '#2ea0d8'],
  teal: ['#d8fbf2', '#1fae94'],
  moss: ['#eef9d8', '#63ad3e'],
  slate: ['#f2f4f7', '#8a94a6'],
};

type FaceEl = HTMLElement & {
  morphTo?: (target: unknown, secs?: number) => void;
  lookAt?: (x: number, y: number) => void;
  clearLook?: () => void;
};

declare global {
  interface Window {
    HearthFade: {
      GOLD: string[];
      fadeFromTwo: (a: string, b: string) => [string, string, string];
    };
    HearthFacePresets: Record<string, Record<string, unknown>>;
    HearthFaceBehaviours: string[];
  }
  // eslint-disable-next-line @typescript-eslint/no-namespace -- JSX intrinsic elements can only be extended through the global JSX namespace
  namespace JSX {
    interface IntrinsicElements {
      'hearth-face': DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement>;
    }
  }
}

/**
 * The Hearthscale mark as a character. Five bars in fixed columns: the outer two
 * are arms, two eyes are punched through bars 2 and 4 as real holes, and the
 * bottom edge of all five bars is the mouth. Nothing is ever added to the mark —
 * no wisps, no extra shapes.
 *
 * At `state="idle"` it is the resting mark, breathing. Every other state is a
 * scripted, partly random idle, so a long-lived avatar never reads as a loop.
 * Changing state cross-fades from whatever is on screen, including mid-morph.
 *
 * `HearthPulse` is five bars moving; this is five bars behaving. The pulse still
 * owns 15px rails where there is no room for a face — below ~15px the eyes close
 * up, so use `<Mark>` or `HearthPulse` there instead.
 * @category Brand
 */
export function HearthAvatar({
  state = 'idle',
  preset,
  spec,
  colorway = 'ember',
  from,
  to,
  stops,
  size = 36,
  morph = 0.75,
  track = false,
  eyeInk = '#0d1219',
  label,
  className,
  style,
}: HearthAvatarProps) {
  const ref = useRef<FaceEl>(null);
  const key = preset ?? STATE_PRESET[state] ?? 'neutral';
  const specKey = spec ? JSON.stringify(spec) : '';
  const stopsKey = stops ? stops.join() : '';

  // Layout effects, not passive ones: the rig falls back to a 120px gold face
  // for any attribute it has not received, so writing these after paint would
  // flash one oversized, wrongly-coloured frame on every mount.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const trio =
      stops ??
      (from && to
        ? window.HearthFade.fadeFromTwo(from, to)
        : window.HearthFade.fadeFromTwo(...COLORWAYS[colorway]));
    el.setAttribute('stops', JSON.stringify(trio));
    // `stopsKey` stands in for the `stops` tuple in the deps.
  }, [colorway, from, to, stopsKey]);

  useLayoutEffect(() => {
    ref.current?.setAttribute('size', String(size));
  }, [size]);
  useLayoutEffect(() => {
    ref.current?.setAttribute('morph', String(morph));
  }, [morph]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const target = spec ?? window.HearthFacePresets?.[key] ?? window.HearthFacePresets?.['neutral'];
    if (!target) return;
    // Reduced motion keeps the pose but drops the scripted behaviour, the
    // blink, and the cross-fade — every state still reads, nothing moves.
    const t = reduce ? { ...target, anim: null, blink: { on: 0 } } : target;
    if (el.morphTo) el.morphTo(t, reduce ? 0 : morph);
    else el.setAttribute('spec', JSON.stringify(t));
    // `specKey` stands in for `spec` in the deps, and `morph` is read but
    // deliberately absent: a new morph duration must not restart a running morph.
  }, [key, specKey]);

  useEffect(() => {
    const el = ref.current;
    if (!track || !el?.lookAt) return;
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height * 0.62;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      if (Math.hypot(dx, dy) > Math.max(r.width, r.height) * 1.9) {
        el.clearLook?.();
        return;
      }
      el.lookAt?.(
        Math.max(-1.2, Math.min(1.2, dx / (r.width * 0.75))),
        Math.max(-1.3, Math.min(1.3, dy / (r.height * 0.7))),
      );
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      el.clearLook?.();
    };
  }, [track]);

  return (
    <hearth-face
      ref={ref as Ref<HTMLElement>}
      className={['hs-hearth-avatar', className ?? ''].filter(Boolean).join(' ')}
      data-state={state}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={
        {
          display: 'inline-flex',
          flexShrink: 0,
          '--hs-eye': eyeInk,
          ...style,
        } as CSSProperties
      }
    />
  );
}

/** The state → preset map's keys, exported so product code can enumerate rather than re-derive them. */
export const AVATAR_STATES = Object.keys(STATE_PRESET) as AvatarState[];
export const AVATAR_COLORWAYS = Object.keys(COLORWAYS) as AvatarColorway[];
