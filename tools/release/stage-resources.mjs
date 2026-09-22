// Fills `apps/desktop/resources` — the tree the client reads at
// `process.resourcesPath` once installed, and from the repository while a
// development run has no `resources` of its own: the links
// `link-resources.mjs` makes, and the inference programs.
//
//   node tools/release/stage-resources.mjs
//
// The inference programs are copied out of the Cargo target directory,
// which the house rule keeps outside the checkout, so no `extraResources`
// entry can name a fixed source for them.
import { copyFileSync, cpSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stageCatalog } from './catalog.mjs';
import './link-resources.mjs';

const EXE = process.platform === 'win32' ? '.exe' : '';
const repo = fileURLToPath(new URL('../../', import.meta.url));
const resources = join(repo, 'apps', 'desktop', 'resources');
const target =
  process.env.CARGO_TARGET_DIR ??
  join(process.env.LOCALAPPDATA ?? process.env.HOME, 'hearthscale-target');
const release = join(target, 'release');

/** The Server program, under the name this platform's install layout gives
 *  it. macOS takes Tauri's application bundle whole, because a bundle is
 *  sealed over its own contents and the executable alone is not the
 *  program; Windows and Linux take the bare executable. */
function stageServer(into) {
  if (process.platform === 'darwin') {
    const bundle = join(into, 'Hearthscale Server.app');
    rmSync(bundle, { recursive: true, force: true });
    cpSync(join(release, 'bundle', 'macos', 'Hearthscale Server.app'), bundle, {
      recursive: true,
    });
    return;
  }
  copyFileSync(
    join(release, `hearthscale-server${EXE}`),
    join(into, process.platform === 'win32' ? 'Hearthscale Server.exe' : 'hearthscale-server'),
  );
}

const inference = join(resources, 'inference');
mkdirSync(inference, { recursive: true });
copyFileSync(join(release, `hearthd${EXE}`), join(inference, `hearthd${EXE}`));
stageServer(inference);
stageCatalog(inference);
console.log(`resources: ${resources}`);
