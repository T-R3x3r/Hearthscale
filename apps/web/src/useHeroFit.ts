/**
 * Sizes the landing fold so that nav + hero + the three boxes is exactly one
 * screen, and scales the hero's decorative shapes to fill it.
 *
 * Two variables come out of this:
 *   --hero-h  the hero band's height, i.e. whatever is left after the nav and
 *             the three-box strip have taken their natural height.
 *   --hero-s  a unitless factor (that height / the authored 640px canvas) that
 *             every shape's offset and size is multiplied by in `landing.css`.
 *
 * Only the decorative layer scales. The headline, buttons and all body copy
 * stay at their authored size, so browser zoom still enlarges text normally —
 * the earlier `zoom: viewportWidth / 1200` approach scaled everything and
 * cancelled browser zoom exactly, because zooming in shrinks clientWidth by
 * the same factor.
 */
import { useEffect } from 'react';

/** The authored canvas height the shape offsets are expressed against. */
const CANVAS_H = 640;
/** Keeps the composition sane on very short or very tall windows. */
const MIN_H = 460;
const MIN_S = 0.72;
const MAX_S = 1.75;
/** Must match the reflow breakpoint in `design-system.css`. */
const REFLOW_W = 1200;

const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), hi);

export function useHeroFit(): void {
  useEffect(() => {
    const root = document.documentElement;

    const fit = () => {
      if (root.clientWidth < REFLOW_W) {
        root.style.removeProperty('--hero-h');
        root.style.removeProperty('--hero-s');
        return;
      }
      const bandH = (sel: string, fallback: number) => {
        const el = document.querySelector(sel);
        return el ? el.getBoundingClientRect().height : fallback;
      };
      const available = root.clientHeight - bandH('.site-nav', 63) - bandH('.strip', 134);
      const heroH = Math.max(available, MIN_H);
      root.style.setProperty('--hero-h', `${heroH}px`);
      root.style.setProperty('--hero-s', String(clamp(heroH / CANVAS_H, MIN_S, MAX_S)));
    };

    fit();
    // The strip's height settles after fonts load and on reflow.
    const raf = requestAnimationFrame(fit);
    window.addEventListener('resize', fit);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', fit);
    };
  }, []);
}
