// Fills `apps/desktop/resources` — the tree the client reads at
// `process.resourcesPath` once installed, and from the repository while a
// development run has no `resources` of its own.
//
//   node tools/release/stage-resources.mjs
//
// The inference programs are copied out of the Cargo target directory,
// which the house rule keeps outside the checkout, so no `extraResources`
// entry can name a fixed source for them. The design system's build, the
// bundled apps and the two host entries are linked instead of copied: a
// development run must read what the last build wrote, and electron-builder
// packs those three from their own directories.
import { copyFileSync, lstatSync, mkdirSync, realpathSync, symlinkSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stageInferenceBundle } from './engines.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const resources = join(repo, 'apps', 'desktop', 'resources');
const target =
  process.env.CARGO_TARGET_DIR ??
  join(process.env.LOCALAPPDATA ?? process.env.HOME, 'hearthscale-target');
const release = join(target, 'release');

function linkDir(from, to) {
  const info = lstatSync(to, { throwIfNoEntry: false });
  if (info?.isSymbolicLink()) {
    if (realpathSync(to) === realpathSync(from)) return;
    unlinkSync(to);
  } else if (info) {
    throw new Error(`${to} is a real directory; remove it and run again`);
  }
  symlinkSync(from, to, 'junction');
}

linkDir(join(repo, 'packages', 'ui', 'dist'), join(resources, 'ui'));
linkDir(join(repo, 'bundled'), join(resources, 'bundled'));
linkDir(join(repo, 'packages', 'platform', 'host'), join(resources, 'host'));

const inference = join(resources, 'inference');
mkdirSync(inference, { recursive: true });
copyFileSync(join(release, 'hearthd.exe'), join(inference, 'hearthd.exe'));
copyFileSync(join(release, 'hearthscale-server.exe'), join(inference, 'Hearthscale Server.exe'));
await stageInferenceBundle(inference);
console.log(`resources: ${resources}`);
