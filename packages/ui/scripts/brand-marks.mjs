/**
 * Writes `src/brand-svg.ts`: the logo of every brand in `SOURCES`, as the
 * markup of one SVG, typed against the names `src/brand-marks.tsx`
 * declares. A `lobe:<file>` entry is read from `@lobehub/icons-static-svg`
 * (MIT), a `simple:<slug>` entry from `simple-icons` (CC0) in the text
 * colour and a `simple-color:<slug>` entry in the brand's own colour, and a
 * `file:<name>` entry from `brand/<name>.svg`, a mark vendored whole with its
 * own viewBox and its notice in `THIRD-PARTY-NOTICES.md`. An `image:<name>`
 * entry is such a vendored mark too large to repeat inline on every page
 * that shows it: it is named in `BRAND_FILES` instead, and
 * `src/brand-files.css`, also written here, draws it from its file. A brand
 * is added by naming it in both tables and running this script.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { format, resolveConfig } from 'prettier';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
// Resolved rather than joined: a hoisted install puts the packages in the
// workspace root's node_modules, not this one's.
const LOBE = join(
  fileURLToPath(import.meta.resolve('@lobehub/icons-static-svg/package.json')),
  '..',
  'icons',
);
const simple = createRequire(import.meta.url)('simple-icons');
const BRAND = join(ROOT, 'brand');
const OUT = join(ROOT, 'src/brand-svg.ts');
const CSS = join(ROOT, 'src/brand-files.css');

/** Where each brand's logo is read from. */
const SOURCES = {
  qwen: 'lobe:qwen-color',
  meta: 'lobe:meta-color',
  google: 'lobe:google-color',
  gemini: 'lobe:gemini-color',
  mistral: 'lobe:mistral-color',
  nvidia: 'lobe:nvidia-color',
  microsoft: 'lobe:microsoft-color',
  deepseek: 'lobe:deepseek-color',
  openai: 'lobe:openai',
  codex: 'lobe:codex-color',
  anthropic: 'lobe:anthropic',
  claude: 'lobe:claude-color',
  cursor: 'lobe:cursor',
  huggingface: 'lobe:huggingface-color',
  ollama: 'lobe:ollama',
  lmstudio: 'lobe:lmstudio',
  zhipu: 'lobe:zhipu-color',
  moonshot: 'lobe:moonshot',
  ibm: 'lobe:ibm',
  xai: 'lobe:xai',
  cohere: 'lobe:cohere-color',
  stability: 'lobe:stability-color',
  bfl: 'lobe:bfl',
  liquid: 'lobe:liquid',
  yi: 'lobe:yi-color',
  internlm: 'lobe:internlm-color',
  minimax: 'lobe:minimax-color',
  hunyuan: 'lobe:hunyuan-color',
  stepfun: 'lobe:stepfun-color',
  arcee: 'lobe:arcee-color',
  nousresearch: 'lobe:nousresearch',
  perplexity: 'lobe:perplexity-color',
  openrouter: 'lobe:openrouter-color',
  groq: 'lobe:groq',
  github: 'lobe:github',
  notion: 'lobe:notion',
  obsidian: 'lobe:obsidian-color',
  zapier: 'lobe:zapier-color',
  n8n: 'lobe:n8n-color',
  gitlab: 'simple:gitlab',
  linear: 'simple:linear',
  discord: 'simple:discord',
  figma: 'simple:figma',
  jira: 'simple:jira',
  trello: 'simple:trello',
  asana: 'simple:asana',
  todoist: 'simple:todoist',
  airtable: 'simple:airtable',
  gmail: 'simple:gmail',
  'google-drive': 'simple:googledrive',
  'google-calendar': 'simple:googlecalendar',
  dropbox: 'simple:dropbox',
  stripe: 'simple:stripe',
  cloudflare: 'simple:cloudflare',
  postgres: 'simple:postgresql',
  supabase: 'simple:supabase',
  vercel: 'simple:vercel',
  sentry: 'simple:sentry',
  apple: 'simple:apple',
  linux: 'image:linux-tux',
  windows: 'file:windows-tile',
  docker: 'simple-color:docker',
};

const entries = Object.entries(SOURCES).map(([brand, source]) => {
  const [kind, name] = source.split(':');
  return { brand, kind, name };
});

