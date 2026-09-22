// The mark as terminal art, from the canonical mark and the icon's two
// gradient stops: its bars drawn with half-block characters, one cell
// holding two rows of the picture, bottoms aligned as in mark.svg.
//
//   terminal-mark.txt       the shape alone, in the terminal's own text
//                           colour: the Server's white mark
//   terminal-mark-gold.ans  the same shape in the client's gold, one
//                           24-bit colour per row from the top stop to
//                           the bottom one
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

const icon = readFileSync(new URL('./icon.svg', import.meta.url), 'utf8');
const stops = [...icon.matchAll(/stop-color="#([0-9a-f]{6})"/gi)].map(([, hex]) =>
  [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16)),
);
if (stops.length !== 2) throw new Error('icon.svg names two gradient stops');
const [top, foot] = stops;

/** One row of the mark, the foot of the picture at row ROWS - 1. */
function row(index) {
  const fromFoot = ROWS - 1 - index;
  return halves
    .map((half) => (half > 2 * fromFoot + 1 ? '██' : half > 2 * fromFoot ? '▄▄' : '  '))
    .join(' ');
}

const rows = Array.from({ length: ROWS }, (_, index) => row(index));

const gold = rows.map((line, index) => {
  const t = index / (ROWS - 1);
  const [r, g, b] = top.map((channel, i) => Math.round(channel + (foot[i] - channel) * t));
  return `\x1b[38;2;${r};${g};${b}m${line}\x1b[0m`;
});

writeFileSync(new URL('./terminal-mark.txt', import.meta.url), `${rows.join('\n')}\n`);
writeFileSync(new URL('./terminal-mark-gold.ans', import.meta.url), `${gold.join('\n')}\n`);
