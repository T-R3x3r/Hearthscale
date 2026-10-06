import type { ReactNode } from 'react';
import { Kbd } from '../Kbd.js';

/** One line of a launcher: a tool's mark, its name and the keys bound to
 *  it. @category Surfaces */
export function LauncherRow({
  icon,
  label,
  keys,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  keys?: string | undefined;
  onClick: () => void;
}) {
  return (
    <div className="hs-glassbtn hs-panel-open" onClick={onClick}>
      {icon}
      <span>{label}</span>
      <span className="hs-flex-spacer" />
      {keys && <Kbd>{keys}</Kbd>}
    </div>
  );
}
