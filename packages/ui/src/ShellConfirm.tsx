/**
 * A confirmation over the shell: a title, one line of body, a cancel and
 * one action painted in the destructive colour. Frosted like the shell's
 * menus; a click on the backdrop cancels. Inline-style on the shell token
 * set; renders inside `.hs-shell`.
 */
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
      className={danger ? 'hs-glassbtn' : 'hs-glassbtn hs-hovink'}
      onClick={onClick}
      style={{
        padding: '5px 14px',
        fontSize: 'var(--fs-body)',
        fontWeight: danger ? 'var(--fw-semi)' : undefined,
        color: danger ? 'var(--bad)' : 'var(--text)',
        cursor: 'pointer',
        userSelect: 'none',
      }}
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
      style={{ position: 'fixed', inset: 0, zIndex: 70, display: 'grid', placeItems: 'center' }}
    >
      <div
        role="dialog"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 420,
          maxWidth: 'calc(100% - 48px)',
          borderRadius: 'var(--r-card)',
          background: 'var(--tipbg)',
          backdropFilter: 'var(--blur-overlay)',
          WebkitBackdropFilter: 'var(--blur-overlay)',
          border: 'var(--bw) solid var(--tipline)',
          boxShadow: 'inset 0 1px 0 var(--glossline), var(--shadow-modal)',
          padding: '16px 18px 16px',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        <span
          style={{
            fontSize: 'var(--fs-dialog)',
            fontWeight: 'var(--fw-strong)',
            color: 'var(--text)',
          }}
        >
          {title}
        </span>
        <span style={{ fontSize: 'var(--fs-body)', lineHeight: 1.55, color: 'var(--mut)' }}>
          {body}
        </span>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
          {button('Cancel', onCancel, false)}
          {button(action, onConfirm, true)}
        </div>
      </div>
    </div>
  );
}
