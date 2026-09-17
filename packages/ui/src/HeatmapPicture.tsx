import { Heatmap, type HeatmapProps } from '@paper-design/shaders-react';
import { useReducedMotion } from './reduced-motion.js';
import { SHADER_MARK } from './shader-mark.js';

const COLORS = ['#693611', '#a36a1f', '#e8a530', '#ffda6b', '#ffe77a', '#ff9a1f', '#ff4d0087'];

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

  return (
    <Heatmap
      aria-hidden="true"
      width="100%"
      height="100%"
      image={image}
      colors={COLORS}
      colorBack="#000000"
      contour={0.5}
      angle={0}
      noise={0}
      innerGlow={0.5}
      outerGlow={0.5}
      scale={0.75}
      {...props}
      className={`hs-heatmap-picture ${className}`.trim()}
      speed={reducedMotion ? 0 : speed}
    />
  );
}
