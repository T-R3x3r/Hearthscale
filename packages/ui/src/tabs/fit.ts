/**
 * How the tabs of a lane share its width. A strip shows every title whole,
 * with the plus after the last tab where it fits; else the title on screen
 * whole, and of the others those nearest it with their titles cut while
 * there is room and the rest with their marks alone; else the title on
 * screen cut and every other mark alone; else every mark alone. A lone
 * tab's breadcrumb gives way in the same order: the plus, then the title's
 * end, then the title, then the app's name.
 */

/** How one tab shows: its whole title, its title cut at its end, or its
 *  mark alone. */
export type TabFit = 'full' | 'cut' | 'mark';

export interface StripFit {
  fits: TabFit[];
  /** Beside tabs of marks, the width of each cut tab; none elsewhere. */
  cuts: (number | null)[];
  plus: boolean;
}

/** The shape of a strip `room` pixels wide whose tabs, `gap` apart, are
 *  `whole` wide with their whole titles and `bare` wide with their marks
 *  alone; a cut tab is `cut` wider than its mark at the least, and the plus
 *  takes `plus` with the gap before it. */
export function fitStrip({
  room,
  gap,
  whole,
  bare,
  cut,
  active,
  plus,
}: {
  room: number;
  gap: number;
  whole: readonly number[];
  bare: readonly number[];
  cut: number;
  active: number;
  plus: number;
}): StripFit {
  const gaps = gap * (whole.length - 1);
  const sum = (widths: readonly number[]) => widths.reduce((a, b) => a + b, 0);
  const cuts: (number | null)[] = whole.map(() => null);
  const all = sum(whole) + gaps;
  if (all + plus <= room) return { fits: whole.map(() => 'full'), cuts, plus: true };
  if (all <= room) return { fits: whole.map(() => 'full'), cuts, plus: false };
  const fits: TabFit[] = whole.map((_, i) => (i === active ? 'full' : 'mark'));
  const marks = sum(bare) - (bare[active] ?? 0);
  const rest = room - gaps - marks;
  let left = rest - (whole[active] ?? 0);
  if (left < 0) {
    if (rest >= (bare[active] ?? 0) + cut) {
      fits[active] = 'cut';
      cuts[active] = Math.min(whole[active] ?? 0, rest);
    } else {
      fits[active] = 'mark';
    }
    return { fits, cuts, plus: false };
  }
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
    cuts[i] = (bare[i] ?? 0) + need;
    cutting.push(i);
    left -= need;
  }
  let growing = cutting.filter((i) => cuts[i]! < (whole[i] ?? 0));
  while (left > 0.5 && growing.length > 0) {
    const share = left / growing.length;
    for (const i of growing) {
      const add = Math.min(share, (whole[i] ?? 0) - cuts[i]!);
      cuts[i] = cuts[i]! + add;
      left -= add;
    }
    growing = growing.filter((i) => cuts[i]! < (whole[i] ?? 0) - 0.5);
  }
  return { fits, cuts, plus: false };
}

/** How a lone tab's breadcrumb shows: whole, its title cut at its end,
 *  its app's name alone, or its mark alone. */
export type CrumbFit = 'full' | 'cut' | 'app' | 'mark';

/** The shape of a breadcrumb with `room` pixels: `whole` wide with
 *  everything, `head` wide with all but its title's words, `bare` wide
 *  with its mark alone; a cut part shows `cut` of its words at the least,
 *  and the plus takes `plus` with the gap before it. */
export function fitCrumb({
  room,
  whole,
  head,
  bare,
  cut,
  plus,
}: {
  room: number;
  whole: number;
  head: number;
  bare: number;
  cut: number;
  plus: number;
}): { fit: CrumbFit; plus: boolean } {
  if (whole + plus <= room) return { fit: 'full', plus: true };
  if (whole <= room) return { fit: 'full', plus: false };
  if (head + cut <= room) return { fit: 'cut', plus: false };
  if (bare + cut <= room) return { fit: 'app', plus: false };
  return { fit: 'mark', plus: false };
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
