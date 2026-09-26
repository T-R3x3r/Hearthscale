import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Button } from './Button.js';
import { Toggle } from './Toggle.js';

/** A modal selection list with one explicit submit action. `children`
 *  are the controls that apply to every pick, drawn above the list.
 *  @category Overlays */
export function SelectionDialog({
  title,
  description,
  options,
  selected,
  onChange,
  action,
  onSubmit,
  onCancel,
  busy = false,
  emptyMessage = 'No items available.',
  error,
  children,
}: {
  title: string;
  description: ReactNode;
  options: { id: string; name: string; icon: ReactNode }[];
  selected: string[];
  onChange: (ids: string[]) => void;
  action: string;
  onSubmit: () => void;
  onCancel: () => void;
  busy?: boolean;
  emptyMessage?: string;
  error?: string | null;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    heading.current!.focus();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="hs-selection-dialog"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onKeyDown={(event) => event.stopPropagation()}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
    >
      <div className="hs-selection-dialog-body">
        <h2 ref={heading} tabIndex={-1} id={titleId} className="hs-confirm-title">
          {title}
        </h2>
        <p id={descriptionId} className="hs-selection-description">
          {description}
        </p>
        {children}
        <div className="hs-scroll hs-selection-list">
          {options.map((option) => (
            <div key={option.id} className="hs-selection-option">
              <span className="hs-selection-icon">{option.icon}</span>
              <span className="hs-selection-name">{option.name}</span>
              <Toggle
                aria-label={option.name}
                checked={selected.includes(option.id)}
                disabled={busy}
                onChange={(checked) =>
                  onChange(
                    checked ? [...selected, option.id] : selected.filter((id) => id !== option.id),
                  )
                }
              />
            </div>
          ))}
          {options.length === 0 && <p className="hs-setting-sub">{emptyMessage}</p>}
        </div>
        {error && (
          <p role="alert" className="hs-selection-error">
            {error}
          </p>
        )}
        <div className="hs-confirm-footer">
          <Button disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="primary" disabled={busy || selected.length === 0} onClick={onSubmit}>
            {busy ? 'Saving…' : action}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
