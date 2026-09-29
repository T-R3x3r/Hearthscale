// Stages the catalogue into the two bundle roots a checkout has:
// `<target>/<profile>/`, which a hearthd built here reads beside its own
// executable, and `shell/bundle/`, which the Tauri bundler copies into the
// Server package — its `resources` paths are relative to the crate
// directory, which a target directory set elsewhere does not share.
//
//   node scripts/stage.mjs [--release]
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stageCatalog } from '../../../tools/release/catalog.mjs';

const profile = process.argv.includes('--release') ? 'release' : 'debug';
const target =
  process.env.CARGO_TARGET_DIR ?? fileURLToPath(new URL('../target/', import.meta.url));
const bundle = resolve(target, profile);
const packaged = fileURLToPath(new URL('../shell/bundle/', import.meta.url));

stageCatalog(bundle);
stageCatalog(packaged);
console.log(`bundle roots: ${bundle}, ${packaged}`);
