// The mark as terminal art, from the canonical mark: its bars drawn with
// half-block characters, one cell holding two rows of the picture,
// bottoms aligned as in mark.svg.
//
//   terminal-mark.txt  the shape alone, in the terminal's own text
//                      colour: the Server's white mark
//
//   node web/brand/generate-terminal-mark.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { URL } from 'node:url';

const ROWS = 6;

const mark = readFileSync(new URL('./mark.svg', import.meta.url), 'utf8');
const heights = [...mark.matchAll(/<path d="M[\d.]+ ([\d.]+)V([\d.]+)"\/>/g)].map(
  ([, foot, top]) => Number(foot) - Number(top),
);
if (heights.length === 0) throw new Error('mark.svg names no bars');
const tallest = Math.max(...heights);
const halves = heights.map((height) => Math.round((height / tallest) * ROWS * 2));

/** One row of the mark, the foot of the picture at row ROWS - 1. */
function row(index) {
  const fromFoot = ROWS - 1 - index;
  return halves
    .map((half) => (half > 2 * fromFoot + 1 ? '██' : half > 2 * fromFoot ? '▄▄' : '  '))
    .join(' ');
}

const rows = Array.from({ length: ROWS }, (_, index) => row(index));

writeFileSync(new URL('./terminal-mark.txt', import.meta.url), `${rows.join('\n')}\n`);
