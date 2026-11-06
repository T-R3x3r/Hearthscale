import { useEffect, useRef, type ReactNode } from 'react';
import { useEscape } from './escape.js';
import { CloseGlyph } from './shell-icons.js';
import { IconButton } from './Button.js';

export interface ModalProps {
  title: string;
  children: ReactNode;
  onClose: () => void;
  /** 460px is the settings dialog; widen only for genuinely wider content. */
  width?: number;
  /** Dims the page behind the card. A view in a modal draws with `false`, for
   *  the host has dimmed its tile. */
  scrim?: boolean;
}

/**
 * The desktop dialog: a centred `--win` card over a dimmed page. The close
 * press, Escape and a press outside the card close it.
 * @category Overlays
 */
export function Modal({ title, children, onClose, width = 460, scrim = true }: ModalProps) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    return () => previous?.focus();
  }, []);
  useEscape(onClose);
  return (
    <div onClick={onClose} className={scrim ? 'hs-modal-backdrop hs-scrim' : 'hs-modal-backdrop'}>
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            onClose();
          }
          if (event.key !== 'Tab') return;
          const controls = [
            ...event.currentTarget.querySelectorAll<HTMLElement>(
              'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]',
            ),
          ];
          const first = controls[0];
          const last = controls.at(-1);
          if (
            event.shiftKey &&
            (document.activeElement === first || document.activeElement === panel.current)
          ) {
            event.preventDefault();
            last?.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first?.focus();
          }
        }}
        onClick={(event) => event.stopPropagation()}
        className="hs-modal"
        style={{ width }}
      >
        <div className="hs-modal-head">
          <p className="hs-modal-title">{title}</p>
          <IconButton
            aria-label={`Close ${title.toLowerCase()}`}
            onClick={onClose}
            className="hs-push-end"
          >
            <CloseGlyph size={14} />
          </IconButton>
        </div>
        {children}
      </div>
    </div>
  );
}
