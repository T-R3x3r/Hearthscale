# srt-win — the Windows sandbox helper

The fence of `hearthp` on Windows (`apps/hearthp/src/env/fence-windows.ts`)
runs every fenced command through this helper. Its own Cargo workspace,
derived from srt-win of Anthropic's sandbox-runtime under Apache-2.0
(`LICENSE`); every source file keeps its derived-from header.

```
srt-win install      the one elevated step: the group hearthscale-sandbox, its
                     account hs-sandbox and the account's credential in
                     HKLM\SOFTWARE\Hearthscale\Sandbox, the WFP filters and
                     the write-denies on the world-writable system folders
srt-win status       one JSON line; hearthp reads provisioned and proxyPortRange
srt-win keep         the folders each holder keeps, as JSON on stdin
srt-win forget       release the holders whose name starts with a prefix
srt-win exec -- …    run one command as the account: the broker (the real
                     user) starts `srt-win runner` through the Secondary
                     Logon service, and the runner starts the command under
                     a restricted token and a job, on a separate desktop
```

The kept grants live in `%LOCALAPPDATA%\hearthscale\sandbox\state.db`, one
database per Windows user.

## Traps

- **Build outside Dropbox.** Set `CARGO_TARGET_DIR` to
  `$LOCALAPPDATA/hearthscale-srtwin-target`: Dropbox's file locks break a build
  in place, and `pnpm --filter hearthp build` copies `release/srt-win.exe` from
  that folder beside the bundle. Build the release helper first.
- **The daemon runs a copy.** The account cannot read the user's profile, so
  `hearthp` copies the helper into `%ProgramData%\hearthscale\srt-win.exe`
  whenever the copy there differs from its own build. `exec` share-locks the
  file it runs, so the copy of another build fails while a fenced command
  runs.
- **`status` cannot read WFP.** It runs without elevation, and the filter
  engine refuses a non-elevated caller: its `wfp` object is always
  `cannot-read`, and `proxyPortRange` is the default range 60280-60299.
