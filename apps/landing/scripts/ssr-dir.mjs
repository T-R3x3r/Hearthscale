/**
 * The temp folder of the build-time render bundle, one for each checkout,
 * so two checkouts that build at the same time never render each other's
 * site. `vite.config.ts` writes the bundle there and `prerender.mjs` loads
 * it from there.
 */
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const landing = fileURLToPath(new URL('..', import.meta.url));

export const SSR_DIR = join(
  tmpdir(),
  'hearthscale-landing-ssr',
  createHash('sha256').update(landing).digest('hex').slice(0, 12),
);
