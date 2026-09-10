/** A confirmation dialog styled by the theme, with presence and operability
 *  maintained by the guard layer. */
export interface ShellConfirmProps {
  title: string;
  body: string;
  /** The action's label, in the imperative: "Regenerate", "Delete 3 sessions". */
  action: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/** @category Overlays */
export function ShellConfirm({ title, body, action, onConfirm, onCancel }: ShellConfirmProps) {
  const button = (label: string, onClick: () => void, danger: boolean) => (
    <span
      className={[
        danger ? 'hs-glassbtn hs-confirm-action' : 'hs-glassbtn hs-hovink hs-confirm-cancel',
        'hs-confirm-button',
      ]
        .filter(Boolean)
        .join(' ')}
      onClick={onClick}
      data-danger={danger ? 'true' : 'false'}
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
