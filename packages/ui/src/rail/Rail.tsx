/**
 * The rail at the window's left edge: the mark at the top, a square plate
 * for each app with its name in a floating tip, the system button with its
 * ladder, and the Marketplace press at the bottom. A plate dragged along
 * the rail lifts, the others make room, and it settles into its new place;
 * a right click on a plate opens its app's menu.
 */
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { tokenMs } from '../motion/motion.js';
import { MarketGlyph } from '../shell-icons.js';
import { useFloatingTips } from '../ShellMenu.js';
import { Ladder } from './Ladder.js';
import type { RailProps } from './types.js';

/** How far a press must move before it lifts its plate. */
const ARM_PX = 4;

interface Lift {
  id: string;
  index: number;
  /** One plate's height and the gap after it. */
  step: number;
  dy: number;
  target: number;
  settling: boolean;
}

export function Rail(props: RailProps) {
  const { apps, active } = props;
  const tips = useFloatingTips('right');
  const market = tips('market', 'Marketplace');
  const [lift, setLift] = useState<Lift | null>(null);
  const latest = useRef(props);
  latest.current = props;
  /** The click a drag's release fires on its plate is not an open. */
  const dropped = useRef(false);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (settleTimer.current) clearTimeout(settleTimer.current);
    },
    [],
  );

  const press = (id: string, index: number, e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || lift) return;
    const plate = e.currentTarget;
    const start = e.clientY;
    const startX = e.clientX;
    plate.setPointerCapture(e.pointerId);
    let held: Lift | null = null;
    const move = (ev: globalThis.PointerEvent) => {
      if (!held) {
        if (Math.hypot(ev.clientX - startX, ev.clientY - start) < ARM_PX) return;
        const gap = parseFloat(getComputedStyle(plate.parentElement!).rowGap) || 0;
        held = { id, index, step: plate.offsetHeight + gap, dy: 0, target: index, settling: false };
        latest.current.onDragging(true);
      }
      const last = latest.current.apps.length - 1;
      const dy = Math.min(
        (last - index) * held.step,
        Math.max(-index * held.step, ev.clientY - start),
      );
      held = { ...held, dy, target: index + Math.round(dy / held.step) };
      setLift(held);
    };
    const finish = (drop: boolean) => {
      plate.removeEventListener('pointermove', move);
      plate.removeEventListener('pointerup', up);
      plate.removeEventListener('lostpointercapture', lost);
      window.removeEventListener('keydown', key, true);
      if (plate.hasPointerCapture(e.pointerId)) plate.releasePointerCapture(e.pointerId);
      if (!held) return;
      const lifted = held;
      held = null;
      dropped.current = true;
      setTimeout(() => (dropped.current = false));
      latest.current.onDragging(false);
      const slot = drop ? lifted.target : lifted.index;
      setLift({ ...lifted, settling: true, target: slot, dy: (slot - lifted.index) * lifted.step });
      settleTimer.current = setTimeout(
        () => {
          settleTimer.current = null;
          if (slot !== lifted.index) {
            const ids = latest.current.apps.map((a) => a.id);
            ids.splice(lifted.index, 1);
            ids.splice(slot, 0, lifted.id);
            latest.current.onReorder(ids);
          }
          setLift(null);
        },
        tokenMs(plate, '--dur-fast'),
      );
    };
    const up = () => finish(true);
    const lost = () => finish(false);
    const key = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || !held) return;
      ev.preventDefault();
      ev.stopPropagation();
      finish(false);
    };
    plate.addEventListener('pointermove', move);
    plate.addEventListener('pointerup', up);
    plate.addEventListener('lostpointercapture', lost);
    window.addEventListener('keydown', key, true);
  };

  const shift = (i: number) => {
    if (!lift) return undefined;
    if (i === lift.index) return `translateY(${lift.dy}px)`;
    if (i > lift.index && i <= lift.target) return `translateY(${-lift.step}px)`;
    if (i < lift.index && i >= lift.target) return `translateY(${lift.step}px)`;
    return undefined;
  };

  return (
    <div className="hs-sidebar-rail hs-rail" data-lifting={lift ? 'true' : undefined}>
      <div className="hs-rail-top">{props.top}</div>
      <div className="hs-scroll hs-sidebar-rail-scroll">
        {apps.map((app, i) => {
          const lit = active === app.id;
          const lifted = lift?.id === app.id;
          const { hover, tip } = tips(app.id, lift ? undefined : app.name);
          return (
            <span
              key={app.id}
              className={`${lit ? 'hs-boxact' : 'hs-hovbox'} hs-sidebar-rail-item hs-rail-plate`}
              aria-label={app.name}
              data-active={lit ? 'true' : undefined}
              data-lifted={lifted ? 'true' : undefined}
              data-slide={lift && (!lifted || lift.settling) ? 'true' : undefined}
              style={{ transform: shift(i) }}
              onPointerDown={(e) => press(app.id, i, e)}
              onClick={() => {
                if (!dropped.current) props.onOpen(app.id);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                if (!lift) props.onMenu(app.id, e);
              }}
              {...hover}
            >
              <span className="hs-sidebar-rail-mark">{app.mark}</span>
              {tip}
            </span>
          );
        })}
      </div>
      <Ladder rungs={props.ladder} notice={props.notice} />
      <span
        className="hs-glassbtn hs-sidebar-rail-market"
        aria-label="Marketplace"
        onClick={props.onMarketplace}
        {...market.hover}
      >
        <MarketGlyph size={18} />
        {market.tip}
      </span>
    </div>
  );
}
