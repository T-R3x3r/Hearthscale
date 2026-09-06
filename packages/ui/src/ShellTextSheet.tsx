/**
 * A small sheet over the shell holding one multi-line text field: a title,
 * the field, Cancel and Save. Frosted like the shell's menus; a click on
 * the backdrop cancels. Inline-style on the shell token set; renders
 * inside `.hs-shell`.
 */
import { useState } from 'react';

export interface ShellTextSheetProps {
  title: string;
  /** One line under the title saying what the text is for. */
  hint: string;
  placeholder: string;
  initial: string;
  onSave: (text: string) => void;
  onCancel: () => void;
}

/** @category Overlays */
export function ShellTextSheet({
  title,
  hint,
  placeholder,
  initial,
  onSave,
  onCancel,
}: ShellTextSheetProps) {
  const [text, setText] = useState(initial);
  const button = (label: string, onClick: () => void, strong: boolean) => (
    <span
      className={strong ? 'hs-glassbtn hs-hovink' : 'hs-glassbtn'}
      onClick={onClick}
      style={{
        padding: '5px 14px',
        fontSize: 'var(--fs-body)',
        fontWeight: strong ? 'var(--fw-semi)' : undefined,
        color: 'var(--text)',
        cursor: 'pointer',
        userSelect: 'none',
      }}
    >
      {label}
    </span>
  );
  return (
    <div
      className="hs-sheet-shell"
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
          width: 520,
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
        <span style={{ fontSize: 'var(--fs-body)', lineHeight: 1.5, color: 'var(--mut)' }}>
          {hint}
        </span>
        <textarea
          className="hs-ta"
          autoFocus
          value={text}
          placeholder={placeholder}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              onCancel();
            }
          }}
          rows={7}
          style={{
            width: '100%',
            minHeight: 150,
            maxHeight: 320,
            boxSizing: 'border-box',
            padding: '9px 11px',
            borderRadius: 'var(--r-row)',
            background: 'var(--barbg)',
            border: 'var(--bw) solid var(--tipline)',
            color: 'var(--text)',
            fontSize: 'var(--fs-row)',
            lineHeight: 1.5,
            fontFamily: 'inherit',
            outline: 'none',
            resize: 'vertical',
          }}
        />
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 2 }}>
          {button('Cancel', onCancel, false)}
          {button('Save', () => onSave(text), true)}
        </div>
      </div>
    </div>
  );
}
