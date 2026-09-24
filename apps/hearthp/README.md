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
hearthscale sandbox status|setup                     the fence's probe; the one elevated step
hearthscale fsck                                     check and repair a data root while no daemon runs it
```

```
src/
  boot/        paths, the format file, the lock, discovery, the log, the
               keychain, the storage floor, and the boot sequence
  authority/   the append-only authority log, attachments and their tokens,
               grants, levels, the principals and scopes a route admits
  session/     the JSONL session store and its index, the prompt, the model
               view of a session, the turn runner with its tool loop, roots,
               the asset store, recovery at boot
  models/      the model registry over hearthd's control and generation routes
  apps/        the app catalogue: the scan of <data>/apps and apps.json
  env/         sandboxed runs and the fence over the sandbox runtime
  tools/       the core tools: read, write, edit, find, grep, bash
  consent/     the ladder, the judge, the reviewer and the durable asks
  surfaces/    the HTTP server and its route files: sessions, models, apps,
               the authority (asks, grants, levels, the sandbox setup), the
               assets, and the files, repositories and terminals a window's
               panel reads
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
- The fence's probe runs two shell tries inside the fence and outside it,
  and reports `enforced` only when both reach their target outside and
  neither inside. Inside Git Bash `cmdkey /list` needs `MSYS_NO_PATHCONV=1`
  or `/list` becomes a path, and a fenced `curl` answers the fence proxy's
  403 with exit code 0, so the port try reads the HTTP status.
- The fence's network allowlist is stamped per run from the calling app's
  approved hosts; the sandbox runtime holds one policy at a time, so two
  apps' consented runs that overlap in time share the stamp of the later.
- `srt-win exec` stamps a deny on a path that does not exist by creating a
  placeholder file there; every folder the fence names must exist before
  the first run, which the boot's `mkdir` of `app-data` guarantees.
- The data root's own entries are deny-read and deny-write at every level,
  except `workspace`, which is where agents work; `protectedDataRootEntries`
  in `boot/paths.ts` is that list.
- Every attachment lives while its event stream is open; a client that
  registers and never opens the stream is ended after the 10 s grace, and
  its token answers `unauthorized` from then. A terminal belongs to the
  attachment that opened it and closes with it; every other attachment
  gets `terminal.bound` on its routes.
- Assets are content-addressed under `assets/<xx>/<sha256>` with their rows
  and references in `assets.db`; a session's delete releases every
  reference it holds, and the bytes go with the last reference. The bytes
  are written before the row, so a crash between the two leaves a file
  with no row, which `fsck` reports and the boot's sweep removes.
- `fsck` refuses to run while a daemon holds the root's lock; it rebuilds
  `index.db` from the session folders, so references, which live in
  `assets.db`, survive the rebuild.
