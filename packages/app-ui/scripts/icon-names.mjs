/**
 * Writes `src/icon-names.ts`: the name of every icon of the Remix Icon
 * font, read from the `ri-<name>` classes of the sheet the `remixicon`
 * package ships, so `Icon` takes exactly the names the font draws. The
 * names are the ones shown on https://remixicon.com/.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { format, resolveConfig } from 'prettier';

const SHEET = fileURLToPath(import.meta.resolve('remixicon/fonts/remixicon.css'));
const OUT = fileURLToPath(new URL('../src/icon-names.ts', import.meta.url));

const names = [
  ...new Set(
    [...readFileSync(SHEET, 'utf8').matchAll(/^\.ri-([a-z0-9-]+):before\s*\{/gm)].map((m) => m[1]),
  ),
].sort();
if (names.length < 1000) throw new Error(`remixicon.css names ${names.length} icons`);

// Formatted the way the repository's formatter would, so a build leaves
// the file as the commit holds it.
const source = `/**
 * The name of every icon of the Remix Icon font, as https://remixicon.com/
 * shows it. Written by \`scripts/icon-names.mjs\` from the \`remixicon\`
 * package; not edited by hand.
 */
export type IconName =
${names.map((name) => `  | '${name}'`).join('\n')};
`;
const options = { ...(await resolveConfig(OUT)), filepath: OUT };
writeFileSync(OUT, await format(source, options));
