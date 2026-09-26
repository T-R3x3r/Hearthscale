/**
 * A sheet over the shell for a wait the person cannot cancel: a title and
 * a line that changes as the wait goes on, and no control. It wears the
 * confirmation's box, because it follows a confirmation or stands where
 * one would. Renders inside `.hs-shell`.
 */
import type { ReactNode } from 'react';

export interface ShellWaitProps {
  title: string;
  /** Where the wait is now, such as "Finishing 2 turns…". */
  body?: ReactNode;
}

/** @category Overlays */
export function ShellWait({ title, body }: ShellWaitProps) {
  return (
    <div className="hs-confirm">
      <div className="hs-confirm-box" role="alertdialog" aria-busy="true" aria-label={title}>
        <span className="hs-confirm-title">{title}</span>
        {body && <span className="hs-confirm-body">{body}</span>}
      </div>
    </div>
  );
}
