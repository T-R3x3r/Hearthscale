/**
 * Pictures over the window, one at a time: the picture as large as the
 * window allows, the ones beside it a step away, its name and place in
 * the set under it, and what the host can do with it. A click zooms to
 * twice the size at the pointer and back; the wheel zooms around the
 * pointer, a drag pans, `+`, `-` and `0` zoom from the keyboard, the
 * arrow keys step and wrap, and Escape closes and gives the focus back;
 * it takes those keys before anything under it hears them. It draws at
 * the root of the themed document, so no frame of the window it opens
 * from clips it.
 */
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeftGlyph,
  ChevronRightGlyph,
  CloseGlyph,
  DownloadGlyph,
  ExternalGlyph,
} from './shell-icons.js';

export interface LightboxItem {
  src: string;
  name: string;
  /** Words under the caption, such as what a model read in the picture. */
  note?: ReactNode;
  onSave?: () => void;
  /** Opens the picture where its kind opens; `at` is the press. */
  onOpen?: (at: HTMLElement) => void;
}

export interface LightboxProps {
  items: LightboxItem[];
  /** The picture it opens on. */
  start: number;
  onClose: () => void;
}

const MAX_ZOOM = 8;
const CLICK_ZOOM = 2;
const DRAG_SLOP = 4;

interface View {
  scale: number;
  x: number;
  y: number;
}

const FIT: View = { scale: 1, x: 0, y: 0 };

/** @category Overlays */
export function Lightbox({ items, start, onClose }: LightboxProps) {
  const [index, setIndex] = useState(start);
  const [view, setView] = useState<View>(FIT);
  const [broken, setBroken] = useState(false);
  const [host, setHost] = useState<Element | null>(null);
  const anchor = useRef<HTMLSpanElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const closer = useRef<HTMLButtonElement>(null);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const item = items[index];
  const many = items.length > 1;

  useLayoutEffect(() => {
    setHost(anchor.current?.closest('.hs-shell') ?? document.body);
  }, []);

  useEffect(() => {
    if (!host) return;
    const opener = document.activeElement as HTMLElement | null;
    closer.current?.focus();
    return () => opener?.focus();
  }, [host]);

  useEffect(() => {
    setView(FIT);
    setBroken(false);
  }, [index]);

  /** Zooms to the scale `to` makes of the current one, around a point
   *  given from the stage's centre. */
  const zoomTo = (to: (scale: number) => number, px: number, py: number) =>
    setView((v) => {
      const next = Math.max(1, Math.min(MAX_ZOOM, to(v.scale)));
      if (next === 1) return FIT;
      const k = next / v.scale;
      return { scale: next, x: px - (px - v.x) * k, y: py - (py - v.y) * k };
    });

  const fromCentre = (clientX: number, clientY: number) => {
    const box = stage.current!.getBoundingClientRect();
    return { px: clientX - box.left - box.width / 2, py: clientY - box.top - box.height / 2 };
  };

  const step = (delta: number) => setIndex((i) => (i + delta + items.length) % items.length);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      else if (event.key === 'ArrowLeft' && many) step(-1);
      else if (event.key === 'ArrowRight' && many) step(1);
      else if (event.key === '+' || event.key === '=') zoomTo((scale) => scale * 1.25, 0, 0);
      else if (event.key === '-') zoomTo((scale) => scale / 1.25, 0, 0);
      else if (event.key === '0') setView(FIT);
      else return;
      event.stopPropagation();
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  useEffect(() => {
    const box = stage.current;
    if (!box) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const { px, py } = fromCentre(event.clientX, event.clientY);
      zoomTo((scale) => scale * Math.exp(-event.deltaY * 0.002), px, py);
    };
    box.addEventListener('wheel', onWheel, { passive: false });
    return () => box.removeEventListener('wheel', onWheel);
  }, [host]);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    drag.current = { x: event.clientX, y: event.clientY, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const held = drag.current;
    if (!held) return;
    const dx = event.clientX - held.x;
    const dy = event.clientY - held.y;
    if (!held.moved && Math.hypot(dx, dy) < DRAG_SLOP) return;
    held.moved = true;
    held.x = event.clientX;
    held.y = event.clientY;
    if (view.scale > 1) setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const held = drag.current;
    drag.current = null;
    if (!held || held.moved || broken) return;
    const { px, py } = fromCentre(event.clientX, event.clientY);
    if (view.scale > 1) setView(FIT);
    else zoomTo(() => CLICK_ZOOM, px, py);
  };

  if (!item) return null;
  const dialog = (
    <div
      className="hs-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={item.name}
      onClick={onClose}
    >
      <div className="hs-lightbox-bar" onClick={(e) => e.stopPropagation()}>
        {item.onSave && (
          <button
            type="button"
            className="hs-lightbox-button"
            aria-label="Save"
            onClick={item.onSave}
          >
            <DownloadGlyph size={16} />
          </button>
        )}
        {item.onOpen && (
          <button
            type="button"
            className="hs-lightbox-button"
            aria-label="Open"
            onClick={(e) => item.onOpen?.(e.currentTarget)}
          >
            <ExternalGlyph size={16} />
          </button>
        )}
        <button
          ref={closer}
          type="button"
          className="hs-lightbox-button"
          aria-label="Close"
          onClick={onClose}
        >
          <CloseGlyph size={16} />
        </button>
      </div>
      {many && (
        <button
          type="button"
          className="hs-lightbox-step"
          data-side="previous"
          aria-label="Previous picture"
          onClick={(e) => {
            e.stopPropagation();
            step(-1);
          }}
        >
          <ChevronLeftGlyph size={20} />
        </button>
      )}
      <div className="hs-lightbox-body" onClick={(e) => e.stopPropagation()}>
        <div
          ref={stage}
          className="hs-lightbox-stage"
          data-zoomed={view.scale > 1 ? 'true' : 'false'}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
        >
          {broken ? (
            <span className="hs-lightbox-broken">This picture could not be loaded.</span>
          ) : (
            <img
              src={item.src}
              alt={item.name}
              draggable={false}
              onError={() => setBroken(true)}
              style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
            />
          )}
        </div>
        <span className="hs-lightbox-caption" aria-live="polite">
          {item.name}
          {many && ` (${index + 1} of ${items.length})`}
        </span>
        {item.note && <div className="hs-lightbox-note">{item.note}</div>}
      </div>
      {many && (
        <button
          type="button"
          className="hs-lightbox-step"
          data-side="next"
          aria-label="Next picture"
          onClick={(e) => {
            e.stopPropagation();
            step(1);
          }}
        >
          <ChevronRightGlyph size={20} />
        </button>
      )}
    </div>
  );
  return (
    <>
      <span ref={anchor} hidden />
      {host && createPortal(dialog, host)}
    </>
  );
}
