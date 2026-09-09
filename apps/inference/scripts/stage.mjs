// Stages the two bundle roots a checkout has: `<target>/<profile>/`, which a
// hearthd built here reads beside its own executable, and `shell/bundle/`,
// which the Tauri bundler copies into the Server package — its `resources`
// paths are relative to the crate directory, and the target directory is
// outside the checkout.
//
//   node scripts/stage.mjs [--release]
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stageInferenceBundle } from '../../../tools/release/engines.mjs';

const profile = process.argv.includes('--release') ? 'release' : 'debug';
const target =
  process.env.CARGO_TARGET_DIR ??
  join(process.env.LOCALAPPDATA ?? process.env.HOME, 'hearthscale-target');
const bundle = resolve(target, profile);
const packaged = fileURLToPath(new URL('../shell/bundle/', import.meta.url));

await stageInferenceBundle(bundle);
await stageInferenceBundle(packaged);
console.log(`bundle roots: ${bundle}, ${packaged}`);
