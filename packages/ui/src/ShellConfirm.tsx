import type { ReactNode } from 'react';
/** A confirmation dialog styled by the theme, with presence and operability
 *  maintained by the guard layer. */
export interface ShellConfirmProps {
  title: string;
  body: ReactNode;
  /** The action's label, in the imperative: "Regenerate", "Delete 3 sessions". */
  action: string;
  /** The action's ink: the danger colour where the action destroys
   *  something, and the text colour where it does not. */
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** @category Overlays */
export function ShellConfirm({
  title,
  body,
  action,
  danger = true,
  onConfirm,
  onCancel,
}: ShellConfirmProps) {
  const button = (label: string, onClick: () => void, strong: boolean) => (
    <span
      className={`hs-glassbtn hs-confirm-button ${strong ? 'hs-confirm-action' : 'hs-hovink hs-confirm-cancel'}`}
      onClick={onClick}
      data-danger={strong && danger ? 'true' : 'false'}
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
          {button(action, onConfirm, true)}
        </div>
      </div>
    </div>
  );
}
