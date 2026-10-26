import { useRef } from 'react';
import { Heatmap, type HeatmapProps } from '@paper-design/shaders-react';
import { useTokenColours } from './picture.js';
import { useReducedMotion } from './reduced-motion.js';
import { SHADER_MARK } from './shader-mark.js';

const HEAT = [
  '--heat-ground',
  '--heat-1',
  '--heat-2',
  '--heat-3',
  '--heat-4',
  '--heat-5',
  '--heat-6',
  '--heat-7',
] as const;

export type HeatmapPictureProps = Omit<HeatmapProps, 'image'> & {
  image?: HeatmapProps['image'];
};

/** @category Media */
export function HeatmapPicture({
  image = SHADER_MARK,
  speed = 1,
  className = '',
  ...props
}: HeatmapPictureProps) {
  const reducedMotion = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const colours = useTokenColours(box, HEAT);

  return (
    <div ref={box} aria-hidden="true" className={`hs-heatmap-picture ${className}`.trim()}>
      {colours && (
        <Heatmap
          width="100%"
          height="100%"
          image={image}
          colors={colours.slice(1)}
          colorBack={colours[0]!}
          contour={0.5}
          angle={0}
          noise={0}
          innerGlow={0.5}
          outerGlow={0.5}
          scale={0.75}
          {...props}
          speed={reducedMotion ? 0 : speed}
        />
      )}
    </div>
  );
}
