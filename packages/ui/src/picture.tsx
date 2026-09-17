import type { ReactNode } from 'react';
import { MeshGradient } from '@paper-design/shaders-react';
import { useReducedMotion } from './reduced-motion.js';

/** The mesh under a picture: the shell window's blue and teal blobs laid
 *  over its near-black base at twice the strength the window draws them,
 *  and two greys. */
const MESH = ['#22323f', '#0b0b0c', '#152725', '#1c1d20', '#0b0b0c', '#1a2229'];

/** A slowly drifting mesh that fills its box and holds still for a
 *  reader who asked for less motion. */
export function MeshBackdrop() {
  const reducedMotion = useReducedMotion();
  return (
    <MeshGradient
      width="100%"
      height="100%"
      colors={MESH}
      distortion={0.6}
      swirl={0.15}
      grainMixer={0}
      grainOverlay={0}
      speed={reducedMotion ? 0 : 0.35}
      style={{ position: 'absolute', inset: 0 }}
    />
  );
}

/** A glass tile: a film of white over the mesh, a rim, a gloss line. */
export function Tile({ size, children }: { size: number; children: ReactNode }) {
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: size / 4,
        display: 'grid',
        placeItems: 'center',
        background: 'rgba(255,255,255,0.07)',
        border: '1px solid rgba(255,255,255,0.22)',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.35)',
        backdropFilter: 'blur(14px)',
        WebkitBackdropFilter: 'blur(14px)',
      }}
    >
      {children}
    </div>
  );
}
