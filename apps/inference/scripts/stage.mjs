// Stages the bundle root a running hearthd reads beside its own executable:
// `<target>/<profile>/`, the same tree the installed client carries at
// `resources/inference`.
//
//   node scripts/stage.mjs [--release]
import { join, resolve } from 'node:path';
import { stageInferenceBundle } from '../../../tools/release/engines.mjs';

const profile = process.argv.includes('--release') ? 'release' : 'debug';
const target =
  process.env.CARGO_TARGET_DIR ??
  join(process.env.LOCALAPPDATA ?? process.env.HOME, 'hearthscale-target');
const bundle = resolve(target, profile);

await stageInferenceBundle(bundle);
console.log(`bundle root: ${bundle}`);
