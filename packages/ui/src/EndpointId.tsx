import { useFloatingTips } from './ShellMenu.js';

/** An endpoint id as a person reads and compares it: its first and last
 *  eight characters. */
export const shortKey = (id: string) => `${id.slice(0, 8)}…${id.slice(-8)}`;

/**
 * An endpoint id beside the name a computer gives itself: its short form
 * in machine text, the whole id in a tip.
 * @category Typography
 */
export function EndpointId({ id }: { id: string }) {
  const { hover, tip } = useFloatingTips()('id', id);
  return (
    <span className="hs-mono" {...hover}>
      {shortKey(id)}
      {tip}
    </span>
  );
}
