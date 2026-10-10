/**
 * The system button and its ladder. A press unfolds the rungs upward, one
 * after another from the button, on a small glass backing over the app
 * plates; a second press, Escape, a press elsewhere or a press on a rung
 * folds it. A solid dot on the button says a rung waits for the person.
 * The button and each rung are buttons the keyboard reaches and presses
 * with Enter or Space.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { pressOnKey } from '../press.js';
import { LadderCloseGlyph, LadderOpenGlyph } from '../shell-icons.js';
import { useFloatingTips } from '../ShellMenu.js';
import type { RailRung } from './types.js';

export function Ladder({ rungs, notice }: { rungs: readonly RailRung[]; notice: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: globalThis.PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const fold = () => setOpen(false);
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', key);
    window.addEventListener('blur', fold);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('keydown', key);
      window.removeEventListener('blur', fold);
    };
  }, [open]);

  const tips = useFloatingTips('right');
  const system = tips('system', open ? undefined : 'System');
  return (
    <div ref={box} className="hs-ladder" data-open={open ? 'true' : 'false'}>
      {open && (
        <div className="hs-ladder-rungs">
          {rungs.map((rung, i) => {
            const style: CSSProperties = {
              animationDelay: `calc(var(--dur-stagger) * ${rungs.length - 1 - i})`,
            };
            const { hover, tip } = tips(rung.id, rung.label, rung.keys);
            return (
              <span
                key={rung.id}
                className={`${rung.solid ? '' : rung.active ? 'hs-boxact ' : 'hs-hovbox '}hs-sidebar-rail-item hs-ladder-rung`}
                data-solid={rung.solid ? 'true' : undefined}
                data-active={rung.active ? 'true' : undefined}
                data-pressed={rung.pressed ? 'true' : undefined}
                role="button"
                tabIndex={0}
                aria-label={rung.label}
                style={style}
                onClick={() => {
                  if (rung.pressed || !rung.onPress) return;
                  setOpen(false);
                  rung.onPress();
                }}
                onKeyDown={pressOnKey}
                {...hover}
              >
                {rung.icon}
                {tip}
              </span>
            );
          })}
        </div>
      )}
      <span
        className="hs-hovbox hs-sidebar-rail-item hs-ladder-button"
        role="button"
        tabIndex={0}
        aria-label="System"
        aria-expanded={open}
        onClick={() => setOpen((was) => !was)}
        onKeyDown={pressOnKey}
        {...system.hover}
      >
        {open ? <LadderCloseGlyph size={18} /> : <LadderOpenGlyph size={18} />}
        {notice && <span className="hs-ladder-dot" />}
        {system.tip}
      </span>
    </div>
  );
}
