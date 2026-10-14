/**
 * Writes `TOKENS.md`: every token `src/theme.css` sets on `.hs-shell`, with
 * its default, its light value, what it holds under reduced motion, and
 * who may set it. Read from the sheet itself, so the reference is true to
 * the build that wrote it.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { format, resolveConfig } from 'prettier';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const SHEET = readFileSync(join(ROOT, 'src/theme.css'), 'utf8');
const OUT = join(ROOT, 'TOKENS.md');

/** The declarations of the first rule whose selector is `head`, in order,
 *  read past comments, strings and nested parentheses. */
function block(head) {
  const start = SHEET.indexOf(`${head} {`);
  if (start < 0) throw new Error(`theme.css has no rule ${head}`);
  const tokens = new Map();
  let i = start + head.length + 2;
  let depth = 0;
  let text = '';
  while (i < SHEET.length) {
    if (SHEET.startsWith('/*', i)) {
      i = SHEET.indexOf('*/', i) + 2;
      continue;
    }
    const c = SHEET[i];
    if (c === "'" || c === '"') {
      const end = SHEET.indexOf(c, i + 1);
      text += SHEET.slice(i, end + 1);
      i = end + 1;
      continue;
    }
    if (c === '(') depth++;
    if (c === ')') depth--;
    if (depth === 0 && (c === ';' || c === '}')) {
      const colon = text.indexOf(':');
      const name = text.slice(0, colon).trim();
      if (name.startsWith('--'))
        tokens.set(
          name,
          text
            .slice(colon + 1)
            .replace(/\s+/g, ' ')
            .trim(),
        );
      text = '';
      if (c === '}') return tokens;
    } else text += c;
    i++;
  }
  throw new Error(`theme.css leaves ${head} open`);
}

const base = new Map([...block('@theme'), ...block('  .hs-shell')]);
const light = block("[data-theme='light'] .hs-shell:not([data-theme='dark'])");
const reduced = block('  @media (prefers-reduced-motion: reduce) {\n    .hs-shell');

/** Written on the element at run time or by the desktop, never by a sheet. */
const RUNTIME =
  /^--(gs|chat-size|hue|share|compose-height|b\d-[a-z]|fan-(n|k)|tab-(whole|open|bare|w)|strip-w)$/;

/** Whether a value is a colour: a literal, a mix, an RGB triplet, or a
 *  token that holds one. A gradient carries geometry, so it belongs to the
 *  theme, except the accent ramps, which a colourway recolours whole. */
function colour(name, value) {
  if (/^(--accent-grad|--accent-grad-off)$/.test(name)) return true;
  if (/^(#[0-9a-f]{3,8}|rgba?\(|hsla?\(|oklch\(|color-mix\()/i.test(value))
    return !/var\(--gs\)/.test(value);
  if (/^\d+ \d+ \d+$/.test(value)) return true;
  const ref = /^var\((--[\w-]+)\)$/.exec(value);
  return ref ? base.has(ref[1]) && colour(ref[1], base.get(ref[1])) : false;
}

const cell = (value) => {
  if (value === undefined) return '';
  const short = value.length > 72 ? `${value.slice(0, 70)}…` : value;
  return `\`${short.replace(/\|/g, '\\|')}\``;
};

/** What a length counted in the scale's unit holds at the unit's default,
 *  or undefined for a value that reads any other token. */
const UNIT = parseFloat(base.get('--space'));
function atUnit(value) {
  if (!value.includes('var(--space)')) return undefined;
  const px = value
    .replace(/calc\(var\(--space\) \* (-?[\d.]+)\)/g, (_, n) => `${+(n * UNIT).toFixed(4)}px`)
    .replace(/var\(--space\)/g, `${UNIT}px`);
  return /var\(|calc\(/.test(px) ? undefined : px;
}

const rows = [...base].map(([name, value]) => {
  const runtime = RUNTIME.test(name);
  const built = /var\(--gs\)/.test(value);
  const counted = atUnit(value);
  const notes = [
    runtime && 'written at run time',
    built && 'built from `--gs`: set its inputs',
    counted && `${cell(counted)} at the default \`--space\``,
    reduced.has(name) && `reduced motion: ${cell(reduced.get(name))}`,
  ].filter(Boolean);
  return `| \`${name}\` | ${cell(value)} | ${cell(light.get(name))} | ${runtime || built ? 'no' : 'yes'} | ${
    !runtime && !built && colour(name, value) ? 'yes' : 'no'
  } | ${notes.join('; ')} |`;
});

/** Each corner token and the selectors whose corner reads it, from the
 *  sheet and the sheets of this package it imports: a rule's selector and
 *  its `border-radius`, comments left out. */
const corners = new Map();
const SHEETS = [
  'theme.css',
  ...[...SHEET.matchAll(/@import '\.\/([^']+\.css)'/g)].map((m) => m[1]),
];
for (const file of SHEETS) {
  const text = readFileSync(join(ROOT, 'src', file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, selector, body] of text.matchAll(/([^{};]+)\{([^{}]*)\}/g)) {
    const radius = [
      ...body.matchAll(/(?:^|;)\s*border-(?:(?:top|bottom)-(?:left|right)-)?radius:\s*([^;]+)/g),
    ]
      .map((m) => m[1])
      .join(' ');
    if (!radius) continue;
    for (const [, token] of radius.matchAll(/var\((--(?:r|switch)[\w-]*)\)/g)) {
      const list = corners.get(token) ?? new Set();
      list.add(selector.replace(/\s+/g, ' ').trim());
      corners.set(token, list);
    }
  }
}
const cornerRows = [...corners]
  .sort(([a], [b]) => a.localeCompare(b))
  .map(
    ([token, selectors]) =>
      `| \`${token}\` | ${[...selectors].map((s) => `\`${s}\``).join(', ')} |`,
  );

const source = `# Design tokens

Generated by \`scripts/tokens.mjs\` from \`src/theme.css\` and the sheets
it imports at each build of this package. Edit the sheets, not this file.
The README groups the tokens by role. The theme guide of the developer
documentation shows the two sections below as they are written here.

## Every token

Every token is set on \`.hs-shell\`. **Theme** says whether a theme's
\`theme.css\` may set it. **Colourway** says whether a colourway's
\`light.css\` and \`dark.css\` may set it: a colourway sets colours only, and
the alphas, shadows, grain and gradient geometry belong to the theme.
**Light** is the value under \`[data-theme='light']\` where it differs.

\`--space\` is the scale's unit: every inset, gap, offset, line box and
part size in the shell is a count of it, \`calc(var(--space) * n)\`. A
theme that sets it changes the density of the whole app; the tokens
counted in it (the Note gives what each holds at the default unit) set
one family apart.

| Token | Default | Light | Theme | Colourway | Note |
| --- | --- | --- | --- | --- | --- |
${rows.join('\n')}

## Corners by role

The selectors whose corner reads each token. A theme reshapes a role
through its token; it selects a class only to set one family apart.

| Token | Selectors |
| --- | --- |
${cornerRows.join('\n')}
`;

writeFileSync(OUT, await format(source, { ...(await resolveConfig(OUT)), filepath: OUT }));
