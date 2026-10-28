import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { autoUpdate, computePosition, flip, offset, shift, size } from '@floating-ui/dom';
import { popupRoot } from './ShellMenu.js';

/** Where a popover opens against its anchor: the side, then the edge of
 *  that side it lines up with. */
export type PopoverPlacement =
  | 'bottom'
  | 'bottom-start'
  | 'bottom-end'
  | 'top'
  | 'top-start'
  | 'top-end'
  | 'left'
  | 'left-start'
  | 'left-end'
  | 'right'
  | 'right-start'
  | 'right-end';

export interface PopoverProps {
  /** The element it opens from, such as the button that opened it. */
  anchor: HTMLElement;
  placement?: PopoverPlacement;
  /** What it holds, for assistive technology. */
  label: string;
  onDismiss: () => void;
  children: ReactNode;
}

/** The controls Tab moves between: the focusable ones, less those taken
 *  out of the order. */
const tabbable = (panel: HTMLElement) =>
  [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((control) => control.tabIndex >= 0);

const FOCUSABLE =
  'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';

/**
 * A small panel beside the element it opens from, over everything else:
 * a form, a picker, the details of a row. It takes the focus when it
 * opens, to the element inside marked `data-autofocus` or else the first
 * control, and keeps it, so Tab moves only between its own controls.
 * Escape, a press outside it, or the window losing the focus close it.
 * It draws into the theme root, so no frame or scroller clips it.
 * @category Overlays
 */
export function Popover({
  anchor,
  placement = 'bottom-start',
  label,
  onDismiss,
  children,
}: PopoverProps) {
  const panel = useRef<HTMLDivElement>(null);
  const [root] = useState(() => popupRoot(anchor));
  const [pos, setPos] = useState<CSSProperties>({ visibility: 'hidden' });
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;

  useLayoutEffect(() => {
    const floating = panel.current!;
    let live = true;
    const update = () => {
      void computePosition(anchor, floating, {
        placement,
        middleware: [
          offset(6),
          flip({ padding: 8 }),
          shift({ padding: 8 }),
          size({
            padding: 8,
            apply({ availableWidth, availableHeight, elements }) {
              elements.floating.style.maxWidth = `${Math.max(0, availableWidth)}px`;
              elements.floating.style.maxHeight = `${Math.max(0, availableHeight)}px`;
            },
          }),
        ],
      }).then(({ x, y }) => {
        if (live) setPos({ left: x, top: y, visibility: 'visible' });
      });
    };
    const cleanup = autoUpdate(anchor, floating, update);
    return () => {
      live = false;
      cleanup();
    };
  }, [anchor, placement]);

  // The focus goes back to the anchor when the popover closes while it
  // holds it, as after Escape or a choice inside it; a press elsewhere
  // keeps the focus where that press put it.
  const shown = pos.visibility === 'visible';
  useLayoutEffect(() => {
    if (!shown) return;
    const floating = panel.current!;
    (
      floating.querySelector<HTMLElement>('[data-autofocus]') ??
      tabbable(floating)[0] ??
      floating
    ).focus();
    return () => {
      if (floating.contains(document.activeElement) && anchor.isConnected) anchor.focus();
    };
  }, [shown, anchor]);

  // A press inside is one the panel's own element hears, which React
  // carries up from a popover or menu opened inside it too, though that
  // one draws into the theme root beside it.
  const pressed = useRef<Event | null>(null);
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (pressed.current !== event && !anchor.contains(event.target as Node)) dismiss.current();
    };
    const blur = () => dismiss.current();
    document.addEventListener('pointerdown', outside);
    window.addEventListener('blur', blur);
    return () => {
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('blur', blur);
    };
  }, [anchor]);

  return createPortal(
    <div
      ref={panel}
      className="hs-popover"
      role="dialog"
      aria-label={label}
      tabIndex={-1}
      style={pos}
      onPointerDown={(event) => {
        pressed.current = event.nativeEvent;
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          dismiss.current();
          return;
        }
        if (event.key !== 'Tab') return;
        const controls = tabbable(event.currentTarget);
        if (controls.length === 0) {
          event.preventDefault();
          return;
        }
        const first = controls[0]!;
        const last = controls[controls.length - 1]!;
        const at = document.activeElement;
        if (event.shiftKey && (at === first || at === event.currentTarget)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && at === last) {
          event.preventDefault();
          first.focus();
        }
      }}
    >
      {children}
    </div>,
    root,
  );
}
