// The daemon and the CLI as one file, `dist/hearthp.mjs`, which the
// desktop's resources tree links and the packaged client ships. The
// externals carry binaries or wasm a bundle cannot hold and are resolved
// at run time from the directories above the bundle: the keychain, the
// sandbox runtime with its vendored helpers, the bash grammar and its
// parser, the pty, the iroh binding the dialer's worker loads, and
// `esbuild`, which only `pack` and `dev` use to build an app's own sources.
//
// The banner gives the bundled CommonJS dependencies a real `require`,
// which esbuild's ESM output otherwise leaves throwing. It binds
// `createRequire` under a name of its own: esbuild does not parse the
// banner, so a bundled module importing that same name would declare it
// twice and the file would no longer parse.
import { cpSync, mkdirSync } from 'node:fs';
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

// The app host and the iroh worker run outside the bundle, from `host/`
// beside it, and the design system's build is served to realms from
// `ui/` beside it.
const dist = fileURLToPath(new URL('dist/', import.meta.url));
mkdirSync(`${dist}host`, { recursive: true });
mkdirSync(`${dist}data`, { recursive: true });
cpSync(fileURLToPath(new URL('data/registry.json', import.meta.url)), `${dist}data/registry.json`);
for (const name of ['app-host.cjs', 'connector-host.cjs', 'iroh-endpoint.cjs']) {
  cpSync(fileURLToPath(new URL(`host/${name}`, import.meta.url)), `${dist}host/${name}`);
}
cpSync(fileURLToPath(new URL('../../packages/ui/dist/', import.meta.url)), `${dist}ui`, {
  recursive: true,
});
cpSync(
  createRequire(import.meta.url).resolve('@modelcontextprotocol/ext-apps/app-with-deps'),
  `${dist}ui/mcp-apps.js`,
);
