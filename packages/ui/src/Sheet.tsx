import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';

export interface SheetProps {
  title: string;
  children: ReactNode;
  onClose: () => void;
  /** Share of the viewport height the sheet occupies. Defaults to 88dvh. */
  height?: string;
}

/**
 * The phone presentation of a dialog: it slides up from the bottom edge and
 * takes most of the screen.
 *
 * There is deliberately no close button. Dragging the grab region down past
 * ~110px dismisses it, and so does tapping the backdrop — matching the
 * gesture people already have from their OS.
 * @category Overlays
 */
export function Sheet({ title, children, onClose, height = '88dvh' }: SheetProps) {
  const [entered, setEntered] = useState(false);
  const [closing, setClosing] = useState(false);
  const [dragY, setDragY] = useState(0);
  const dragStart = useRef<number | null>(null);
  // The release handler needs the live drag distance; state alone can be a
  // render behind when move and up land in the same tick.
  const dragYRef = useRef(0);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  const close = () => {
    setClosing(true);
    setTimeout(onClose, 240);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    dragStart.current = event.clientY;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic or already-released pointers can't be captured; the drag
      // still works while the pointer stays over the grab region.
    }
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (dragStart.current === null) return;
    dragYRef.current = Math.max(0, event.clientY - dragStart.current);
    setDragY(dragYRef.current);
  };
  const onPointerUp = () => {
    if (dragStart.current === null) return;
    dragStart.current = null;
    if (dragYRef.current > 110) {
      close();
    } else {
      dragYRef.current = 0;
      setDragY(0);
    }
  };

  const offscreen = !entered || closing;
  return (
    <div
      onClick={close}
      className="hs-sheet-backdrop fixed inset-0 z-60"
      style={{
        background: 'rgba(4,9,18,.55)',
        opacity: offscreen ? 0 : 1,
        transition: 'opacity 240ms ease',
      }}
    >
      <div
        role="dialog"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
        className="hs-sheet fixed inset-x-0 bottom-0 flex flex-col overflow-hidden rounded-t-2xl border-x border-t"
        style={{
          height,
          borderColor: 'var(--line)',
          background: 'var(--panel)',
          boxShadow: 'var(--shadow)',
          transform: offscreen ? 'translateY(100%)' : `translateY(${dragY}px)`,
          transition:
            dragStart.current !== null ? 'none' : 'transform 240ms cubic-bezier(.4,0,.2,1)',
          touchAction: 'none',
        }}
      >
        {/* The grab region: handle pill + title row. */}
        <div
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          className="shrink-0 cursor-grab select-none"
        >
          <div className="flex justify-center pt-2.5 pb-1">
            <span className="h-1 w-9 rounded-full" style={{ background: 'var(--line2)' }} />
          </div>
          <div
            className="flex items-center border-b px-5 pt-1 pb-3.5"
            style={{ borderColor: 'var(--line)' }}
          >
            <p className="m-0 text-[15px] font-semibold">{title}</p>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}