/** The `<svg>` for one brand drawn inline: its root attributes and inner
 *  markup, with the title and the sizing of the source stripped, at 100%
 *  of its box. */
function markup({ kind, name }) {
  if (kind === 'file') {
    const svg = readFileSync(join(BRAND, `${name}.svg`), 'utf8');
    const head = svg.match(/<svg([^>]*)>/);
    const box = head && head[1].match(/ viewBox="([^"]*)"/);
    if (!head || !box) throw new Error(`no svg root with a viewBox in ${name}.svg`);
    const inner = svg
      .slice(head.index + head[0].length)
      .replace(/<\/svg>\s*$/, '')
      .replace(/<title>[^<]*<\/title>/, '')
      .replace(/\s+/g, ' ')
      .replace(/> </g, '><')
      .trim();
    return `<svg viewBox="${box[1]}" xmlns:xlink="http://www.w3.org/1999/xlink" style="display:block;width:100%;height:100%">${inner}</svg>`;
  }
  if (kind === 'simple' || kind === 'simple-color') {
    const key = `si${name[0].toUpperCase()}${name.slice(1)}`;
    const icon = simple[key];
    if (!icon) throw new Error(`simple-icons holds no "${name}"`);
    const fill = kind === 'simple-color' ? `#${icon.hex}` : 'currentColor';
    return `<svg viewBox="0 0 24 24" fill="${fill}" style="display:block;width:100%;height:100%"><path d="${icon.path}"/></svg>`;
  }
  const svg = readFileSync(join(LOBE, `${name}.svg`), 'utf8');
  const head = svg.match(/^<svg([^>]*)>/);
  if (!head) throw new Error(`no svg root in ${name}.svg`);
  const attrs = [...head[1].matchAll(/ (fill|fill-rule)="([^"]*)"/g)]
    .map((m) => ` ${m[1]}="${m[2]}"`)
    .join('');
  const inner = svg
    .slice(head[0].length)
    .replace(/<\/svg>\s*$/, '')
    .replace(/<title>[^<]*<\/title>/, '');
  return `<svg viewBox="0 0 24 24"${attrs} style="display:block;width:100%;height:100%">${inner}</svg>`;
}

/** A single-quoted string literal, as the formatter writes them. */
const quote = (text) => `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

const files = entries.filter((e) => e.kind === 'image');
for (const { name } of files) {
  if (!/<svg[^>]* viewBox="[^"]*"/.test(readFileSync(join(BRAND, `${name}.svg`), 'utf8'))) {
    throw new Error(`no svg root with a viewBox in ${name}.svg`);
  }
}
const lines = entries
  .filter((e) => e.kind !== 'image')
  .map((e) => `  ${e.brand.includes('-') ? `'${e.brand}'` : e.brand}: ${quote(markup(e))},`);

writeFileSync(
  OUT,
  await format(
    `/**
 * The logo of every brand \`brand-marks.tsx\` names, as the markup of one
 * SVG, from the \`@lobehub/icons-static-svg\` (MIT) and \`simple-icons\`
 * (CC0) packages; the brands of the files under \`brand/\` are named in
 * \`BRAND_FILES\`, and \`brand-files.css\` draws them. Written by
 * \`scripts/brand-marks.mjs\`; not edited by hand.
 */
import type { Brand } from './brand-marks.js';

export const BRAND_FILES = [${files.map((e) => quote(e.brand)).join(', ')}] as const;

export const BRAND_SVG: Record<Exclude<Brand, (typeof BRAND_FILES)[number]>, string> = {
${lines.join('\n')}
};
`,
    { ...(await resolveConfig(OUT)), filepath: OUT },
  ),
);
writeFileSync(
  CSS,
  await format(
    `/* The marks of the brands in \`BRAND_FILES\`, each drawn from its file
   under \`brand/\`, which the build copies beside the stylesheet. Written by
   \`scripts/brand-marks.mjs\`; not edited by hand. */
${files
  .map(
    (e) =>
      `.hs-brand-mark[data-brand='${e.brand}'] {\n  background: url('./brand/${e.name}.svg') center / contain no-repeat;\n}`,
  )
  .join('\n')}
`,
    { ...(await resolveConfig(CSS)), filepath: CSS },
  ),
);
console.log(
  `brand-svg.ts: ${lines.length} brands inline; brand-files.css: ${files.length} drawn from files`,
);
