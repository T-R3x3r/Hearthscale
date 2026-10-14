/**
 * How the tabs of a lane share the room beside its plus and its folded
 * fan. A strip shows every title whole, the tabs sharing what is left
 * alike up to the widest a tab may be; else the title on screen whole,
 * and of the others those nearest it with their titles cut while there is
 * room and the rest with their marks alone; else the title on screen cut
 * and every other mark alone; else every mark alone, and the strip
 * scrolls. A lone tab's breadcrumb gives way in the same order: the
 * title's end, then the title, then the app's name.
 */

/** How one tab shows: its whole title, its title cut at its end, or its
 *  mark alone. */
export type TabFit = 'full' | 'cut' | 'mark';

export interface StripFit {
  fits: TabFit[];
  widths: number[];
}

const sum = (widths: readonly number[]) => widths.reduce((a, b) => a + b, 0);

/** Widths of at least `whole` and at most `max`, the least raised first
 *  and alike while `free` lasts. */
function level(whole: readonly number[], max: number, free: number): number[] {
  const at = (line: number) => whole.map((w) => Math.max(w, Math.min(line, max)));
  let low = 0;
  let high = max;
  for (let i = 0; i < 30; i++) {
    const line = (low + high) / 2;
    if (sum(at(line)) <= free) low = line;
    else high = line;
  }
  return at(low);
}

/** The shape of a strip with `room` pixels for tabs `gap` apart, each
 *  `whole` wide with its whole title, at most `max`, and `bare` wide with
 *  its mark alone; a cut tab is `cut` wider than its mark at the least. */
export function fitStrip({
  room,
  gap,
  whole,
  bare,
  max,
  cut,
  active,
}: {
  room: number;
  gap: number;
  whole: readonly number[];
  bare: readonly number[];
  max: number;
  cut: number;
  active: number;
}): StripFit {
  const free = room - gap * (whole.length - 1);
  if (sum(whole) <= free) return { fits: whole.map(() => 'full'), widths: level(whole, max, free) };
  const fits: TabFit[] = whole.map((_, i) => (i === active ? 'full' : 'mark'));
  const widths = [...bare];
  const rest = free - (sum(bare) - (bare[active] ?? 0));
  let left = rest - (whole[active] ?? 0);
  if (left < 0) {
    if (rest >= (bare[active] ?? 0) + cut) {
      fits[active] = 'cut';
      widths[active] = Math.min(whole[active] ?? 0, rest);
    } else {
      fits[active] = 'mark';
    }
    return { fits, widths };
  }
  widths[active] = whole[active] ?? 0;
  const near = whole
    .map((_, i) => i)
    .filter((i) => i !== active)
    .sort((a, b) => Math.abs(a - active) - Math.abs(b - active) || a - b);
  // Each takes the least of a title, or its whole title where that is
  // shorter; what is left widens them, at most to their whole titles.
  const cutting: number[] = [];
  for (const i of near) {
    const need = Math.min(cut, (whole[i] ?? 0) - (bare[i] ?? 0));
    if (left < need) break;
    fits[i] = 'cut';
    widths[i] = (bare[i] ?? 0) + need;
    cutting.push(i);
    left -= need;
  }
  let growing = cutting.filter((i) => widths[i]! < (whole[i] ?? 0));
  while (left > 0.5 && growing.length > 0) {
    const share = left / growing.length;
    for (const i of growing) {
      const add = Math.min(share, (whole[i] ?? 0) - widths[i]!);
      widths[i] = widths[i]! + add;
      left -= add;
    }
    growing = growing.filter((i) => widths[i]! < (whole[i] ?? 0) - 0.5);
  }
  return { fits, widths };
}

/** How a lone tab's breadcrumb shows: whole, its title cut at its end,
 *  its app's name alone, or its mark alone. */
export type CrumbFit = 'full' | 'cut' | 'app' | 'mark';

/** The shape of a breadcrumb with `room` pixels: `whole` wide with
 *  everything, `head` wide with all but its title's words, `bare` wide
 *  with its mark alone; a cut part shows `cut` of its words at the least. */
export function fitCrumb({
  room,
  whole,
  head,
  bare,
  cut,
}: {
  room: number;
  whole: number;
  head: number;
  bare: number;
  cut: number;
}): CrumbFit {
  if (whole <= room) return 'full';
  if (head + cut <= room) return 'cut';
  if (bare + cut <= room) return 'app';
  return 'mark';
}

/** The width of an element's words on one line, cut or not. */
export function wordsWidth(el: Element): number {
  const range = document.createRange();
  range.selectNodeContents(el);
  return range.getBoundingClientRect().width;
}

/** Marks every element whose words its box cuts, for the fade at its end. */
export function markCut(els: Iterable<HTMLElement>): void {
  for (const el of els) el.toggleAttribute('data-cut', el.scrollWidth > el.clientWidth + 0.5);
}
