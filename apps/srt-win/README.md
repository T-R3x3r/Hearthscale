# srt-win — the Windows sandbox helper

The fence of `hearthp` on Windows (`apps/hearthp/src/env/fence-windows.ts`)
runs every fenced command through this helper. The Rust platform's fence
(`apps/platform/fence`) links the crate as a library: `status`, `keep` and
`forget` run in its own process, and every command still starts through
`exec` of the helper it builds from the same library. Its own Cargo workspace,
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
database per Windows user. The Rust platform names each holder
`<data root>|<owner> <label>`, so daemons of one user with other data roots
never converge or forget each other's holders; at its start a daemon forgets
its holders of apps and conversations that are gone, and every holder of a
data root that no longer exists. Holders named without a data root, which
the TypeScript daemon and the Rust platform before it keep, are left as they
are: `srt-win forget --prefix` releases them.

## Traps

- **Build the release helper first.** `pnpm --filter hearthp build` copies
  `target/release/srt-win.exe` beside the bundle.
- **The daemon runs a copy.** The account cannot read the user's profile, so
  each daemon, TypeScript and Rust alike, places the helper in
  `%ProgramData%\hearthscale` under a name that carries its digest,
  `srt-win-<16 hex>.exe`, and holds it open while it runs. `exec`
  share-locks the file it runs, so one copy is never written over: each
  build has its own, and a daemon removes the copies of other builds that
  nothing holds. Node opens every file shared for removal, so the
  TypeScript daemon's hold keeps its copy only from that clearing, which
  asks for the file with no other handle open.
- **`status` cannot read WFP.** It runs without elevation, and the filter
  engine refuses a non-elevated caller: its `wfp` object is always
  `cannot-read`, and `proxyPortRange` is the default range 60280-60299.
