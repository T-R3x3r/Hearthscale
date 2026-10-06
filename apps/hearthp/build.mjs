// The daemon and the CLI as one file, `dist/hearthp.mjs`, which the
// desktop's resources tree links and the packaged client ships. The
// externals are resolved at run time from the directories above the
// bundle. Most carry binaries or wasm a bundle cannot hold: the keychain,
// the sandbox runtime with its vendored helpers, the bash grammar and its
// parser, the pty, the iroh binding the dialer's worker loads, and
// `esbuild`, which only `pack` and `dev` use to build an app's own sources.
// `@modelcontextprotocol/sdk` stays a package folder because the
// connectors copy it, with its dependencies, into the tree their entries
// import from.
//
// `keepNames` keeps each function and class its own `name`, which a
// bundled dependency may tell an error by: the fence proxy's refusals
// keep their 403 only so.
//
// The banner gives the bundled CommonJS dependencies a real `require`,
// which esbuild's ESM output otherwise leaves throwing. It binds
// `createRequire` under a name of its own: esbuild does not parse the
// banner, so a bundled module importing that same name would declare it
// twice and the file would no longer parse.
import { cpSync, existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

await build({
  entryPoints: [fileURLToPath(new URL('src/main.ts', import.meta.url))],
  outfile: fileURLToPath(new URL('dist/hearthp.mjs', import.meta.url)),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  keepNames: true,
  external: [
    '@modelcontextprotocol/sdk',
    'esbuild',
    '@napi-rs/keyring',
    '@anthropic-ai/sandbox-runtime',
    'web-tree-sitter',
    'tree-sitter-bash',
    'node-pty',
    '@number0/iroh',
  ],
  banner: {
    js: "import { createRequire as nodeCreateRequire } from 'node:module';\nconst require = nodeCreateRequire(import.meta.url);",
  },
});

// The app and connector hosts with the channel they share, the iroh
// worker and the program worker run outside the bundle, from `host/`
// beside it, and the design system's build is served to views from `ui/`
// beside it.
const dist = fileURLToPath(new URL('dist/', import.meta.url));
mkdirSync(`${dist}host`, { recursive: true });
for (const name of [
  'app-host.cjs',
  'channel.cjs',
  'connector-host.cjs',
  'iroh-endpoint.cjs',
  'program-worker.mjs',
]) {
  cpSync(fileURLToPath(new URL(`host/${name}`, import.meta.url)), `${dist}host/${name}`);
}
// Hearthscale's Windows sandbox helper, built from `apps/srt-win` into
// its Cargo target folder, travels beside the bundle; a build without it
// has a fence that reports the helper missing.
if (process.platform === 'win32') {
  const target =
    process.env.CARGO_TARGET_DIR ?? fileURLToPath(new URL('../srt-win/target/', import.meta.url));
  const helper = join(target, 'release', 'srt-win.exe');
  if (existsSync(helper)) {
    mkdirSync(`${dist}sandbox`, { recursive: true });
    cpSync(helper, `${dist}sandbox/srt-win.exe`);
  }
}
// The kit every view loads: the sheets and fonts of `@hearthscale/app-ui`'s
// build, the same files the package publishes. Beside them, the sandbox
// proxy page the desktop serves every view in.
rmSync(`${dist}ui`, { recursive: true, force: true });
cpSync(dirname(fileURLToPath(import.meta.resolve('@hearthscale/app-ui/ui.css'))), `${dist}ui`, {
  recursive: true,
  filter: (path) => statSync(path).isDirectory() || /\.(css|woff2)$/.test(path),
});
cpSync(
  fileURLToPath(new URL('../../packages/ui/dist/view-host/', import.meta.url)),
  `${dist}ui/view-host`,
  { recursive: true },
);
cpSync(
  createRequire(import.meta.url).resolve('@modelcontextprotocol/ext-apps/app-with-deps'),
  `${dist}ui/mcp-apps.js`,
);
