import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button, IconButton } from './Button.js';
import { CloseGlyph } from './shell-icons.js';

export interface ToastProps {
  /** What happened: "Moved to Archive". */
  children: ReactNode;
  /** The one thing to do about it: "Undo". It closes the toast. */
  action?: { label: string; onPress: () => void };
  /** How long it shows, in milliseconds, counted while the pointer and the
   *  focus are off it. */
  duration?: number;
  onClose: () => void;
}

/**
 * A short line at the bottom of the window about something that just
 * happened, with at most one action and a close mark. It closes itself
 * after its time, which waits while the pointer or the focus is on it,
 * and assistive technology reads it out. A view shows one at a time.
 * @category Overlays
 */
export function Toast({ children, action, duration = 6000, onClose }: ToastProps) {
  const [root, setRoot] = useState<Element | null>(null);
  const place = useRef<HTMLSpanElement>(null);
  const [held, setHeld] = useState({ pointer: false, focus: false });
  const close = useRef(onClose);
  close.current = onClose;

  useLayoutEffect(() => {
    setRoot(place.current?.closest('.hs-shell') ?? document.body);
  }, []);

  const waiting = !held.pointer && !held.focus;
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => close.current(), duration);
    return () => clearTimeout(timer);
  }, [waiting, duration]);

  return (
    <span ref={place} hidden>
      {root &&
        createPortal(
          <div className="hs-toast-place">
            <div
              className="hs-toast"
              role="status"
              aria-live="polite"
              onPointerEnter={() => setHeld((h) => ({ ...h, pointer: true }))}
              onPointerLeave={() => setHeld((h) => ({ ...h, pointer: false }))}
              onFocus={() => setHeld((h) => ({ ...h, focus: true }))}
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null))
                  setHeld((h) => ({ ...h, focus: false }));
              }}
            >
              <span className="hs-toast-text">{children}</span>
              {action && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    action.onPress();
                    close.current();
                  }}
                >
                  {action.label}
                </Button>
              )}
              <IconButton size="sm" aria-label="Close" onClick={() => close.current()}>
                <CloseGlyph />
              </IconButton>
            </div>
          </div>,
          root,
        )}
    </span>
  );
}
