/**
 * Writes `src/remix-paths.ts`: the path of every Remix Icon that
 * `src/shell-icons.tsx` names in a `remix('role', 'name')` call, read from
 * the `remixicon` package (Apache-2.0). The names are the ones shown on
 * https://remixicon.com/, so a new mark is picked there, named in
 * shell-icons.tsx, and this script run.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const ICONS = join(ROOT, 'node_modules/remixicon/icons');
const SOURCE = join(ROOT, 'src/shell-icons.tsx');
const OUT = join(ROOT, 'src/remix-paths.ts');

const files = new Map();
for (const category of readdirSync(ICONS)) {
  for (const file of readdirSync(join(ICONS, category))) {
    if (file.endsWith('.svg')) files.set(file.slice(0, -4), join(ICONS, category, file));
  }
}

const names = [
  ...new Set(
    [...readFileSync(SOURCE, 'utf8').matchAll(/remix\('[^']+', '([^']+)'/g)].map((m) => m[1]),
  ),
].sort();
if (names.length === 0) throw new Error('shell-icons.tsx names no Remix icons');

const lines = names.map((name) => {
  const file = files.get(name);
  if (!file) throw new Error(`no Remix icon named "${name}"`);
  const svg = readFileSync(file, 'utf8');
  const d = [...svg.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]).join(' ');
  if (!d) throw new Error(`no path in ${file}`);
  return `  '${name}': '${d}',`;
});

writeFileSync(
  OUT,
  `/**
 * The Remix Icon paths the shell draws, by their names on
 * https://remixicon.com/ (Apache-2.0), on the 24-unit viewBox. Written by
 * \`scripts/remix-icons.mjs\` from the \`remixicon\` package; not edited by hand.
 */
export const REMIX: Record<string, string> = {
${lines.join('\n')}
};
`,
);
console.log(`remix-paths.ts: ${names.length} icons`);
