/**
 * Builds what the package publishes: `dist/index.d.ts`, the types of
 * `src/index.ts` in one file, with every type the platform's contract
 * gives them written in, so the package needs nothing at install.
 */
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rollup } from 'rollup';
import { dts } from 'rollup-plugin-dts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIST = join(ROOT, 'dist');

rmSync(DIST, { recursive: true, force: true });
const types = await rollup({
  input: join(ROOT, 'src/index.ts'),
  plugins: [dts({ respectExternal: true, tsconfig: join(ROOT, 'tsconfig.json') })],
});
await types.write({ file: join(DIST, 'index.d.ts'), format: 'es' });
await types.close();
