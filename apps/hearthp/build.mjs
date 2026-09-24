// The daemon and the CLI as one file, `dist/hearthp.mjs`, which the
// desktop's resources tree links and the packaged client ships. The
// externals carry binaries or wasm a bundle cannot hold and are resolved
// at run time from the directories above the bundle: the keychain, the
// sandbox runtime with its vendored helpers, the bash grammar and its
// parser, the pty, and `esbuild`, which only `pack` and `dev` use to build
// an app's own sources.
//
// The banner gives the bundled CommonJS dependencies a real `require`,
// which esbuild's ESM output otherwise leaves throwing. It binds
// `createRequire` under a name of its own: esbuild does not parse the
// banner, so a bundled module importing that same name would declare it
// twice and the file would no longer parse.
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

await build({
  entryPoints: [fileURLToPath(new URL('src/main.ts', import.meta.url))],
  outfile: fileURLToPath(new URL('dist/hearthp.mjs', import.meta.url)),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  external: [
    'esbuild',
    '@napi-rs/keyring',
    '@anthropic-ai/sandbox-runtime',
    'web-tree-sitter',
    'tree-sitter-bash',
    'node-pty',
  ],
  banner: {
    js: "import { createRequire as nodeCreateRequire } from 'node:module';\nconst require = nodeCreateRequire(import.meta.url);",
  },
});
