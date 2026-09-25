// The two self-contained pages of the package, beside the library build:
// the chat a realm mounts, served by the daemon as `/ui/realm/chat.js`
// with the chunks its lazy pieces split into, and the view host the
// desktop lays over a realm, served on an origin of its own with the
// sandbox proxy beside it.
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const src = fileURLToPath(new URL('../src/', import.meta.url));
const dist = fileURLToPath(new URL('../dist/', import.meta.url));

const shared = {
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
  legalComments: 'none',
  logLevel: 'warning',
};

rmSync(`${dist}realm`, { recursive: true, force: true });
await build({
  ...shared,
  entryPoints: [`${src}realm/chat.tsx`],
  outdir: `${dist}realm`,
  splitting: true,
  entryNames: 'chat',
  chunkNames: 'chunk-[hash]',
});

mkdirSync(`${dist}view-host`, { recursive: true });
await build({
  ...shared,
  entryPoints: [`${src}view/host.tsx`],
  outfile: `${dist}view-host/host.js`,
});
cpSync(`${src}view/host.html`, `${dist}view-host/host.html`);
cpSync(`${src}view/sandbox.html`, `${dist}view-host/sandbox.html`);
