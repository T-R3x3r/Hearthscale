// Links the design system's build, the bundled apps and the app host's
// folder into `apps/desktop/resources`: the part of the resources tree a
// development run needs, and the part `stage-resources.mjs` links before it
// copies the inference programs.
//
//   node tools/release/link-resources.mjs
//
// They are linked, not copied: a development run must read what the last
// build wrote, and electron-builder packs those three from their own
// directories.
import { lstatSync, realpathSync, symlinkSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const resources = join(repo, 'apps', 'desktop', 'resources');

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
