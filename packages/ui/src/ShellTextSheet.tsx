/**
 * A small sheet over the shell holding one multi-line text field: a title,
 * the field, Cancel and Save. Frosted like the shell's menus; a click on
 * the backdrop cancels. Renders inside `.hs-shell`.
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
      className={[`hs-glassbtn hs-inktext${strong ? ' hs-hovink' : ''}`, 'hs-sheet-button']
        .filter(Boolean)
        .join(' ')}
      onClick={onClick}
      data-strong={strong ? 'true' : 'false'}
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
    >
      <div className="hs-sheet-box" role="dialog" onClick={(e) => e.stopPropagation()}>
        <span className="hs-sheet-title">{title}</span>
        <span className="hs-sheet-hint">{hint}</span>
        <textarea
          className="hs-ta hs-sheet-input"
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
        />
        <div className="hs-sheet-footer">
          {button('Cancel', onCancel, false)}
          {button('Save', () => onSave(text), true)}
        </div>
      </div>
    </div>
  );
}
