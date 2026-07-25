/**
 * Scales the 1200px design canvas uniformly to the viewport width, so a page is
 * full-bleed and every shape keeps its authored size, position and spacing.
 *
 * The scale is uniform on purpose: making a fold fit the viewport height as
 * well would require widening the canvas, which pulls edge-anchored art apart
 * and stretches the middle of a composition. Below REFLOW_W the sheet stops
 * scaling and the structural grids reflow instead (`design-system.css`).
 *
 * Every page that renders inside `.sheet` should call this.
 */
import { useEffect } from 'react';

/** Design canvas width (docs/DESIGN.md §3). */
const CANVAS_W = 1200;
/** Must match the `max-width: 1023px` reflow block in `design-system.css`. */
const REFLOW_W = 1024;

export function useSheetScale(): void {
  useEffect(() => {
    const root = document.documentElement;
    const fit = () => {
      const vw = root.clientWidth;
      root.style.setProperty('--sheet-zoom', String(vw < REFLOW_W ? 1 : vw / CANVAS_W));
    };
    fit();
    window.addEventListener('resize', fit);
    return () => {
      window.removeEventListener('resize', fit);
    };
  }, []);
}
