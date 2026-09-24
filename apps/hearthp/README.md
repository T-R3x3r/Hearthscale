# hearthp — the platform daemon and the `hearthscale` CLI

One bundle with one entry. `hearthscale serve` runs the daemon in the
foreground; the commands that run alone read files or build packages; every
other command is a client of the running daemon, found through the
discovery file `<data>/hearthp.json`.

```
hearthscale serve [--data-root <dir>] [--port <n>]   run the daemon
hearthscale stop                                     ask the daemon to drain and close
hearthscale doctor                                   the daemon, its attachments, the apps, the models, the engine
hearthscale authority                                follow the authority log
hearthscale model role <kind> [card]                 the cards of a kind; set the role
hearthscale chat <text>                              one turn on a fresh session, streamed
hearthscale logs [app]                               follow the daemon's local log
hearthscale pack [dir]                               the release zips, the tag and the consent facts
```

```
src/
  boot/        paths, the format file, the lock, discovery, the log, the
               keychain, the storage floor, and the boot sequence
  authority/   the append-only authority log, attachments and their tokens,
               the principals and scopes a route admits
  session/     the JSONL session store and its index, the prompt, the model
               view of a session, the turn runner, recovery at boot
  models/      the model registry over hearthd's control and generation routes
  apps/        the app catalogue: the scan of <data>/apps and apps.json
  surfaces/    the HTTP server and its route files
  commands/    the CLI commands
```

In the workspace: `pnpm --filter hearthp cli <command>`, or
`node apps/hearthp/bin/hearthscale.mjs <command>` from any directory; both run
the TypeScript source through tsx.

## Traps

- The data root is per OS (`%LOCALAPPDATA%\Hearthscale\platform` on
  Windows); `HEARTHSCALE_DATA_ROOT` or `--data-root` points a scratch daemon
  elsewhere. A folder with files and no `format.json` of this api is refused:
  nothing is migrated.
- The lock is an exclusive SQLite handle, so a second `serve` on the same
  root is refused with the holder's pid and port, and a dead holder leaves
  no stale lock.
- `pack` builds under the OS temp path, keyed by the project path, never
  inside the project folder.
- An attachment token lives in memory for one boot, so every surface
  registers again after a restart; a client that carries an old token gets
  `unauthorized`, logged once per token.
- `serve` in the workspace runs the source through tsx; the desktop spawns
  the esbuild bundle `dist/hearthp.mjs`, so a daemon change reaches the dev
  desktop only through `pnpm --filter hearthp build` (the desktop's `dev`
  script runs it).
