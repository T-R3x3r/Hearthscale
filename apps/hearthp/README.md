# hearthp — the `hearthscale` CLI

The developer loop and the person-run checks. It
finds the running daemon through the discovery file and the keychain token;
`dev` starts a scratch daemon under the OS temp path when none runs.

```
hearthscale dev [dir]     dev-link an app folder; rebuild and re-link on change
hearthscale pack [dir]    the distributable zip and the import list
hearthscale publish       release the packed app on GitHub for the Marketplace's watch
hearthscale doctor        the catalog: states, majors, capabilities, budgets
hearthscale logs [app]    tail the daemon's local log, optionally one app's lines
hearthscale account       link, list and unlink this computer's account
hearthscale pair|unpair   pair a remote surface
hearthscale connector login <id>   host the OAuth loopback listener on this machine
hearthscale sandbox status|setup   the provider's capabilities; the one elevated Windows step
hearthscale fsck          check every session log and the index; repairs nothing
```

In the workspace: `pnpm --filter hearthp cli <command>`, or
`node apps/hearthp/bin/hearthscale.mjs <command>` from any directory — both run
the TypeScript source through tsx.

`pnpm --filter hearthp build` writes the shipped form: one ES module, through
esbuild, into the client's resources tree
(`apps/desktop/resources/hearthp/cli.mjs`). The installed client carries it at
`resources\app.asar.unpacked\hearthp\cli.mjs`, beside the modules the archive
leaves unpacked, and `bin\hearthscale.cmd` — the file the user PATH names —
runs it through the client's Electron binary.

## Traps

- `hearthscale dev` raises the daemon's dev-link card and answers it from the
  terminal; the daemon must run with `--dev` (the dev runner and the scratch
  daemon do).
- Builds land under the OS temp path, keyed by the project path — never
  inside the project folder.
- `esbuild` is external to the shipped bundle, so `dev` and `pack` — the two
  commands that build an app's sources — need the workspace. `doctor`, `logs`
  and `fsck` run from an installed tree.
