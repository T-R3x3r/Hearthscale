/**
 * The `/` and `@` menu, a drawer on the composer's top edge: one row per
 * command, skill, file or folder, with its mark, its name and its words,
 * which a tooltip shows whole where the row cuts them.
 * The keyboard stays in the editor; the chat moves the active row.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { useFloatingTips } from '../ShellMenu.js';

export interface MenuRow {
  key: string;
  icon: ReactNode;
  label: string;
  sub?: string;
  run(): void;
}

export function ComposerMenu({
  rows,
  active,
  onActive,
  status,
}: {
  rows: MenuRow[];
  active: number;
  onActive: (index: number) => void;
  /** What shows instead of rows: a search that runs, or none found. */
  status: string | null;
}) {
  const list = useRef<HTMLDivElement | null>(null);
  const tips = useFloatingTips();
  useEffect(() => {
    list.current
      ?.querySelector<HTMLElement>('[data-active="true"]')
      ?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  return (
    <div className="hs-drawer hs-composer-menu" data-tone="menu">
      <div ref={list} className="hs-composer-menu-list hs-scroll" role="listbox">
        {rows.map((row, i) => {
          const tip = tips(row.key, row.sub);
          return (
            <div
              key={row.key}
              role="option"
              aria-selected={i === active}
              data-active={i === active ? 'true' : undefined}
              className="hs-composer-menu-row"
              onMouseMove={() => onActive(i)}
              onMouseEnter={(e) => {
                const sub = e.currentTarget.querySelector<HTMLElement>('.hs-composer-menu-sub');
                if (sub && sub.scrollWidth > sub.clientWidth) tip.show(sub);
              }}
              onMouseLeave={tip.hide}
              onMouseDown={(e) => {
                e.preventDefault();
                row.run();
              }}
            >
              <span className="hs-composer-menu-mark">{row.icon}</span>
              <span className="hs-composer-menu-label">{row.label}</span>
              {row.sub && <span className="hs-composer-menu-sub">{row.sub}</span>}
              {tip.tip}
            </div>
          );
        })}
        {status && <span className="hs-composer-menu-status">{status}</span>}
      </div>
    </div>
  );
}
