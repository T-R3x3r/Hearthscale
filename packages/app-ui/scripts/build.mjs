/**
 * Builds what the package publishes, into `dist/`:
 * - `index.js`: the parts of the design system's `kit` entry and `Icon`,
 *   as one ES module, with React and Floating UI left to the app;
 * - `index.d.ts`: their types, in one file;
 * - `ui.css` and `fonts/`: the design system's stylesheet, with its
 *   tokens and `hs-*` classes, and the faces it names;
 * - `remixicon/`: the Remix Icon font and its `ri-*` classes from the
 *   `remixicon` package, with the font's licence;
 * - `TOKENS.md` and `CLASSES.md`: the references of the tokens and the
 *   classes, as the design system writes them;
 * - `host/mcp-apps.js`, which the package does not publish: the MCP Apps
 *   SDK's browser build without its `console.debug` of every message, as
 *   the platform serves it for a view's import of the SDK. The console
 *   keeps every value it is given while the view lives, and the messages
 *   carry whole views.
 * The platform serves the sheets and fonts of this folder to every view
 * as `/ui/*`, so a view and a preview draw from the same files.
 */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { rollup } from 'rollup';
import { dts } from 'rollup-plugin-dts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIST = join(ROOT, 'dist');
const DESIGN = dirname(fileURLToPath(import.meta.resolve('@hearthscale/ui/ui.css')));
const REMIX = dirname(fileURLToPath(import.meta.resolve('remixicon/fonts/remixicon.css')));
/** What the app brings itself, so two parts never carry two copies. */
const EXTERNAL = ['react', 'react-dom', 'react/jsx-runtime', '@floating-ui/dom'];

rmSync(DIST, { recursive: true, force: true });
mkdirSync(join(DIST, 'remixicon'), { recursive: true });

await build({
  entryPoints: [join(ROOT, 'src/index.ts')],
  outfile: join(DIST, 'index.js'),
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  jsx: 'automatic',
  external: EXTERNAL,
  logLevel: 'warning',
});

await build({
  entryPoints: [fileURLToPath(import.meta.resolve('@modelcontextprotocol/ext-apps/app-with-deps'))],
  outfile: join(DIST, 'host', 'mcp-apps.js'),
  format: 'esm',
  platform: 'browser',
  pure: ['console.debug'],
  minify: true,
  logLevel: 'warning',
});

const types = await rollup({
  input: join(ROOT, 'src/index.ts'),
  external: EXTERNAL,
  plugins: [dts({ respectExternal: true, tsconfig: join(ROOT, 'tsconfig.json') })],
});
await types.write({ file: join(DIST, 'index.d.ts'), format: 'es' });
await types.close();

cpSync(join(DESIGN, 'ui.css'), join(DIST, 'ui.css'));
cpSync(join(DESIGN, 'fonts'), join(DIST, 'fonts'), { recursive: true });

// The package's sheet lists the font in six formats. Every browser a view
// runs in reads the WOFF2 file, the one format carried here, so the sheet
// names that one alone and a bundler finds every file it names.
const sheet = readFileSync(join(REMIX, 'remixicon.css'), 'utf8');
const faces = sheet.match(/@font-face\s*\{[^}]*\}/g) ?? [];
if (faces.length !== 1 || !faces[0].includes('remixicon.woff2')) {
  throw new Error('remixicon.css holds no single @font-face that names remixicon.woff2');
}
const face = `@font-face {
  font-family: "remixicon";
  src: url("remixicon.woff2") format("woff2");
  font-display: swap;
}`;
writeFileSync(join(DIST, 'remixicon', 'remixicon.css'), sheet.replace(faces[0], face));
cpSync(join(REMIX, 'remixicon.woff2'), join(DIST, 'remixicon', 'remixicon.woff2'));
cpSync(join(REMIX, '..', 'License'), join(DIST, 'remixicon', 'License'));

for (const name of ['TOKENS.md', 'CLASSES.md']) {
  cpSync(join(DESIGN, '..', name), join(DIST, name));
}
