import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { MeshGradient } from '@paper-design/shaders-react';
import { useReducedMotion } from './reduced-motion.js';

const MESH = [
  '--picture-mesh-1',
  '--picture-mesh-2',
  '--picture-mesh-3',
  '--picture-mesh-4',
  '--picture-mesh-5',
  '--picture-mesh-6',
] as const;

/** The colours tokens hold where `ref` sits, read before the first paint,
 *  for a shader, which takes colours rather than tokens; null until then. */
export function useTokenColours(
  ref: RefObject<HTMLElement | null>,
  tokens: readonly string[],
): string[] | null {
  const [colours, setColours] = useState<string[] | null>(null);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const style = getComputedStyle(ref.current);
    setColours(tokens.map((token) => style.getPropertyValue(token).trim()));
  }, [ref, tokens]);
  return colours;
}

/** A slowly drifting mesh that fills its box and holds still for a
 *  reader who asked for less motion. */
export function MeshBackdrop() {
  const reducedMotion = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const colours = useTokenColours(box, MESH);
  return (
    <div ref={box} className="hs-picture-mesh">
      {colours && (
        <MeshGradient
          width="100%"
          height="100%"
          colors={colours}
          distortion={0.6}
          swirl={0.15}
          grainMixer={0}
          grainOverlay={0}
          speed={reducedMotion ? 0 : 0.35}
        />
      )}
    </div>
  );
}

/** A glass tile: a film of white over the mesh, a rim, a gloss line. */
export function Tile({ size, children }: { size: number; children: ReactNode }) {
  return (
    <div className="hs-picture-tile" style={{ width: size, height: size, borderRadius: size / 4 }}>
      {children}
    </div>
  );
}
