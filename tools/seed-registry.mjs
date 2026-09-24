// Writes `apps/hearthp/data/registry.json`, the catalogue a first run browses before
// it has fetched one, from the live catalogue: the entries named on the
// command line, with each icon fetched and inlined as a `data:` URL so a
// machine with no network still draws the cards.
//
//   node tools/seed-registry.mjs [catalogue url] id [id …]
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const url = args[0]?.startsWith('http') ? args.shift() : 'https://hearthscale.com/api/market';
if (args.length === 0) throw new Error('name the ids the seed holds');

const { entries } = await (await fetch(url)).json();
const missing = args.filter((id) => !entries.some((e) => e.id === id));
if (missing.length > 0) throw new Error(`the catalogue lists no ${missing.join(', ')}`);

async function inline(address) {
  if (address.startsWith('data:')) return address;
  const response = await fetch(address);
  if (!response.ok) throw new Error(`${address} answered ${response.status}`);
  const type = response.headers.get('content-type')?.split(';')[0];
  if (type !== 'image/svg+xml' && type !== 'image/png') {
    throw new Error(`${address} is ${type}, not an SVG or a PNG`);
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  return `data:${type};base64,${bytes.toString('base64')}`;
}

/** An icon, or its pair, inlined. */
async function inlineIcon(icon) {
  return typeof icon === 'string'
    ? inline(icon)
    : { light: await inline(icon.light), dark: await inline(icon.dark) };
}

const seed = [];
for (const id of args) {
  const entry = entries.find((e) => e.id === id);
  seed.push(entry.kind === 'connector' ? entry : { ...entry, icon: await inlineIcon(entry.icon) });
}
const file = fileURLToPath(new URL('../apps/hearthp/data/registry.json', import.meta.url));
writeFileSync(file, `${JSON.stringify({ entries: seed }, null, 2)}\n`);
console.log(`wrote ${seed.length} entries to ${file}`);
