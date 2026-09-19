import { useEffect, useRef, useState } from 'react';
import type { MeshGradient } from '@paper-design/shaders-react';
import { useReducedMotion } from '../reduced-motion.js';

/** The banner's mesh in each colour scheme: the page's grey with the
 *  shell's blue, teal, gold and violet drawn faintly through it. */
const COLOURS = {
  light: ['#eef1f6', '#d6e0f2', '#f3ead6', '#e9dff0', '#f5f6f8', '#dbe9ea'],
  dark: ['#171a22', '#26375a', '#3d331f', '#312747', '#121418', '#1e3a3d'],
};

const SPEED = 0.12;

/**
 * The store's banner: a slowly drifting mesh in the scheme the shell
 * wears, fading into the page below. The mesh draws on the GPU, so it is
 * loaded once the banner is on a screen and never on a server; it holds
 * still out of view and for a reader who asked for less motion.
 * @category Market
 */
export function MarketBanner() {
  const box = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();
  const [Mesh, setMesh] = useState<typeof MeshGradient | null>(null);
  const [scheme, setScheme] = useState<'light' | 'dark'>('light');
  const [shown, setShown] = useState(true);
  useEffect(() => {
    let live = true;
    void import('@paper-design/shaders-react').then((shaders) => {
      if (live) setMesh(() => shaders.MeshGradient);
    });
    const shell = box.current!.closest('.hs-shell')!;
    const read = () => setScheme(shell.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
    read();
    const themes = new MutationObserver(read);
    themes.observe(shell, { attributes: true, attributeFilter: ['data-theme'] });
    const views = new IntersectionObserver(([entry]) => setShown(entry!.isIntersecting));
    views.observe(box.current!);
    return () => {
      live = false;
      themes.disconnect();
      views.disconnect();
    };
  }, []);
  return (
    <div ref={box} className="hs-market-banner" aria-hidden="true">
      {Mesh && (
        <Mesh
          width="100%"
          height="100%"
          colors={COLOURS[scheme]}
          distortion={0.8}
          swirl={0.1}
          grainMixer={0}
          grainOverlay={0}
          speed={reducedMotion || !shown ? 0 : SPEED}
          style={{ position: 'absolute', inset: 0 }}
        />
      )}
    </div>
  );
}
