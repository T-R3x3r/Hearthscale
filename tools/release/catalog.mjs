// The inference bundle root: the release's `catalog.json` beside the
// daemon's executable. A running `hearthd` reads it there, and the installed
// client carries the same file at `resources/inference`. No engine is in
// it: the daemon fetches the release's pinned builds into the data root on
// first boot.
import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const inference = fileURLToPath(new URL('../../apps/inference/', import.meta.url));

export function stageCatalog(bundle) {
  mkdirSync(bundle, { recursive: true });
  copyFileSync(join(inference, 'catalog.json'), join(bundle, 'catalog.json'));
}
