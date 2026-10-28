// Whether the time-zone data the platform's JavaScript engine carries is
// IANA's newest release. A backend's dates and zone offsets follow the
// engine's ICU data, which comes with the `deno_core_icudata` crate that
// `apps/platform/Cargo.lock` locks, so newer zone data comes with a newer
// `deno_core`. Run it before a release; it reads the crate from Cargo's
// registry, where a build of the platform put it.
//
//   node tools/release/zone-data.mjs
//
// Exits 1 when IANA has a newer release than the engine carries.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const lock = readFileSync(join(repo, 'apps', 'platform', 'Cargo.lock'), 'utf8');
const version = /name = "deno_core_icudata"\r?\nversion = "([^"]+)"/.exec(lock)?.[1];
if (!version) {
  console.error('apps/platform/Cargo.lock locks no deno_core_icudata');
  process.exit(1);
}

const sources = join(process.env.CARGO_HOME ?? join(homedir(), '.cargo'), 'registry', 'src');
const data = (existsSync(sources) ? readdirSync(sources) : [])
  .map((index) => join(sources, index, `deno_core_icudata-${version}`, 'src', 'icudtl.dat'))
  .find(existsSync);
if (!data) {
  console.error(`deno_core_icudata ${version} is not in ${sources}; build apps/platform first`);
  process.exit(1);
}

// ICU keeps the zone data's version, such as 2025b, as UTF-16 text, the
// one such text in the file, at an even or an odd byte.
const bytes = readFileSync(data);
const found = [
  ...new Set(
    [bytes, bytes.subarray(1)].flatMap(
      (from) => from.toString('utf16le').match(/\b20\d\d[a-z]\b/g) ?? [],
    ),
  ),
];
if (found.length !== 1) {
  console.error(`${data} names ${found.length} zone data versions, not one`);
  process.exit(1);
}
const [carried] = found;

const answer = await fetch('https://data.iana.org/time-zones/tzdb/version');
if (!answer.ok) {
  console.error(`IANA answered ${answer.status} for its newest release`);
  process.exit(1);
}
const newest = (await answer.text()).trim();

console.log(`the engine carries zone data ${carried} (deno_core_icudata ${version})`);
console.log(`IANA's newest release is ${newest}`);
if (carried < newest) {
  console.log('the engine is behind: a newer deno_core brings newer zone data');
  process.exit(1);
}
