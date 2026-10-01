/**
 * The frame's own state: a mode's navigation at full width or as a rail,
 * and the drags in flight that the frame marks.
 */
import { useEffect, useState } from 'react';

export function useFrame() {
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem('shell:collapsed') === 'true',
  );
  const [sdrag, setSdrag] = useState(false);
  /** The panel's edge is being dragged. */
  const [rdrag, setRdrag] = useState(false);
  useEffect(() => {
    localStorage.setItem('shell:collapsed', String(collapsed));
  }, [collapsed]);
  return { collapsed, setCollapsed, sdrag, setSdrag, rdrag, setRdrag };
}

export type FrameState = ReturnType<typeof useFrame>;
