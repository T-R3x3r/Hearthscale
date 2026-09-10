import { useLayoutEffect, useRef } from 'react';

export interface SidebarRowHeights {
  session: number;
  subagent: number;
  project: number;
}

/** Measures themed row slots for the sidebar's virtual list. */
export function SidebarRowMetrics({
  onChange,
}: {
  onChange: (heights: SidebarRowHeights) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const rows = Array.from(root.current!.children) as HTMLElement[];
    const measure = () => {
      onChange({
        session: rows[0]!.getBoundingClientRect().height,
        subagent: rows[1]!.getBoundingClientRect().height,
        project: rows[2]!.getBoundingClientRect().height,
      });
    };
    const observer = new ResizeObserver(measure);
    rows.forEach((row) => observer.observe(row));
    measure();
    return () => observer.disconnect();
  }, [onChange]);
  return (
    <div ref={root} className="hs-sidebar-metrics" aria-hidden="true">
      <div className="hs-session-slot" />
      <div className="hs-subagent-slot" />
      <div className="hs-project-slot" />
    </div>
  );
}
