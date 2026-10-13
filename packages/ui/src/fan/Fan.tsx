/**
 * A fan: a row or a column of buttons folded into the place of its last
 * one. Folded, it shows the marks of its last four buttons there in
 * miniature, two by two, and those before them not at all. The pointer
 * over it, the focus in it or a touch on it unfolds every button to its
 * own place, the row toward its start and the column upward, one after
 * another from the fold, and its neighbours make room. The pointer leaving
 * it, Escape and a press on a button fold it again, unless its owner holds
 * it unfolded, as while a menu one of its buttons opened is open. Each
 * button is one the keyboard reaches and presses with Enter or Space.
 */
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { tokenMs } from '../motion/motion.js';
import { pressOnKey } from '../press.js';
import { useFloatingTips } from '../ShellMenu.js';

/** One button of a fan. */
export interface FanItem {
  id: string;
  label: string;
  icon: ReactNode;
  /** The keys bound to what the button does, beside its name in the tip. */
  keys?: string | undefined;
  /** The classes of the button's own kind. */
  className?: string;
  data?: Record<`data-${string}`, string | undefined>;
  /** What a press does; a button without it only shows a state. */
  onPress?: (e: MouseEvent<HTMLElement>) => void;
}

/** The cell of the fold a folded button sits in, by its distance from the
 *  fold, as steps right and down from the fold's middle; null for a button
 *  the fold hides. Of three, the third sits in the middle of the top. */
function cellOf(distance: number, count: number): readonly [number, number] | null {
  if (distance > 3) return null;
  if (count === 2) return [distance === 0 ? 1 : -1, 0];
  if (distance === 0) return [1, 1];
  if (distance === 1) return [-1, 1];
  if (distance === 2) return [count === 3 ? 0 : 1, -1];
  return [-1, -1];
}

export function Fan({
  axis,
  label,
  className,
  itemClass,
  tips: placement,
  items,
  held = false,
  notice,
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
  /** What the fold wears over its miniatures, such as a dot. */
  notice?: ReactNode;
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
  const shown = open || held;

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
      onPointerLeave={() => {
        stay();
        leave.current = setTimeout(fold, tokenMs(box.current!, '--dur'));
      }}
      onFocus={unfold}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) fold();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') fold();
      }}
    >
      {items.map((item, i) => {
        const distance = items.length - 1 - i;
        const cell = cellOf(distance, items.length);
        const { hover, tip } = tips(item.id, shown ? item.label : undefined, item.keys);
        return (
          <span
            key={item.id}
            className={`${item.className ?? ''} ${itemClass} hs-fan-item`}
            role="button"
            tabIndex={0}
            aria-label={item.label}
            data-hidden={cell ? undefined : 'true'}
            style={
              {
                '--fan-k': distance,
                '--fan-cx': cell?.[0] ?? 0,
                '--fan-cy': cell?.[1] ?? 0,
              } as CSSProperties
            }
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
            {tip}
          </span>
        );
      })}
      {notice}
    </div>
  );
}
