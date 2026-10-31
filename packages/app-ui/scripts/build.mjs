/**
 * Builds what the package publishes, into `dist/`:
 * - `index.js`: the parts of the design system's `kit` entry and `Icon`;
 *   `markdown.js`, its Markdown view; `editor.js`, its rich text editor:
 *   ES modules that share the code they have in common through chunks,
 *   with React and every library the parts use left to the app's bundler;
 * - `index.d.ts`, `markdown.d.ts` and `editor.d.ts`: their types;
 * - `ui.css`, `fonts/` and `brand/`: the design system's stylesheet, with
 *   its tokens and `hs-*` classes, and the faces and brand marks it names;
 * - `remixicon/`: the Remix Icon font and its `ri-*` classes from the
 *   `remixicon` package, with the font's licence;
 * - `TOKENS.md` and `CLASSES.md`: the references of the tokens and the
 *   classes, as the design system writes them;
 * - `host/mcp-apps.js`, which the package does not publish: the MCP Apps
 *   SDK's browser build without its `console.debug` of every message, as
 *   the platform serves it for a view's import of the SDK. The console
 *   keeps every value it is given while the view lives, and the messages
 *   carry whole views.
 * The platform serves the sheets, fonts and marks of this folder to every view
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
/** What the app's bundler brings, from the package's dependencies and
 *  peers, so two parts never carry two copies. */
const MANIFEST = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const EXTERNAL = [
  ...Object.keys(MANIFEST.peerDependencies),
  ...Object.keys(MANIFEST.dependencies),
].flatMap((name) => [name, `${name}/*`]);
const ENTRIES = {
  index: join(ROOT, 'src/index.ts'),
  markdown: join(ROOT, 'src/markdown.ts'),
  editor: join(ROOT, 'src/editor.ts'),
};

rmSync(DIST, { recursive: true, force: true });
mkdirSync(join(DIST, 'remixicon'), { recursive: true });

await build({
  entryPoints: ENTRIES,
  outdir: DIST,
  chunkNames: 'chunks/[name]-[hash]',
  splitting: true,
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
  input: ENTRIES,
  external: (id) => EXTERNAL.some((name) => id === name || id.startsWith(`${name}/`)),
  plugins: [dts({ respectExternal: true, tsconfig: join(ROOT, 'tsconfig.json') })],
});
await types.write({
  dir: DIST,
  format: 'es',
  chunkFileNames: 'chunks/[name]-[hash].d.ts',
  // The Markdown extension declares the editor's `getMarkdown()` on
  // Tiptap's `Editor`, which only an import of its types brings in.
  banner: (chunk) => (chunk.name === 'editor' ? "import type {} from '@tiptap/markdown';" : ''),
});
await types.close();

cpSync(join(DESIGN, 'ui.css'), join(DIST, 'ui.css'));
cpSync(join(DESIGN, 'fonts'), join(DIST, 'fonts'), { recursive: true });
cpSync(join(DESIGN, 'brand'), join(DIST, 'brand'), { recursive: true });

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
