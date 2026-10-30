import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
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
  /** The element it sits above, centred on it, such as a composer at the
   *  bottom of the view; without it, the bottom of the window. */
  above?: RefObject<HTMLElement | null>;
  onClose: () => void;
}

/**
 * A short line at the bottom of the window, or above the element `above`
 * names, about something that just happened, with at most one action and
 * a close mark. It closes itself after its time, which waits while the
 * pointer or the focus is on it, and assistive technology reads it out. A
 * view shows one at a time.
 * @category Overlays
 */
export function Toast({ children, action, duration = 6000, above, onClose }: ToastProps) {
  const [root, setRoot] = useState<Element | null>(null);
  const place = useRef<HTMLSpanElement>(null);
  const [held, setHeld] = useState({ pointer: false, focus: false });
  const [anchor, setAnchor] = useState<{ bottom: number; left: number; width: number } | null>(
    null,
  );
  const close = useRef(onClose);
  close.current = onClose;

  useLayoutEffect(() => {
    setRoot(place.current?.closest('.hs-shell') ?? document.body);
  }, []);

  // The element may move without a change of size, or mount after the
  // toast, so its box is read on every frame while the toast shows.
  useLayoutEffect(() => {
    if (!above) return;
    let frame = 0;
    const measure = () => {
      const element = above.current;
      if (element) {
        const box = element.getBoundingClientRect();
        const bottom = element.ownerDocument.documentElement.clientHeight - box.top;
        setAnchor((last) =>
          last && last.bottom === bottom && last.left === box.left && last.width === box.width
            ? last
            : { bottom, left: box.left, width: box.width },
        );
      }
      frame = requestAnimationFrame(measure);
    };
    measure();
    return () => cancelAnimationFrame(frame);
  }, [above]);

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
          <div
            className="hs-toast-place"
            {...(anchor && {
              'data-above': 'true',
              style: {
                bottom: `calc(${anchor.bottom}px + var(--space) * 4)`,
                left: `${anchor.left}px`,
                width: `${anchor.width}px`,
              },
            })}
          >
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
