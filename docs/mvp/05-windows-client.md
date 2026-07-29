# Plan: Windows Client (`client/core` + `client/app`)

Status: **built 2026-07-29**, on the branch that also renamed `client/macos`
to `client/app`. This documents what was decided and why; the macOS decisions
it builds on are in [`04-macos-client.md`](04-macos-client.md), which remains
canon for everything platform-independent (daemon/shell split, catalog served
by the API, the fixture-corpus contract, terminal 4401).

The port validated 04's central bet: the protocol, pairing, download, link
and daemon layers moved with **zero changes**, and `Platform::Windows` already
existed on the wire. What 04's "only two traits are Apple-specific" claim
missed — the singleton lock, process control, signals and paths were bare
POSIX — is fixed rather than papered over: those now carry `cfg` splits with
Windows implementations, and `client.yml` compiles `cfg(windows)` code on a
`windows-latest` matrix leg so it can never rot unseen (the §8.11 failure
mode, guarded from both directions).

## Decisions

### 1. Three bundled engine backends, selected at runtime

macOS ships one Metal build. Windows has no equivalent single build, so the
installer bundles three llama.cpp builds under `sidecar-bin\`:

| Dir          | Covers                                   | Compressed  |
| ------------ | ---------------------------------------- | ----------- |
| `win-cuda`   | NVIDIA (CUDA 12.4 + its cudart runtime)  | ~610 MB     |
| `win-vulkan` | NVIDIA / AMD / Intel via the Vulkan ICD  | ~32 MB      |
| `win-cpu`    | every x64 PC, fallback of last resort    | ~17 MB      |

`hearth_core::engine::backend` probes once per engine start and produces an
**ordered candidate list**: CUDA if an NVIDIA adapter exists (DXGI) *and*
`nvcuda.dll` loads (the driver is real, not just the card); then Vulkan if
`vulkan-1.dll` loads and a hardware adapter exists; then CPU. A candidate
that dies before its first health check is demoted immediately — a broken
driver costs a slow start, never a dead app — while a crash *after* first
health restarts the same backend through the §8.1 supervisor, because a
mid-flight crash is not evidence the backend is wrong. `hearthd` and the
Tauri shell share all of it.

**CUDA 12.4, not 13.x** (~100 MB dearer): CUDA 13 drops Maxwell → Volta —
the entire GTX 10-series, exactly the installed base bundling CUDA is for.
Flipping later is one version string and four hashes in
`fetch-llama-server.ps1`.

Escape hatches: `HEARTH_ENGINE_BACKEND=cuda|vulkan|cpu` (probes ignored — the
override must work precisely when the probes are wrong), `HEARTH_GPU_LAYERS`,
and `HEARTH_ENGINE_BINARY`, which still short-circuits selection entirely.

### 2. GPU offload is all-or-nothing

`--n-gpu-layers` is 999 (everything) when `weights × 1.2 + 1.5 GiB` fits in
the adapter's dedicated VRAM, else **0**. llama.cpp treats VRAM exhaustion as
a crash, not a fallback, and a *partial* layer count needs the model's layer
count — GGUF header parsing, a recorded follow-up, not MVP. Zero still runs
the GPU build: prompt processing benefits with the weights in system RAM.
Verified on the dev box (RTX 3080, 10 GB): the 14B model correctly stays off
the card while CUDA still accelerates prompts.

Consequence accepted with eyes open: the catalog's `minMemoryBytes` stays
**unchanged** (unified-memory semantics; Windows reports total system RAM),
so a big-RAM/small-VRAM PC is recommended a model it will run at CPU speed
rather than GPU speed. No protocol/fixture churn; catalogued in SHORTCUTS §9.

### 3. Singleton via `LockFileEx`, orphans via a Job Object

- **Single instance** (`singleton.rs`): same lock file, same kernel-releases-
  on-death guarantee as `flock`. Windows range locks are *mandatory* — a
  locked range blocks the loser's pid read — so the lock covers one byte at
  offset `0xFFFF_FFFF_0000_0000`, far past any data, and the pid at offset 0
  stays readable for the error message. Handles are non-inheritable by
  default (the `FD_CLOEXEC` analogue), pinned by a `GetHandleInformation`
  test rather than trusted.
- **Orphan reaping** (`engine.rs`): the spawned engine sits in a job object
  with `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`, whose only handle the daemon
  holds. `taskkill /F` — the `SIGKILL` no handler sees — closes the handle
  and the kernel kills the engine: §8.19 made structural. The pid-file sweep
  is kept as the second layer (it also covers engines started by builds
  without the job object), with `TerminateProcess` for the kill and
  `QueryFullProcessImageNameW` for the recycled-pid identity check —
  stronger than the mac side's `ps` args grep.

### 4. Device token in the Windows Credential Manager

`CredentialManagerStore` keeps the same JSON under target
`com.hearthscale.hearth/device-credentials`, `CRED_PERSIST_LOCAL_MACHINE`
(per-user despite the name; survives reboot). `ERROR_NOT_FOUND` maps to
"unpaired", the `errSecItemNotFound` analogue. **§8.12 has no Windows twin**:
generic credentials carry a per-user ACL, not a code-identity one, so a
rebuilt or re-signed binary reads its own token without any prompt. The
entry is inspectable with `cmdkey /list`. `system_store()` /
`system_probe()` in `hearth-core` are now the one place each platform's
implementations are chosen; `hearthd` and the shell both use them.

### 5. Unsigned NSIS installer, per-user, signing hook pre-wired

- **NSIS, `installMode: currentUser`**: installs under `%LOCALAPPDATA%`,
  no UAC prompt, no admin — the "anyone can install" requirement. WebView2
  ships with Windows 10/11; the bootstrapper is a silent no-op there.
- **Unsigned for now** (decided 2026-07-29): SmartScreen shows "Windows
  protected your PC" → More info → Run anyway. Accepted to avoid blocking on
  a certificate decision; catalogued as the top Windows SHORTCUT. The
  `bundle.windows.signCommand` hook (`scripts/sign-windows.ps1`) already runs
  on every binary *and* the installer and no-ops unless `WINDOWS_SIGNING=1`,
  so enabling Authenticode or Azure Trusted Signing later is secrets + one
  env var, no restructuring.
- Installer name: `Hearth-<version>-setup.exe`, matching the DMG convention
  and giving deploy a glob that cannot collide with it.

### 6. One tag, one release, two artifacts

`release.yml` is three jobs: `version` (tag → semver once, cheap runner) →
`dmg` and `windows` in parallel → `publish`, which **needs both** and names
both files explicitly. Either build failing publishes nothing, so
`deploy.yml`'s exactly-one invariants can never meet a half-release.
`deploy.yml` stages both artifacts with the same digest discipline; a release
predating the Windows client deploys macOS-only with a loud warning (flip to
error after the first dual release — REMAINING.md). The app serves the
installer from authenticated `GET /api/downloads/windows` as
`Hearth-setup.exe`; the web UI picks the visitor's platform for the primary
download link and offers the other OS as a secondary.

## Known compromises (see SHORTCUTS §9)

- Unsigned installer → SmartScreen friction on every fresh download.
- Vulkan-on-NVIDIA stack overflow: llama.cpp's Vulkan backend (b10107 *and*
  newest, driver 591.86, RTX 3080) dies with `0xC00000FD` at backend init —
  any model, even `-ngl 0`. Selection order makes this near-invisible
  (NVIDIA boxes take CUDA; demotion catches the rest), and AMD/Intel use
  different ICDs entirely, but Vulkan could not be live-verified on the one
  dev machine. First AMD/Intel hardware to touch this should run
  `HEARTH_ENGINE_BACKEND=vulkan hearthd run`.
- VRAM-blind recommendation (decision 2 above).
- Graceful `taskkill` (no `/F`) sends `WM_CLOSE`, which close-to-hide eats:
  the app hides instead of quitting. The engine is never orphaned either
  way; quit from the tray.
- Launch-at-login: not built, matching macOS, where it is also still a
  follow-up.

## Verification

| Check                                                        | Result |
| ------------------------------------------------------------ | ------ |
| `cargo test -p hearth-core` on Windows                        | ✅ 101 tests (fmt + clippy `-D warnings` clean) |
| Credential Manager round-trip against the real store          | ✅ test-only target name |
| Real hardware probe (chip/RAM/hostname)                       | ✅ this dev box |
| Backend selection on real hardware                            | ✅ RTX 3080 → cuda, vulkan, cpu; 14B correctly not offloaded |
| Real engine start/stream/cancel/supervise (CUDA + CPU builds) | ✅ llama_server + supervision suites vs a real model |
| Vulkan build on this NVIDIA box                               | ❌ upstream crash, see compromises |
| `hearthd status` against production API                       | ✅ catalog fetched, Windows paths |
| Full pair → online → chat-from-browser loop                   | see the live-verification table appended on completion |

Everything below the fold — installer on a clean PC, the dual-release CI
run, the deploy that bakes both artifacts — is listed in REMAINING.md until
each is done and dated.
