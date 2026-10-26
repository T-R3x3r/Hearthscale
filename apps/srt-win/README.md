# srt-win — the Windows sandbox helper

The fence of `hearthp` on Windows (`apps/platform/fence`) links the crate
as a library: `status`, `keep`, `forget` and `holders` run in its own
process, and every fenced command starts through `exec` of the helper,
which the platform's build places beside `hearthp` from the same library.
Its own Cargo workspace, derived from srt-win of Anthropic's sandbox-runtime
under Apache-2.0 (`LICENSE`); every source file keeps its derived-from
header.

```
srt-win install      the one elevated step: the group hearthscale-sandbox, its
                     account hs-sandbox and the account's credential in
                     HKLM\SOFTWARE\Hearthscale\Sandbox, the WFP filters and
                     the write-denies on the world-writable system folders
srt-win uninstall    release every kept grant, then remove the WFP filters,
                     the write-denies, the account and its profile, the
                     group, the registry key and the helper folder in
                     ProgramData
srt-win status       one JSON line: provisioned, wfp, ambient, proxyPortRange
srt-win forget       release the holders whose name starts with a prefix
                     (--prefix, repeatable)
srt-win exec -- …    run one command as the account: the broker (the real
                     user) starts `srt-win runner` through the Secondary
                     Logon service, and the runner starts the command under
                     a restricted token and a job, on a separate desktop;
                     it prints only errors
```

The platform runs the program for `exec`, and for `install` behind the
system's elevation prompt (`POST /sandbox/setup`). The client's Windows
uninstaller runs `uninstall` when the person agrees, and reads its exit
code: 10 is a dismissed elevation prompt. A person runs `status` to see the
install and `forget` to release holders by hand.

The kept grants live in `hearthscale\sandbox\state.db` in the user's Local
AppData folder as the shell names it, one database per Windows user; a
database at another schema version is refused. The `LOCALAPPDATA` variable
does not move it, so a client or a test on a temporary `LOCALAPPDATA` keeps
its grants in the same database. The Rust platform names each holder
`<data root>|<owner> <label>`, so daemons of one user with other data roots
never converge or forget each other's holders; at its start a daemon forgets
its holders of apps and conversations that are gone, and every holder of a
data root that no longer exists. Holders named without a data root are left
as they are: `srt-win forget --prefix` releases them.

## Traps

- **A row on disk is not trusted alone.** Another program that rewrites a
  DACL takes the account's entries off with it, and seclogon then answers
  `ERROR_DIRECTORY` for a working folder the account cannot open, which
  reads like a mapped drive. Each acquire reads the DACL of every path its
  holder holds and writes a missing entry again from the record; `exec`
  names a mapped drive only when the drive check found one.
- **A new state database is set up under the lock.** The switch into WAL
  reads the header and then upgrades to a write, and SQLite answers a busy
  upgrade with "database is locked" at once, whatever the busy timeout. The
  fence's probe keeps three holders at once, so the first start on a new
  machine always has openers that meet. An open of a database already at
  the schema version takes no lock and writes nothing.
- **The daemon runs a copy.** The account cannot read the user's profile, so
  each daemon places the helper in `%ProgramData%\hearthscale` under a name
  that carries its digest, `srt-win-<16 hex>.exe`, and holds it open while
  it runs. `exec` share-locks the file it runs, so one copy is never
  written over: each build has its own, and a daemon removes the copies of
  other builds that nothing holds.
- **`status` cannot read WFP.** It runs without elevation, and the filter
  engine refuses a non-elevated caller: its `wfp` object is always
  `cannot-read`, and `proxyPortRange` is the default range 60280-60299.
