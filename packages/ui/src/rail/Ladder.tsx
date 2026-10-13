/**
 * The system ladder: a fan of rungs folded at the rail's foot, with the
 * last rung in the fold's place, that unfolds upward on the rail itself.
 * A solid dot on the fold says a rung waits for the person.
 */
import { Fan } from '../fan/Fan.js';
import type { RailRung } from './types.js';

export function Ladder({ rungs, notice }: { rungs: readonly RailRung[]; notice: boolean }) {
  return (
    <Fan
      axis="column"
      label="System"
      className="hs-ladder"
      itemClass="hs-sidebar-rail-item hs-ladder-rung"
      tips="right"
      items={rungs.map((rung) => ({
        id: rung.id,
        label: rung.label,
        icon: rung.icon,
        keys: rung.keys,
        className: rung.solid ? '' : rung.active ? 'hs-boxact' : 'hs-hovbox',
        data: {
          'data-solid': rung.solid ? 'true' : undefined,
          'data-active': rung.active ? 'true' : undefined,
          'data-pressed': rung.pressed ? 'true' : undefined,
        },
        ...(rung.onPress && !rung.pressed && { onPress: rung.onPress }),
      }))}
      notice={notice && <span className="hs-ladder-dot" />}
    />
  );
}
