/**
 * A fan: a row or a column of buttons folded into the place of its last
 * one. Folded, that button stands there with a small arrow on the side the
 * fan opens to, and the others wait unseen behind it. The pointer over it,
 * the focus in it or a touch on it unfolds every button to its own place,
 * the row toward its start and the column upward, each one sliding out
 * from behind the last after the one before it, and its neighbours make
 * room. A dot beside the fold shows while a button waits for the person,
 * and a dot on a button shows which one.
 * The pointer leaving it, Escape and a press on a button fold it again,
 * unless its owner holds it unfolded, as while a menu one of its buttons
 * opened is open. A pointer that leaves the unfolded fan for its bridge,
 * a control beside it, keeps it unfolded until the pointer leaves that
 * too, so the bridge stays where the unfolded fan put it. Each button is
 * one the keyboard reaches and presses with Enter or Space.
 */
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { tokenMs } from '../motion/motion.js';
import { pressOnKey } from '../press.js';
import { UnfoldLeftGlyph, UnfoldUpGlyph } from '../shell-icons.js';
import { useFloatingTips } from '../ShellMenu.js';

/** One button of a fan. */
export interface FanItem {
  id: string;
  label: string;
  icon: ReactNode;
  /** The keys bound to what the button does, beside its name in the tip. */
  keys?: string | undefined;
  /** What the button opens waits for the person, which a dot on the
   *  button shows. */
  notice?: boolean | undefined;
  /** The classes of the button's own kind. */
  className?: string;
  data?: Record<`data-${string}`, string | undefined>;
  /** What a press does; a button without it only shows a state. */
  onPress?: (e: MouseEvent<HTMLElement>) => void;
}

export function Fan({
  axis,
  label,
  className,
  itemClass,
  tips: placement,
  items,
  held = false,
  bridge,
  notice = false,
}: {
  axis: 'row' | 'column';
  /** The name of the group, for assistive technology. */
  label: string;
  /** The classes of the fan in its place. */
  className: string;
  /** The classes every button wears. */
  itemClass: string;
  /** Where a button's tip shows. */
  tips: 'bottom' | 'right';
  items: readonly FanItem[];
  /** Holds the fan unfolded. */
  held?: boolean;
  /** The control beside the fan the pointer may cross to from the
   *  unfolded fan. */
  bridge?: RefObject<HTMLElement | null>;
  /** A button waits for the person. */
  notice?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);
  const leave = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tips = useFloatingTips(placement);
  const stay = () => {
    if (leave.current) clearTimeout(leave.current);
    leave.current = null;
  };
  useEffect(() => stay, []);
  const unfold = () => {
    stay();
    setOpen(true);
  };
  const fold = () => {
    stay();
    setOpen(false);
  };
  const later = () => {
    stay();
    leave.current = setTimeout(fold, tokenMs(box.current!, '--dur'));
  };
  const shown = open || held;

  // The bridge holds the fan only for a pointer that comes from the fan,
  // while the fold it left behind still waits.
  useEffect(() => {
    const el = bridge?.current;
    if (!el) return;
    let crossed = false;
    const enter = () => {
      if (!leave.current) return;
      stay();
      crossed = true;
    };
    const exit = () => {
      if (!crossed) return;
      crossed = false;
      later();
    };
    el.addEventListener('pointerenter', enter);
    el.addEventListener('pointerleave', exit);
    return () => {
      el.removeEventListener('pointerenter', enter);
      el.removeEventListener('pointerleave', exit);
    };
  }, [bridge]);

  return (
    <div
      ref={box}
      className={`hs-fan ${className}`}
      role="group"
      aria-label={label}
      data-axis={axis}
      data-open={shown ? 'true' : 'false'}
      style={{ '--fan-n': items.length } as CSSProperties}
      onPointerEnter={(e) => {
        if (e.pointerType !== 'touch') unfold();
      }}
      onPointerDown={() => {
        if (!shown) unfold();
      }}
      onPointerLeave={later}
      onFocus={unfold}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) fold();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') fold();
      }}
    >
      <span className="hs-fan-arrow" aria-hidden="true">
        {axis === 'row' ? <UnfoldLeftGlyph size={12} /> : <UnfoldUpGlyph size={12} />}
      </span>
      {notice && <span className="hs-fan-dot" aria-hidden="true" />}
      {items.map((item, i) => {
        const { hover, tip } = tips(item.id, shown ? item.label : undefined, { chip: item.keys });
        return (
          <span
            key={item.id}
            className={`${item.className ?? ''} ${itemClass} hs-fan-item`}
            role="button"
            tabIndex={0}
            aria-label={item.label}
            style={{ '--fan-k': items.length - 1 - i } as CSSProperties}
            onClick={(e) => {
              if (!item.onPress) return;
              fold();
              item.onPress(e);
            }}
            onKeyDown={pressOnKey}
            {...item.data}
            {...hover}
          >
            {item.icon}
            {item.notice && <span className="hs-fan-item-dot" aria-hidden="true" />}
            {tip}
          </span>
        );
      })}
    </div>
  );
}
