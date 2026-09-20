import type { ReactNode } from 'react';
import { Button } from './Button.js';
/** A confirmation dialog styled by the theme, with presence and operability
 *  maintained by the guard layer. */
export interface ShellConfirmProps {
  title: string;
  body: ReactNode;
  /** The action's label, in the imperative: "Regenerate", "Delete 3 sessions". */
  action: string;
  /** The action's look: the danger ink where the action destroys
   *  something, the gold button where it installs or buys, and the text
   *  ink otherwise. */
  tone?: 'danger' | 'gold' | 'plain';
  onConfirm: () => void;
  onCancel: () => void;
}

/** @category Overlays */
export function ShellConfirm({
  title,
  body,
  action,
  tone = 'danger',
  onConfirm,
  onCancel,
}: ShellConfirmProps) {
  const button = (label: string, onClick: () => void, strong: boolean) => (
    <span
      className={`hs-glassbtn hs-confirm-button ${strong ? 'hs-confirm-action' : 'hs-hovink hs-confirm-cancel'}`}
      onClick={onClick}
      data-danger={strong && tone === 'danger' ? 'true' : 'false'}
      data-strong={strong ? 'true' : 'false'}
    >
      {label}
    </span>
  );
  return (
    <div
      className="hs-confirm"
      onClick={(e) => {
        e.stopPropagation();
        onCancel();
      }}
    >
      <div className="hs-confirm-box" role="dialog" onClick={(e) => e.stopPropagation()}>
        <span className="hs-confirm-title">{title}</span>
        <span className="hs-confirm-body">{body}</span>
        <div className="hs-confirm-footer">
          {button('Cancel', onCancel, false)}
          {tone === 'gold' ? (
            <Button variant="gold" size="sm" onClick={onConfirm}>
              {action}
            </Button>
          ) : (
            button(action, onConfirm, true)
          )}
        </div>
      </div>
    </div>
  );
}
