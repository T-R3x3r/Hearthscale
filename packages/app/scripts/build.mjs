/**
 * Builds what the package publishes: `dist/index.d.ts`, the types of
 * `src/index.ts`, and `dist/view.d.ts`, those of `src/call.ts`, with every
 * type the platform's contract gives them written in, so the package
 * needs nothing at install but the MCP Apps SDK a view brings; and
 * `dist/view.js`, the view's runtime part, `src/call.ts` without its
 * types.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rollup } from 'rollup';
import { dts } from 'rollup-plugin-dts';
import ts from 'typescript';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIST = join(ROOT, 'dist');

rmSync(DIST, { recursive: true, force: true });
const plugins = [dts({ respectExternal: true, tsconfig: join(ROOT, 'tsconfig.json') })];
const types = await rollup({ input: join(ROOT, 'src/index.ts'), plugins });
await types.write({ file: join(DIST, 'index.d.ts'), format: 'es' });
await types.close();

// The view's types name the package's own from its index.
const INDEX = join(ROOT, 'src/index.ts');
const view = await rollup({
  input: join(ROOT, 'src/call.ts'),
  external: (id, from) =>
    id === '@modelcontextprotocol/ext-apps' ||
    (from !== undefined && join(from, '..', id) === INDEX),
  plugins,
});
await view.write({
  file: join(DIST, 'view.d.ts'),
  format: 'es',
  paths: (id) => (id === '@modelcontextprotocol/ext-apps' ? id : './index.js'),
});
await view.close();

mkdirSync(DIST, { recursive: true });
const { outputText } = ts.transpileModule(readFileSync(join(ROOT, 'src/call.ts'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
});
writeFileSync(join(DIST, 'view.js'), outputText);
