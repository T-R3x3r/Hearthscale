// Links the daemon's bundle into `apps/desktop/resources`: the part of
// the resources tree a development run needs, and the part the package
// step links before `stage-resources.mjs` copies the inference programs.
// The bundle's folder carries the daemon, its host scripts, its data and
// the design system's build, so the client reads all of them from it.
//
//   node tools/release/link-resources.mjs
//
// It is linked, not copied: a development run must read what the last
// build wrote, and electron-builder packs it from its own directory.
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
linkDir(join(repo, 'apps', 'hearthp', 'dist'), join(resources, 'hearthp'));
