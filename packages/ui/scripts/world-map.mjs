/**
 * Writes `src/world-paths.ts`: the outline of every country as an SVG path,
 * keyed by its ISO 3166-1 alpha-2 code, on the Equal Earth projection.
 * The shapes are the 1:110m countries of Natural Earth (public domain), as
 * the `world-atlas` package (ISC) ships them in TopoJSON; `topojson-client`
 * turns them into GeoJSON, `d3-geo` projects them, and `i18n-iso-countries`
 * maps their numeric codes to the alpha-2 codes the usage events carry.
 * Antarctica is left out, so the land fills the picture. A shape with no
 * code of its own (Northern Cyprus, Somaliland) is drawn as land with no
 * figures.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { geoEqualEarth, geoPath } from 'd3-geo';
import countries from 'i18n-iso-countries';
import { format, resolveConfig } from 'prettier';
import { feature } from 'topojson-client';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const OUT = join(ROOT, 'src/world-paths.ts');
// Resolved rather than joined: a hoisted install puts the package in the
// workspace root's node_modules, not this one's.
const ATLAS = fileURLToPath(import.meta.resolve('world-atlas/countries-110m.json'));

/** The width of the picture in its own units; the height follows. */
const WIDTH = 1000;
/** Antarctica's numeric code. */
const ANTARCTICA = '010';
/** Kosovo has no numeric code; PostHog and Cloudflare name it XK. */
const NAMED = { Kosovo: 'XK' };

const topology = JSON.parse(readFileSync(ATLAS, 'utf8'));
const all = feature(topology, topology.objects.countries);
const shown = {
  type: 'FeatureCollection',
  features: all.features.filter((country) => country.id !== ANTARCTICA),
};
const projection = geoEqualEarth().fitWidth(WIDTH, shown);
const path = geoPath(projection).digits(1);
const [[, top], [, bottom]] = path.bounds(shown);
const height = Math.ceil(bottom - top);
projection.translate([projection.translate()[0], projection.translate()[1] - top]);

const coded = new Map();
const land = [];
for (const country of shown.features) {
  const d = path(country);
  if (!d) continue;
  const code =
    (country.id && countries.numericToAlpha2(country.id)) || NAMED[country.properties.name];
  if (code) coded.set(code, coded.has(code) ? `${coded.get(code)}${d}` : d);
  else land.push(d);
}
const codes = [...coded.keys()].sort();

// Formatted the way the repository's formatter would, so a build leaves
// the file as the formatter would write it.
const source = `/**
 * The countries of the world on the Equal Earth projection, as SVG paths
 * in a box of \`WORLD_SIZE\`: Natural Earth's 1:110m countries (public
 * domain) from the \`world-atlas\` package (ISC). Written by
 * \`scripts/world-map.mjs\`; not edited by hand.
 */
export const WORLD_SIZE = { width: ${WIDTH}, height: ${height} } as const;

/** Each country's outline, by its ISO 3166-1 alpha-2 code. */
export const WORLD_COUNTRIES: Record<string, string> = {
${codes.map((code) => `  ${code}: '${coded.get(code)}',`).join('\n')}
};

/** The land that has no code of its own. */
export const WORLD_LAND: readonly string[] = [
${land.map((d) => `  '${d}',`).join('\n')}
];
`;
writeFileSync(OUT, await format(source, { ...(await resolveConfig(OUT)), filepath: OUT }));
console.log(`world-paths.ts: ${codes.length} countries, ${land.length} other shapes`);
