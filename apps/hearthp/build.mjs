// The `hearthscale` CLI as one file, staged into the client's resources
// tree. `hearthscale.cmd` at the install root is what a shell on the user
// PATH finds, and it runs this bundle through the Electron binary's Node.
//
// The four externals carry binaries a bundle cannot hold, and each is
// resolved at run time: the keychain, the sandbox helper and the pty from
// the directories above the bundle, `esbuild` only by `dev` and `pack`,
// which build an app's own sources from a checkout.
//
// The banner gives the bundled CommonJS dependencies a real `require`,
// which esbuild's ESM output otherwise leaves throwing. It binds
// `createRequire` under a name of its own: esbuild does not parse the
// banner, so a bundled module importing that same name declares it twice
// and the file no longer parses.
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

await build({
  entryPoints: [fileURLToPath(new URL('src/cli.ts', import.meta.url))],
  outfile: fileURLToPath(new URL('../desktop/resources/hearthp/cli.mjs', import.meta.url)),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  external: ['esbuild', '@napi-rs/keyring', '@anthropic-ai/sandbox-runtime', 'node-pty'],
  banner: {
    js: "import { createRequire as nodeCreateRequire } from 'node:module';\nconst require = nodeCreateRequire(import.meta.url);",
  },
});
