import type { ReactNode } from 'react';
import { CloseGlyph } from './shell-icons.js';
import { IconButton } from './Button.js';

export interface ModalProps {
  title: string;
  children: ReactNode;
  onClose: () => void;
  /** 460px is the settings dialog; widen only for genuinely wider content. */
  width?: number;
}

/**
 * The desktop dialog: a centred `--win` card over a dimmed page.
 *
 * On phones this same content belongs in a `<Sheet>` instead — pick by
 * viewport, never render both.
 * @category Overlays
 */
export function Modal({ title, children, onClose, width = 460 }: ModalProps) {
  return (
    <div
      onClick={onClose}
      className="hs-modal-backdrop fixed inset-0 z-60 flex items-center justify-center"
      style={{ background: 'rgba(4,9,18,.55)' }}
    >
      <div
        role="dialog"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
        className="hs-modal overflow-hidden rounded-(--r-card) border"
        style={{
          width,
          maxWidth: 'calc(100% - 32px)',
          borderColor: 'var(--line)',
          background: 'var(--win)',
          boxShadow: 'var(--shadow-pop)',
        }}
      >
        <div
          className="flex items-center border-b px-5 py-4"
          style={{ borderColor: 'var(--line)' }}
        >
          <p className="m-0 text-[15px] font-semibold">{title}</p>
          <IconButton
            aria-label={`Close ${title.toLowerCase()}`}
            onClick={onClose}
            className="ml-auto"
          >
            <CloseGlyph size={14} />
          </IconButton>
        </div>
        {children}
      </div>
    </div>
  );
}
