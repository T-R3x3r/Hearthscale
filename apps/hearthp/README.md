# hearthp — the platform daemon and the `hearthscale` CLI

One bundle with one entry. `hearthscale serve` runs the daemon in the
foreground; the commands that run alone read files or build packages; every
other command is a client of the running daemon, found through the
discovery file `<data>/hearthp.json`.

```
hearthscale serve [--data-root <dir>] [--port <n>]   run the daemon
hearthscale logs [app]                               follow the daemon's local log
hearthscale pack [dir]                               the release zips, the tag and the consent facts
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
