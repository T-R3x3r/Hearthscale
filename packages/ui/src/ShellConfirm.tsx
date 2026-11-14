import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useAsksPerson } from './asking.js';
import { Button } from './Button.js';
import { TrashGlyph } from './shell-icons.js';

export interface ShellConfirmProps {
  title: string;
  body: ReactNode;
  /** The action's label, in the imperative: "Regenerate", "Delete 3 sessions". */
  action: string;
  /** The action's look: `danger` where the action destroys something,
   *  `primary` for any other action. */
  tone?: 'danger' | 'primary';
  /** The mark before the action's label. A `danger` action without one
   *  carries the delete mark. */
  icon?: ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
}

/** A confirmation dialog styled by the theme, with presence and operability
 *  maintained by the guard layer. It asks the person while it shows, and
 *  holds the keyboard focus: on Cancel where the action destroys something,
 *  else on the action, and back where the focus was once it closes.
 *  @category Overlays */
export function ShellConfirm({
  title,
  body,
  action,
  tone = 'danger',
  icon = tone === 'danger' ? <TrashGlyph size={13} /> : undefined,
  onConfirm,
  onCancel,
}: ShellConfirmProps) {
  useAsksPerson(true);
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const dialog = box.current;
    const before = document.activeElement;
    dialog
      ?.querySelector<HTMLElement>(tone === 'danger' ? '.hs-confirm-cancel' : '.hs-confirm-action')
      ?.focus();
    return () => {
      if (before instanceof HTMLElement && dialog?.contains(document.activeElement)) before.focus();
    };
  }, []);
  // Escape cancels the dialog and is spent on it: the view underneath
  // listens on the same window and sees the key's default prevented.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      onCancel();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onCancel]);
  return (
    <div
      className="hs-confirm"
      onClick={(e) => {
        e.stopPropagation();
        onCancel();
      }}
    >
      <div ref={box} className="hs-confirm-box" role="dialog" onClick={(e) => e.stopPropagation()}>
        <span className="hs-confirm-title">{title}</span>
        <span className="hs-confirm-body">{body}</span>
        <div className="hs-confirm-footer">
          <Button className="hs-confirm-cancel" onClick={onCancel}>
            Cancel
          </Button>
          <Button className="hs-confirm-action" variant={tone} icon={icon} onClick={onConfirm}>
            {action}
          </Button>
        </div>
      </div>
    </div>
  );
}
