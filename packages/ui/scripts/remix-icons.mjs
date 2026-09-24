/**
 * Writes `src/remix-paths.ts`: the path of every Remix Icon that
 * `src/shell-icons.tsx` names in a `remix('role', 'name')` call or
 * `src/chat-icons.tsx` in a `mark('role', 'name')` call, read from the
 * `remixicon` package (Apache-2.0). The names are the ones shown on
 * https://remixicon.com/, so a new mark is picked there, named in one of
 * those two files, and this script run.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { format, resolveConfig } from 'prettier';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
// Resolved rather than joined: a hoisted install puts the package in the
// workspace root's node_modules, not this one's.
const ICONS = join(fileURLToPath(import.meta.resolve('remixicon/package.json')), '..', 'icons');
const SOURCES = [
  join(ROOT, 'src/shell-icons.tsx'),
  join(ROOT, 'src/chat-icons.tsx'),
  join(ROOT, 'src/docs/icons.tsx'),
];
const OUT = join(ROOT, 'src/remix-paths.ts');

const files = new Map();
for (const category of readdirSync(ICONS)) {
  for (const file of readdirSync(join(ICONS, category))) {
    if (file.endsWith('.svg')) files.set(file.slice(0, -4), join(ICONS, category, file));
  }
}

const names = [
  ...new Set(
    SOURCES.flatMap((source) =>
      [
        ...readFileSync(source, 'utf8').matchAll(
          /\b(?:remix|mark)\('[^']+', '([^']+)'|\bdocsIcon\('([^']+)'\)/g,
        ),
      ].map((m) => m[1] ?? m[2]),
    ),
  ),
].sort();
if (names.length === 0) throw new Error('no source names a Remix icon');

const lines = names.map((name) => {
  const file = files.get(name);
  if (!file) throw new Error(`no Remix icon named "${name}"`);
  const svg = readFileSync(file, 'utf8');
  const d = [...svg.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]).join(' ');
  if (!d) throw new Error(`no path in ${file}`);
  return `  '${name}': '${d}',`;
});

// Formatted the way the repository's formatter would, so a build leaves
// the file as the commit holds it.
const source = `/**
 * The Remix Icon paths the shell draws, by their names on
 * https://remixicon.com/ (Apache-2.0), on the 24-unit viewBox. Written by
 * \`scripts/remix-icons.mjs\` from the \`remixicon\` package; not edited by hand.
 */
export const REMIX: Record<string, string> = {
${lines.join('\n')}
};
`;
writeFileSync(OUT, await format(source, { ...(await resolveConfig(OUT)), filepath: OUT }));
console.log(`remix-paths.ts: ${names.length} icons`);
