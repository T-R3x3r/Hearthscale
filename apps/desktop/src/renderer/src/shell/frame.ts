/**
 * The frame's own state: the Settings navigation folded to its rail by
 * the person in every tile, and the drags in flight that the frame marks.
 */
import { useEffect, useState } from 'react';

export function useFrame() {
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem('shell:collapsed') === 'true',
  );
  /** A sidebar row or a rail plate is being dragged. */
  const [sdrag, setSdrag] = useState(false);
  useEffect(() => {
    localStorage.setItem('shell:collapsed', String(collapsed));
  }, [collapsed]);
  return { collapsed, setCollapsed, sdrag, setSdrag };
}

export type FrameState = ReturnType<typeof useFrame>;
