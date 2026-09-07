// The `hearthscale` CLI as one file, staged into the client's resources
// tree. `hearthscale.cmd` at the install root is what a shell on the user
// PATH finds, and it runs this bundle through the Electron binary's Node.
//
// The three externals carry binaries a bundle cannot hold, and each is
// resolved at run time: the keychain and the sandbox helper from the
// directories above the bundle, `esbuild` only by `dev` and `pack`, which
// build an app's own sources from a checkout. The banner gives the bundled
// CommonJS dependencies a real `require`, which esbuild's ESM output
// otherwise leaves throwing.
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

await build({
  entryPoints: [fileURLToPath(new URL('src/cli.ts', import.meta.url))],
  outfile: fileURLToPath(new URL('../desktop/resources/hearthp/cli.mjs', import.meta.url)),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  external: ['esbuild', '@napi-rs/keyring', '@anthropic-ai/sandbox-runtime'],
  banner: {
    js: "import { createRequire } from 'node:module';\nconst require = createRequire(import.meta.url);",
  },
});
