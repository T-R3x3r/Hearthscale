/**
 * How the tabs of a lane share its width. A strip takes the first of a few
 * shapes that fits: every title whole, with the plus after the last tab;
 * every title whole; the title on screen whole and the others cut; the
 * title on screen whole and the others' marks alone; the title on screen
 * cut and the others' marks alone; every mark alone. A lone tab's
 * breadcrumb gives way in the same order: the plus, then the title's end,
 * then the title, then the app's name.
 */

/** How one tab shows: its whole title, its title cut at its end, or its
 *  mark alone. */
export type TabFit = 'full' | 'cut' | 'mark';

export interface StripFit {
  fits: TabFit[];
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
  const shape = (on: TabFit, others: TabFit): TabFit[] =>
    whole.map((_, i) => (i === active ? on : others));
  const all = sum(whole) + gaps;
  if (all + plus <= room) return { fits: shape('full', 'full'), plus: true };
  if (all <= room) return { fits: shape('full', 'full'), plus: false };
  const on = whole[active] ?? 0;
  const otherBare = sum(bare) - (bare[active] ?? 0);
  const otherCut = otherBare + cut * (whole.length - 1);
  if (on + gaps + otherCut <= room) return { fits: shape('full', 'cut'), plus: false };
  if (on + gaps + otherBare <= room) return { fits: shape('full', 'mark'), plus: false };
  if ((bare[active] ?? 0) + cut + gaps + otherBare <= room) {
    return { fits: shape('cut', 'mark'), plus: false };
  }
  return { fits: shape('mark', 'mark'), plus: false };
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
