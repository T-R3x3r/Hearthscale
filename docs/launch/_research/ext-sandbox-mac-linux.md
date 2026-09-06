# The command sandbox and the installer on macOS and Linux — research digest

Topic: `sandbox-mac-linux`. Prepared 2026-09-05 for the Hearthscale launch plan.

Scope: two halves of one question. First, how Anthropic's open-source sandbox
runtime — the package `PLATFORM.md` §9 already names as the bundled provider —
fences a command on macOS and on Linux, what a user must have installed, and
which of our provider's operations each mechanism can carry. Second, what
`electron-builder` needs to produce a signed, notarised macOS build and a
self-updating Linux build, what a GitHub Actions runner can do without Simon
owning a Mac, and what still needs a real machine in front of a person.

**Verified** = I read the file, the vendor source or the vendor documentation,
on 2026-09-05. **Inferred** = my reasoning on top of it, and a planner must
re-check it before it becomes a build dependency. Every repository reference
below is a line I opened.

---

## 0. Where Hearthscale stands today

**The provider is written and it is one file.**
`packages/platform/src/sandbox.ts` (534 lines) is the whole of §9's host side:
`CoreSandbox` computes the policy, `@anthropic-ai/sandbox-runtime` enforces it.
The package is a real dependency, pinned twice and identically —
`packages/platform/package.json:13` (`^0.0.74`) and
`apps/desktop/package.json:29` (`0.0.74`).

**Only Windows is finished.** `PLATFORM.md:1953` records Slice 5 as *"the
sandbox, **Windows only**. Enforcement is real … the macOS and Linux providers
report `none` and are unbuilt"*. The code is nearer to finished than that
sentence suggests: `sandbox.ts:140-157` already holds the non-Windows branch, it
already prints *"Enforced through macOS sandbox-exec"* and *"Enforced through
bubblewrap and seccomp"*, `deny-read.ts:35` and `:46` already enumerate the
macOS and Linux credential roots, `paths.ts:16` and `:18` already place the data
root at `~/Library/Application Support/Hearthscale/platform` and
`$XDG_DATA_HOME/hearthscale/platform`, and `shell.ts:26-31` already returns
`/bin/bash` off Windows. What is missing is smaller than a rewrite and is
listed in §4 below.

**The launch plan currently says no to both.** `OPEN-QUESTIONS.md:137` (Q07)
recommends *"Windows x64 at launch, macOS arm64 in the first update"*;
`10-distribution-updates-performance.md:1413` puts macOS in Slice 9 *"[blocked:
a Mac to verify on, and the Developer ID identity of §14]"*; its Deferred table
at `:1757-1758` defers macOS packaging on *"a Mac to verify on"* and Linux
packaging on *"a user who asks, and a Linux sandbox provider that is not
`none`"*.

Simon now wants macOS and Linux at launch, with the sandbox working the way
Claude Code's does. This digest is what that costs. The short form: the
sandbox half is cheap and mostly written; the packaging half is where the money,
the identity and the hardware are.

---

## 1. The runtime: licence, shape and API

### 1.1 What it is (verified)

`@anthropic-ai/sandbox-runtime`, repository
`anthropic-experimental/sandbox-runtime`, **Apache-2.0**
(`node_modules/…/sandbox-runtime/package.json`, `"license": "Apache-2.0"`, with a
`LICENSE` file in the published tarball). It describes itself as *"a research
preview developed for Claude Code"* and states plainly: *"As this is an early
research preview, APIs and configuration formats may evolve."*

It is *"a lightweight sandboxing tool for enforcing filesystem and network
restrictions on arbitrary processes at the OS level, without requiring a
container"* — native OS primitives plus a proxy for network filtering. It is
the same mechanism Claude Code's own `/sandbox` Bash tier uses; the standalone
package exists so a host can wrap a whole process rather than one command.

### 1.2 What is inside the tarball (verified, measured on disk)

| Part | Size | Needed on |
| --- | --- | --- |
| `dist/**/*.js` — 36 modules, 13,376 lines | 634 KB | every platform |
| `vendor/seccomp/x64/apply-seccomp` | 756 KB | Linux x64 |
| `vendor/seccomp/arm64/apply-seccomp` | 603 KB | Linux arm64 |
| `vendor/srt-win/x64/srt-win.exe` | 3.0 MB | Windows x64 |
| `vendor/srt-win/arm64/srt-win.exe` | 2.7 MB | Windows arm64 |
| `vendor/java-proxy-agent/srt-proxy-agent.jar` | 12 KB | JVM tools only |
| **Installed total** | **8.5 MB** | |

Runtime dependencies are four and all small: `@pondwader/socks5-server`,
`commander`, `node-forge`, `zod`. Node `>=20.11.0`. **A macOS build needs
neither vendor tree** — `srt-win` is Windows, `apply-seccomp` is Linux — so the
macOS payload is about 640 KB of JavaScript. A Linux x64 build adds 756 KB.

### 1.3 The CLI (verified)

`bin: { srt: "dist/cli.js" }`. Usage is `srt "<command>"`, with `--settings
<path>` to point at a configuration file and `--debug` for logging. The default
settings file is `~/.srt-settings.json`. Claude Code's documentation shows the
wrapping form: `npx @anthropic-ai/sandbox-runtime claude`. Two CLI behaviours
matter as design evidence rather than as something we use: **without** a valid
`~/.srt-settings.json` the runtime *starts anyway*, blocks all network and
confines writes to built-in paths; **with** an explicit `--settings` it refuses
to start if the file fails to load. We use the library, not the CLI, so neither
applies to us — but the second is the shape §9's *"`prepare` throws rather than
degrades"* asks for.

### 1.4 The library API (verified against `dist/index.d.ts`)

The whole surface is one object, `SandboxManager`, plus a violation store and
the config types. The methods we use, as declared in
`dist/sandbox/sandbox-manager.d.ts`:

```ts
initialize(config: SandboxRuntimeConfig,
           sandboxAskCallback?: SandboxAskCallback,
           enableLogMonitor?: boolean): Promise<void>
isSupportedPlatform(): boolean
checkDependenciesAsync(ripgrep?): Promise<SandboxDependencyCheck>   // { errors, warnings }
wrapWithSandboxArgv(command, binShell?, customConfig?, abortSignal?, cwd?,
                    options?): Promise<{ argv: string[]; env: NodeJS.ProcessEnv }>
getSandboxViolationStore(): SandboxViolationStore
updateConfig(newConfig: SandboxRuntimeConfig): void
reset(): Promise<void>
```

Everything else exported is Windows-specific (`installWindowsSandboxAsync`,
`resolveSrtWin`, `stampWindowsAcl`, `VENDORED_SRT_WIN_EXE` and twenty more) or
diagnostic (`getWslVersion`, `generateCa`). **There is no macOS or Linux install
step in the API at all** — the asymmetry is real and it is in our favour.

### 1.5 The configuration shape (verified against `dist/sandbox/sandbox-config.js`)

Two mandatory blocks, `network` and `filesystem`, and the rest optional.

**Filesystem** (`:742-768`) — two different patterns in one object, and getting
them the wrong way round is the classic mistake:

- **Reads are deny-then-allow.** Everything is readable by default. `denyRead`
  blocks a broad region; `allowRead` re-allows inside it and *takes precedence*
  over `denyRead`.
- **Writes are allow-only.** Nothing is writable by default. `allowWrite`
  permits; `denyWrite` carves back out and *takes precedence* over `allowWrite`.
- `disabled: true` turns filesystem policy off entirely, including the built-in
  protections. We never set it.
- `allowGitConfig` (default `false`) is the one built-in write deny with a
  switch.

Mandatory write denies, applied whatever the configuration says: `.git/hooks`,
`.git/config`, `.mcp.json`, `.claude/commands`, `.claude/agents`, shell startup
files, `.vscode/`, `.idea/`. This is a Claude-Code-shaped list and it costs us
nothing, but a planner should know it is there: a Hearthscale user whose agent
tries to write `~/.bashrc` inside the fence gets a denial the host did not ask
for, and no card approval can lift it.

**Network** (`:615-654`) — allow-only:

- `allowedDomains: string[]` — wildcards (`*.example.com`) and an optional
  `:port` suffix. **An empty array means "deny everything", not "unset".**
- `deniedDomains: string[]` — checked first, wins; a bare `*` is accepted here.
- `deniedDomainReasons` — a model-facing sentence per denied entry, reported in
  the violation line. We do not use it; it would fit our card well.
- `strictAllowlist`, `allowUnixSockets` (macOS only), `allowAllUnixSockets`,
  `allowLocalBinding` (default `false`), `allowMachLookup` (macOS only).

**The rest that matters to us** (`:893-952`): `ripgrep: { command, args }`,
`seccomp`, **`bwrapPath`** and **`socatPath`** (both *"absolute path … used
directly instead of resolving via PATH"*), `javaAgentJarPath`,
`mandatoryDenySearchDepth` (Linux, default 3, range 1-10),
`enableWeakerNestedSandbox`, `enableWeakerNetworkIsolation` (macOS),
`allowAppleEvents` (macOS), `allowPty` (macOS), `windows`, `git`.

`bwrapPath` and `socatPath` are the two keys that decide whether Linux users
must run `apt install`. See §3.3 and §8.4.

---

## 2. macOS: how it fences

### 2.1 The mechanism (verified)

`sandbox-exec` with a **Seatbelt profile generated per command**. The profile
is built from the read and write configuration directly:
`sandbox-manager.js:1279` — *"macOS sandbox profile supports glob patterns
directly, no ripgrep needed"* — and `macos-sandbox-utils.js:433` — *"Combine
user-specified and mandatory deny patterns (no ripgrep needed on macOS)"*.

Network is not a policy inside the profile. The profile allows outbound
connections **only to the loopback ports where the runtime's own HTTP and SOCKS
proxies listen**, and blocks everything else at the Seatbelt layer. The domain
decision then happens in the proxy, in process, in `filterNetworkRequest`
(`sandbox-manager.js:191`).

Glob patterns (`*`, `**`, `?`, `[abc]`) work on macOS. `~` expands. Paths may
be absolute or relative.

### 2.2 What a macOS user must install (verified)

**Nothing.** `checkDependenciesCommon` (`sandbox-manager.js:760-800`) adds no
error and no warning on macOS: the `ripgrep` check sits inside `if (platform ===
'linux')`, and the comment states *"ripgrep is Linux-only … macOS seatbelt
profiles take regex patterns directly, so rg is never invoked there"*. Claude
Code's documentation agrees: *"On macOS you need no additional packages."*

The package README's prerequisites table still lists ripgrep under macOS. The
code at 0.0.74 does not. **Trust the code**; this is one of two places where
the README is behind the implementation.

### 2.3 Known limits on macOS

- **`sandbox-exec` is marked deprecated in Apple's man page.** It still works,
  it is what Claude Code ships, and the kernel API beneath it is the one Chrome
  uses and is not deprecated. This is a documented risk to carry, not a
  blocker. *(Verified for the deprecation; the "no removal announced" half is
  **inferred** from Chrome's continued dependence.)*
- `enableWeakerNetworkIsolation` re-opens `com.apple.trustd.agent` so Go
  binaries can verify TLS through the MITM proxy — the vendor calls it *"a
  potential data exfiltration vector"*. We must not set it. If a Go tool inside
  the fence cannot verify TLS, that is a violation card, not a switch.
- `allowAppleEvents` *"removes code-execution isolation"* — a sandboxed command
  can launch other applications entirely outside the fence. Never set.
- Credential **masking degrades to denial on macOS**: *"SBPL cannot redirect
  reads"*. We do not mask, but if the deny-read floor ever becomes a mask,
  macOS gets the harsher behaviour.
- The mandatory write denies are *"checked when a write happens, so they also
  cover nested files and repositories created during the session"* — macOS is
  the stronger of the two here (contrast §3.4).
- **TCC is orthogonal and the sandbox cannot help.** macOS privacy consent for
  Desktop, Documents, Downloads and full disk access is granted to the *app
  bundle*, not to the Seatbelt profile. A fenced command reading `~/Documents`
  raises a Hearthscale-attributed system prompt that no §4.4 card can answer.
  **Inferred** — this is the most likely first-run surprise on a Mac and it
  belongs on the Slice 9 verification list.

---

## 3. Linux: how it fences

### 3.1 The mechanism (verified against `dist/sandbox/linux-sandbox-utils.js`)

**bubblewrap**, invoked per command, with the whole host filesystem bound
read-only and then carved:

- `:702` — `--ro-bind / /`: the entire filesystem is readable, read-only.
- `:1189` — each `denyRead` path is over-mounted with `--ro-bind /dev/null
  <path>`, which is how a read is refused.
- `:1106` — each `allowWrite` path is re-bound read-write.
- `:1496` — `--dev /dev` replaces the device tree with a minimal `devtmpfs`.
- `:1435` — **`--unshare-net`**, plus `--unshare-pid` and `--proc` (header
  comment at `:1299-1301`). The comment at `:1501` gives the reason for
  `--proc`: without it *"it is possible to read host `/proc` and leak
  information about code running"* outside the fence.

**Network is a removed namespace, not a filter.** With `--unshare-net` the
sandboxed process has no route out at all. The runtime then bridges it back:
host-side `socat` listens on filesystem Unix sockets and forwards to the HTTP
and SOCKS proxies; sandbox-side `socat` listens inside the namespace and speaks
to those sockets; the proxy environment variables point tools at them
(`:412-434`). The comment at `:1490` is explicit — *"If no sockets provided,
network is completely blocked"*.

The transport is a **filesystem** Unix socket rather than an abstract one
precisely because abstract sockets are network-namespace-scoped
(`linux-violation-monitor.js:26-29`).

**seccomp** is the third leg. A vendored `apply-seccomp` binary (x64 and arm64)
installs a BPF filter blocking `AF_UNIX` socket creation, so the sandboxed
process cannot open a Unix socket of its own and reach a host service. On other
architectures the filter is unavailable and the only route is
`allowAllUnixSockets: true`, which is not a fence.

### 3.2 Linux is *stricter* than Windows in two ways worth naming

- **PID namespace isolation.** `--unshare-pid` gives real process-tree
  containment. Our `SandboxCapabilities.process: 'tree'` is honest on Linux in a
  way it is only approximately honest on Windows.
- **Network is structurally absent**, not filtered. On Windows the WFP filter is
  a rule over a real stack; on Linux there is no stack.

The cost of that strictness: **a server bound inside the fence is unreachable
from the host.** A `pnpm dev` started by a fenced `bash` on Linux listens on a
loopback that exists only inside the namespace; the user's browser cannot open
it. On macOS, `allowLocalBinding` is a Seatbelt rule over the *host's* loopback,
so allowing it makes the port genuinely reachable. This asymmetry is real for
plan 06's coding surfaces and it is not a bug we can fix. **Verified** for the
mechanism; **inferred** for the product consequence.

### 3.3 What a Linux user must install (verified, and this contradicts canon)

`checkLinuxDependencies` (`linux-sandbox-utils.js:383-406`) and its caller
(`sandbox-manager.js:767-782`) produce:

| Missing | Result |
| --- | --- |
| `bwrap` (bubblewrap) | **error** — `"bubblewrap (bwrap) not installed"` |
| `socat` | **error** — `"socat not installed"` |
| `rg` (ripgrep) | **error** — `"ripgrep (rg) not found"` |
| the seccomp filter | *warning* — `"seccomp not available - unix socket access not restricted"` |

An error means the sandbox cannot run. `sandbox.ts:143-146` already turns any
error into `none(...)`, so a Linux machine without those three packages gets
"every shell command asks" — correct behaviour, and a poor first run.

The vendor's instructions: `apt-get install bubblewrap socat` /
`dnf install bubblewrap socat` / `pacman -S bubblewrap`, with ripgrep from the
distribution.

> **Canon correction.** `PLATFORM.md` §9 (`docs/archive/PLATFORM.md:1621`, the bundled
> provider bullet) states: *"Linux bubblewrap plus seccomp, **with static
> binaries bundled so no `apt install` is asked of the user**"*. At 0.0.74 that
> is true of `apply-seccomp` **only**. `bwrap`, `socat` and `rg` are resolved
> from `PATH` and each is a hard error when absent. The slice that builds the
> Linux provider must correct that sentence, and must answer §8.4 rather than
> inherit the assumption.

The `bwrapPath`, `socatPath` and `ripgrep` configuration keys
(`sandbox-config.js:920`, `:934`, `:938`) exist exactly so a host can ship its
own copies. That is the technical answer; the licence question is §8.4.

### 3.4 Known limits on Linux

- **Ubuntu 23.10+ blocks the user namespaces bubblewrap needs.**
  `kernel.apparmor_restrict_unprivileged_userns=1` is the default. The vendor's
  fix is `sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0`; Claude
  Code's documentation prefers a narrower AppArmor profile at
  `/etc/apparmor.d/bwrap` granting `userns` to `bwrap` alone. **Either needs
  root.** This is the same knob that breaks Electron's own AppImage sandbox
  (§8.3) — one problem, two symptoms.
- **Literal paths only.** Linux takes no glob patterns;
  `getLinuxGlobPatternWarnings()` exists to report the ones that were dropped.
  Our policy is built from real directory paths, so this costs us nothing, but
  any future pattern in the deny-read floor would silently not apply on Linux.
- **The mandatory deny list is built once, at launch**, by a shallow ripgrep
  scan (`mandatoryDenySearchDepth`, default 3). It *"does not cover anything the
  session creates later, such as `git init`, `git clone`, or scaffolding"*.
  macOS checks at write time and does not have this hole.
- **Mount-point litter.** `--ro-bind /dev/null <nonexistent>` makes bwrap create
  an empty file on the host as a mount point; the runtime tracks and cleans them
  (`:272-353`), but a crashed process leaves them behind.
- `enableWeakerNestedSandbox` for unprivileged containers is a real weakening;
  never set it in the shipped product.
- **WSL1 is unsupported** — `isSupportedPlatform()` (`sandbox-manager.js:742-748`)
  returns `false` when `getWslVersion() === '1'`. WSL2 is supported. See §6.

---

## 4. Mapping: our provider's operations against each mechanism

`sandbox.ts` performs six distinct operations. Here is each one against the
three mechanisms, and what has to change.

| Operation | Windows (built) | macOS | Linux |
| --- | --- | --- | --- |
| Path allow-list, session scope | ACL stamp at `initialize` | not needed — per exec | not needed — per exec |
| Deny-read floor | stamped only where it carves an allow | Seatbelt regex, checked at write | `--ro-bind /dev/null`, built at launch |
| Per-run write narrowing (quiet tier) | per-exec `denyWrite` only | per exec, full | per exec, full |
| Network fence | session level (WFP + proxy) | **session level** (proxy) | **session level** (proxy) |
| Elevated install step | required (account + WFP) | **none exists** | none in the API; the AppArmor knob is the user's |
| Connector process fencing | impossible (`canFenceConnectors()` false) | works | works |

### 4.1 The session-versus-per-run model inverts, in our favour

`wrapWithSandboxArgv` (`sandbox-manager.js:1382`) has two bodies. The Windows
body **throws** on a per-exec allow (`:1416`): *"Per-exec
`filesystem.allowRead`/`allowWrite` is not supported on Windows — `srt-win exec`
only exposes per-exec denies. Set them at the session level (`initialize()`)."*
The macOS/Linux body (`:1475-1480`) delegates to the string wrapper with the
full `customConfig` and then wraps the result as `[shell, '-c', wrapped]`.

So on macOS and Linux **the entire policy can be computed per run**. Everything
in `sandbox.ts` that exists to work around the Windows stamp —
`SessionSets.read` as a session-scope grant, `grantCwd`, `pruneCwds`, `dirty`,
the `reset()` + `initialize()` churn in `ensureSession` (`:217-236`) — is not
needed off Windows. §9's whole *"Windows ACLs are stamped, so the working tree
is what gets fenced"* paragraph, the ~14-second home stamp, the Dropbox-locked
60-second grant timeout, the `~/Hearthscale` workspace compromise: **none of it
applies on macOS or Linux.** A macOS or Linux user can root a fenced shell at
their home directory with no stamp cost at all.

That is the largest finding in this half of the digest. It also means the port
must not simply reuse the Windows path: keeping the `reset()` + `initialize()`
cycle off Windows would tear down and rebuild the proxy stack on every new
working directory, for nothing. `updateConfig()` exists for this, and its own
doc comment says the network allow-list is *"a live swap … with no proxy rebind
and no port change — on every platform"*.

### 4.2 The network fence is session level everywhere, and our comment is right

`sandbox.ts:88-91` explains that the network set is session level because *"the
srt-win runner injects its own proxy env into the fenced process, so a per-exec
network override cannot narrow it"*. The Windows reason is Windows-specific, but
**the conclusion holds on macOS and Linux for a different reason**:
`filterNetworkRequest` (`sandbox-manager.js:191-231`) reads
`config.network.deniedDomains` and `config.network.allowedDomains` — the
*session* configuration — and never sees the per-exec `customConfig`.

So `quietOverrides()`'s `network: { allowedDomains: [], deniedDomains: ['*'] }`
(`sandbox.ts:284`) does **not** narrow the quiet tier's network on any platform.
It is inert. The quiet tier is network-safe today only because the session set
starts empty and grows only by card approval. That is a correct design, but the
comment should say so for all three platforms and the inert override should go,
because rule 2 forbids code that does nothing.

### 4.3 Two real gaps that will make the card flow fail silently

**(a) The violation store is never fed on macOS or Linux.**
`initialize()`'s third parameter is `enableLogMonitor = false`
(`sandbox-manager.js:437`), and both monitors sit behind it — `:478` starts the
macOS Seatbelt `log stream` reader, `:482` starts the Linux seccomp
`USER_NOTIF` observer. `sandbox.ts:229` calls `SandboxManager.initialize(await
this.buildConfig())` with **one argument**. On Windows this does not matter,
because the `srt-win` runner reports denials another way. On macOS and Linux it
means `getViolationsForCommand()` returns nothing for a filesystem denial, so
`violationsFor()` finds no paths, `bashTool` concludes *"an ordinary failure;
the fence was never in the way"* (`sandbox.ts:430-433`) and **the card never
appears** — the command simply fails and the model is told nothing useful.

Network denials are unaffected: `recordProxyViolation`
(`sandbox-manager.js:144-167`) writes to the store from the proxy on every
platform, independent of the log monitor.

The fix is one argument. The cost is a `log stream` child process on macOS and a
Unix-socket listener on Linux, for the life of the session. Note the Linux
monitor's own warning (`linux-violation-monitor.js:21-25`): the reported path is
read out of the sandboxed process's memory and is *"ATTACKER-CONTROLLED and racy
… diagnostic hints and must never gate a policy decision"*. It is fine as card
text; it must not be the thing that decides.

**(b) The stderr fallback does not know Linux's error.**
`sandbox.ts:365` matches
`/EACCES|EPERM|Permission denied|Access is denied|Operation not permitted/i`.
On Linux a denied write hits a read-only bind mount, so the error is `EROFS` and
the text ends *"Read-only file system"* — which that regex misses. (Claude
Code's troubleshooting documentation names exactly this string for Linux and
WSL2.) Whatever the log monitor gives us, the fallback must learn `EROFS` /
"Read-only file system", or every macOS-shaped assumption about the fallback is
wrong on Linux.

### 4.4 The elevated tier has no counterpart, and must not grow one

`setupWindowsSandbox()` (`sandbox.ts:501`) and `removeWindowsSandbox()`
(`sandbox.ts:530`) already throw or return on the wrong platform. There is no
macOS or Linux install in the API and none is needed. Under rule 3 the
Permissions page's elevated-sandbox control must be **absent** on macOS and
Linux, not present-and-disabled and not repurposed. The Ubuntu AppArmor knob
(§3.4) is the nearest thing, and it is not ours to run: it is a `sudo sysctl` or
a file in `/etc/apparmor.d/`, on the user's machine, outside any installer we
ship. It belongs in `/docs/install/` and in the settings status string, as text.

### 4.5 What has no equivalent, in either direction

| Windows only, and stays so | Why |
| --- | --- |
| The dedicated `srt-sandbox` account and the one UAC step | no counterpart exists; none is needed |
| ACL stamping and its cost model | POSIX policy is per exec |
| `canFenceConnectors() === false` | the account cannot execute a binary outside its tree; macOS and Linux grant reads by path, so the connector fence holds (`sandbox.ts:170` already returns `true` off Windows) |
| Mapped drives absent; per-user tool installs invisible | Windows account model |

| macOS/Linux only, new to us | Why it matters |
| --- | --- |
| PID-namespace containment (Linux) | `process: 'tree'` becomes literally true |
| TCC prompts (macOS) | a consent surface we do not own and cannot answer (§2.3) |
| A fenced server is unreachable from the host (Linux) | plan 06's dev-server story changes (§3.2) |
| The AppArmor userns prerequisite (Ubuntu 23.10+) | a root step we cannot perform (§3.4, §8.3) |

### 4.6 The probe lies on macOS and Linux, and the fix is the Windows one

`probeNow()`'s Windows branch proves enforcement by *doing* it — the comment at
`sandbox.ts:124-126` says so: *"The proof is a real initialization: it stamps the
session ACLs and then verifies the egress fence behaviourally, failing closed on
a stale install."* The non-Windows branch (`:140-157`) checks dependencies and
then returns `enforced` for all four fields **without ever initialising**.

On Ubuntu 24.04 with the default AppArmor policy, `bwrap`, `socat` and `rg` are
all installed and the dependency check is clean, so the probe reports *"Enforced
through bubblewrap and seccomp"* — while every wrapped command fails to start.
That is precisely the *"weaker mode that looks like a boundary"* §9 forbids. The
non-Windows branch must prove itself the same way: call `ensureSession()`, run
one trivial fenced command, and report `none` with the real error when it fails.

### 4.7 Everything else already ports

`deny-read.ts:35` and `:46` enumerate Keychains, Chrome, Edge, Brave and Firefox
profiles for macOS and the XDG equivalents for Linux — the floor is written.
`paths.ts:16`/`:18` place the data root correctly. `shell.ts:26-31` returns
`/bin/bash`, which is the string form `wrapWithSandboxArgv` requires off Windows
(the object form throws — `sandbox-manager.js:1472-1474`). `buildConfigSync`'s
`win` branch (`sandbox.ts:254-261`) already reduces to "pass the full deny list"
off Windows. `srtWinHome()` is only reached when `process.platform === 'win32'`
(`sandbox.ts:241`).

**Estimated size of the port:** one argument to `initialize`, one regex, one
honest probe, and deleting the session-stamp machinery on the POSIX path. It is
a day's work plus verification, not a slice of new design.

---

## 5. Depend on the package, or copy the two profile generators?

**Depend. It is not close.**

The question assumes the profile generators are separable. They are not.
Measured on disk:

| Module | Lines |
| --- | --- |
| `macos-sandbox-utils.js` | 965 |
| `linux-sandbox-utils.js` | 1,576 |
| `sandbox-manager.js` (orchestration both need) | 1,857 |
| `http-proxy` + `socks-proxy` + `mux-proxy` + `tls-terminate-proxy` | 1,654 |
| `generate-seccomp-filter.js` | 156 |
| everything else in `dist` | ~5,168 |
| **total `dist`** | **13,376** |

Copying "the two profile generators" means copying 2,541 lines that immediately
require the proxy stack, the request filter, the domain-pattern matcher, the
violation store, the MITM CA and the manager's initialisation order — plus
vendoring two ELF binaries we cannot build (`apply-seccomp`, x64 and arm64) and
keeping a fork of a security boundary current with upstream fixes, by hand, with
no tests (rule 4).

Against that, the arguments for depending are the project's own rules:

- **"Lean on the dependencies already in the project."** The package *is*
  already in the project, pinned at `0.0.74` in two `package.json` files, and it
  is the sole implementation of the Windows fence. Copying the POSIX half would
  leave us depending on it *and* forking it.
- **"Simplest wins."** One dependency, three platforms, one policy shape that
  matches §9 field for field (`denyRead`/`allowRead`/`allowWrite`/`denyWrite`
  and an allow-list of domains — the same four names).
- **Licence is not an obstacle.** Apache-2.0.
- **The install-size argument is answered without a fork.** The 8.5 MB is mostly
  per-platform vendor binaries; `electron-builder`'s `files` globs drop
  `vendor/srt-win/**` from macOS and Linux builds and `vendor/seccomp/**` from
  macOS and Windows builds. A macOS build carries about 640 KB.

The one honest risk of depending is the vendor's own sentence: *"an early
research preview, APIs and configuration formats may evolve."* §9 already
answers it — *"The library is a research preview and is pinned behind this one
seam."* The pin is exact (`0.0.74`, not `^`) in `apps/desktop`; make it exact in
`packages/platform` too, so an upgrade is a deliberate act with a by-hand
re-verification on all three platforms.

**Recommendation: depend, pin exactly in both manifests, and keep `sandbox.ts`
the only file in the repository that imports it.**

---

## 6. WSL2: can Simon verify Linux from his Windows PC?

**The sandbox: yes. The installer: no.**

**Yes, for the fence.** bubblewrap works under WSL2, and the runtime supports it
explicitly: `isSupportedPlatform()` (`sandbox-manager.js:742-748`) refuses only
`getWslVersion() === '1'`, and Claude Code's documentation states *"supports
macOS, Linux, and WSL2. WSL1 and native Windows are not supported"* and *"WSL2:
uses bubblewrap, same as Linux"*. One caveat to check first —
`sysctl kernel.apparmor_restrict_unprivileged_userns` — because the restriction
applies *"including inside WSL2"*; if it returns `1`, the `/etc/apparmor.d/bwrap`
profile is needed there too. A second WSL2 quirk: launching a Windows binary
(`cmd.exe`, anything under `/mnt/c/`) goes over a Unix socket to the Windows
host, so whether a fenced command can escape that way depends on the seccomp
filter being installed. For our verification that is a feature — it is exactly
the kind of escape we want to watch being blocked.

So WSL2 with Ubuntu can genuinely verify: the bwrap argument construction, the
deny-read floor over real `~/.ssh` and browser profiles, the quiet tier's write
narrowing, the `EROFS` violation text, the log monitor feeding the card, the
network fence and its proxy, connector processes under the fence, and the
platform running against XDG paths. That is the whole of §4's port.

**No, for the product.** WSLg gives a GUI, but it is not a Linux desktop
session: there is no `.desktop` integration story, no distribution-shaped
libfuse2 situation, no real Ubuntu 24.04 AppArmor default in front of an
AppImage, no GPU path a user would have, and an AppImage self-update relaunch
under WSLg proves nothing about a user's machine. Linux packaging verification
needs a Linux desktop.

**The cheap answer for the packaging half is a virtual machine, and Simon already
has the hypervisor.** Windows 11 Pro includes Hyper-V; an Ubuntu 24.04 desktop
guest is a real Linux desktop for every purpose in §8 — AppImage launch,
libfuse2, the chrome-sandbox/AppArmor interaction, desktop integration, and an
end-to-end auto-update. **There is no equivalent for macOS**: Apple's licence
permits macOS virtualisation only on Apple hardware, so a Mac is required and no
amount of CI removes that. Which Mac is an open question below.

---

## 7. Packaging macOS with `electron-builder`

### 7.1 Prerequisites Simon must hold personally

1. **Apple Developer Program membership — $99/year**, Individual (matching
   §14's *"Signing identity: Individual, in the developer's own name, on both
   platforms"*). Enrolment as an individual needs his own credit card and an
   identity check. Notarisation costs nothing beyond membership, but a
   free/personal team **cannot** notarise: Apple's refusal reads *"Team … is not
   enrolled in the Apple Developer Program"*.
2. **A Developer ID Application certificate** — the direct-distribution
   certificate. Not "Apple Distribution", which is App Store only. Exported as
   a `.p12` with a password, held in repository secrets.
3. **Notarisation credentials.** Three accepted shapes, documented by
   `electron-builder`:
   - `APPLE_ID` + `APPLE_APP_SPECIFIC_PASSWORD` + `APPLE_TEAM_ID`
   - **`APPLE_API_KEY` (base64 `.p8`) + `APPLE_API_KEY_ID` + `APPLE_API_ISSUER`
     + `APPLE_TEAM_ID`** — the App Store Connect API key, recommended for CI
   - `APPLE_KEYCHAIN` + `APPLE_KEYCHAIN_PROFILE` + `APPLE_TEAM_ID`

   `altool` was removed on 2023-11-01; everything now goes through `notarytool`,
   which `electron-builder` drives for us.

### 7.2 The `mac` block (verified against `packages/app-builder-lib/src/options/macOptions.ts`)

```yaml
mac:
  target: [dmg, zip]          # `default` is already dmg + zip; naming both is the plan's style
  notarize: true              # requires APPLE_API_KEY or APPLE_ID env vars
  hardenedRuntime: true       # default is already true on darwin
  entitlements: build/entitlements.mac.plist
  entitlementsInherit: build/entitlements.mac.inherit.plist
  identity: "Developer ID Application: <name> (TEAMID)"
  category: public.app-category.developer-tools
```

`hardenedRuntime` is *"prerequisite for notarization (mandatory on macOS
10.15+)"* and already defaults to `true` for darwin. `mac.sign` forwards options
to `@electron/osx-sign`. Architecture is **arm64 only**, matching plan 01's
macOS row (*"macOS arm64 with Metal"*) and Q07's *"macOS x64 … out of scope"*.

**Why both `dmg` and `zip`**: the plan already has this right at
`10-distribution-updates-performance.md:845-846` — *"Squirrel.Mac cannot read a
DMG, so the ZIP is the update payload even though users install from the DMG."*

### 7.3 Entitlements

Verified as the Electron minimum, from `electron-builder`'s notarisation page:

```xml
<key>com.apple.security.cs.allow-jit</key><true/>
<key>com.apple.security.cs.allow-unsigned-executable-memory</key><true/>
```

**Inferred**, and each must be justified or dropped during the macOS slice
rather than copied in on faith:

- `com.apple.security.cs.disable-library-validation` — needed when the bundle
  loads native code not signed by the same team. `@napi-rs/keyring`'s `.node`
  and `node-pty`'s `.node` are third-party prebuilds; if the `afterSign` pass
  re-signs them with our identity, this may be unnecessary. Test both ways.
- `com.apple.security.cs.allow-dyld-environment-variables` — only if something
  we ship is launched with `DYLD_*` set. Nothing in the tree does today.
- **Nothing for `sandbox-exec`.** The runtime spawns `/usr/bin/sandbox-exec` as
  an ordinary child; the hardened runtime does not gate it. *(Inferred; a slice
  check.)*

Do **not** enable App Sandbox (`com.apple.security.app-sandbox`). It is for the
Mac App Store and it would break `hearthd`, the engines and the point of the
product.

### 7.4 The binaries `electron-builder` does not promise to sign

This is §15 rule 13 again — *"a packager's 'sign everything' is scoped to a list
you may not be on"* — and it is the problem the plan already solved on Windows
with an `afterPack` hook that signs `resources\bin` and
`resources\inference\engines`. On macOS the rule is harder: notarisation
**fails** when any Mach-O inside the bundle is unsigned. The bundle will
contain, through `extraResources` or `asar.unpack`:

- `hearthd` (Rust, arm64)
- `hearthscale-inference` and the Tauri dashboard shell
- the llama.cpp engine binaries and their dylibs (macOS arm64 with Metal)
- `@napi-rs/keyring`'s `.node`
- `node-pty`'s `.node` **and its `spawn-helper` executable** — plan 06 already
  flags this at `06-coding-and-workspace-surfaces.md:747` and `:179`: the helper
  needs its **executable bit preserved** through packing, and it is a separate
  Mach-O that must be signed.

**Decision to carry into the plan:** an `afterSign` hook, mirroring the Windows
`afterPack` hook, that signs every Mach-O under `Contents/Resources` with the
same Developer ID identity, hardened runtime and a secure timestamp, *before*
notarisation runs. Then the checklist line that matches the Windows one: after
every macOS release build, run `codesign --verify --deep --strict --verbose=2`
on the `.app` and `spctl -a -t exec -vvv` on it, and enumerate every Mach-O
inside the bundle. `asar.unpack` must cover `**/*.node`.

### 7.5 What macOS signing does and does not buy

It buys: no "unidentified developer" refusal, Simon's name on the Gatekeeper
dialog, and a first launch that needs no right-click. Notarisation staples a
ticket so the check works offline. Unlike the Windows section's SmartScreen
caveat, there is **no reputation curve on macOS** — a notarised Developer ID
build is trusted from the first download.

**Inferred and important:** Squirrel.Mac verifies the downloaded bundle's code
signature against the running app's before it swaps them, so an unsigned or
ad-hoc-signed macOS build **cannot self-update**. On macOS, signing is not a
polish item that can be deferred behind the updater — it is a prerequisite of
it. Confirm this on the Mac before the release notes claim auto-update on macOS.

---

## 8. Packaging Linux with `electron-builder`

### 8.1 The target

`AppImage` is `electron-builder`'s Linux default target (verified,
`linuxOptions.ts`: `target` defaults to `AppImage`) and it is the right one
here: a single file, no package manager, no repository to host, and it is the
Linux target with the most mature `electron-updater` support. `deb`, `rpm`,
`flatpak`, `snap` and `pacman` all exist; every one adds a distribution
relationship we do not want at launch, and the plan's *"no graceful fallbacks"*
rule argues for one Linux artefact, not five.

### 8.2 The update feed

`electron-updater` ships `AppImageUpdater`, which:

- reads the **`APPIMAGE`** environment variable to find the running file, and
  **throws `ERR_UPDATER_OLD_FILE_NOT_FOUND`** when it is absent — so a build run
  from an extracted directory cannot update, by design;
- logs a warning and goes inactive when `APPIMAGE` is undefined, unless
  `forceDevUpdateConfig`;
- attempts a **differential** download and, on Linux, propagates the error
  rather than falling back to the full file.

The feed file is `latest-linux.yml`, generated by `electron-builder` beside
`latest.yml` (Windows) and `latest-mac.yml`, on the same GitHub provider, in the
same releases repository the plan already chose. **Nothing about the feed's
shape changes**; the download page's `landingOs()` gains a third arm.

There is no code signing on Linux and none is expected. `electron-builder` v27
adds `allowUnverifiedLinuxPackages` to the updater for `deb`/`rpm` signature
enforcement — irrelevant to AppImage, and one more reason not to be tempted by
`deb`.

### 8.3 Desktop integration, and the two things that bite

An AppImage installs nothing. `electron-builder`'s AppImage target lays icons
out per the freedesktop specification (`scalable/apps`, `<size>x<size>/apps`,
with a symlink for the largest) and writes MIME type XML, but a `.desktop` entry
in the user's menu appears only if the user runs `appimaged` or AppImageLauncher,
or if the app offers to integrate itself. Plan 10's Linux slice must decide
which, and *"a user who asks"* stops being an answer once Linux ships at launch.

Two real defects, both well documented and both hitting first launch:

1. **libfuse2.** An AppImage needs FUSE 2 or it fails with *"dlopen(): error
   loading libfuse.so.2"*. Ubuntu 22.04 and earlier: `libfuse2`. Ubuntu 24.04
   and later renamed it `libfuse2t64`. Either way it is **not installed by
   default on a modern Ubuntu desktop.**
2. **chrome-sandbox.** Electron's SUID sandbox helper must be root-owned mode
   4755; inside an AppImage it lives on a FUSE mount owned by the user, so the
   SUID bit can never be set. Electron falls back to the unprivileged
   user-namespace sandbox — which Ubuntu 23.10+ blocks by default with
   `apparmor_restrict_unprivileged_userns=1`. The result is a launch failure or
   a `--no-sandbox` downgrade that is unacceptable in a product whose §9 is
   about sandboxes.

**These are the same AppArmor restriction as §3.4.** One `/etc/apparmor.d/`
profile granting `userns` — to the AppImage's launcher and to `bwrap` — clears
both the Chromium sandbox and the command sandbox. `electron-builder` has an
`appArmorProfile` option, but it applies to the FPM targets (`deb`/`rpm`), not
to AppImage, so for AppImage this is documentation plus a first-run check, not a
packaging switch. **A Linux launch must ship that profile and a one-command way
to install it, and `/docs/install/` must carry it.** It is Linux's equivalent of
the Windows elevated step — user-run, not installer-run.

### 8.4 The sandbox prerequisites are the real Linux launch cost

Restating §3.3 as a packaging decision. A Linux user needs `bwrap`, `socat`,
`rg` and the AppArmor profile before §9's quiet tier exists on their machine.
Without them `sandbox.ts:143-146` reports `none` and every shell command asks —
exactly the state the Deferred table's trigger (*"a Linux sandbox provider that
is not `none`"*) was written to avoid.

Three routes, and the plan must pick one rather than inherit §9's assumption:

| Route | Cost |
| --- | --- |
| **Ask.** `/docs/install/` prints `sudo apt-get install bubblewrap socat ripgrep` plus the AppArmor profile; settings shows the missing list verbatim. | One documented command, honest, and it is what Claude Code does. Some users will never run it and will have an unfenced product. |
| **Ship.** Vendor static `bwrap`, `socat` and `rg` inside the AppImage and set `bwrapPath`, `socatPath` and `ripgrep` in the config. | Technically supported and clean. `bubblewrap` is LGPL-2.1, `socat` is GPL-2.0, `ripgrep` is MIT — redistributing the first two brings a written source offer and a `THIRD-PARTY-NOTICES.md` entry. **Legal is an open area; this is not ours to decide.** The AppArmor profile is still needed and still needs root. |
| **Refuse.** No Linux at launch. | The current plan. |

Route 2 does **not** remove the root step, which is the part users actually
stumble on. On that basis route 1 is the honest one, and the AppArmor profile
and the package list belong on the same install page, as one block.

### 8.5 Which runner builds it

`ubuntu-22.04` rather than `ubuntu-24.04`, so the produced binaries carry the
older glibc floor and run on both. **Inferred**, but it is the standard reason
to build Linux artefacts on the oldest supported image, and it costs nothing.
`ubuntu-*-arm` runners exist; Linux arm64 is out of scope either way (Q07).

---

## 9. What GitHub Actions can do without Simon owning a Mac

### 9.1 Runners (verified)

| Label | OS / arch | Spec |
| --- | --- | --- |
| `macos-latest`, `macos-14`, `macos-15`, `macos-26` | macOS **arm64** (M1) | 3 CPU, 7 GB |
| `macos-15-intel`, `macos-26-intel` | macOS x64 | 4 CPU, 14 GB |
| `ubuntu-22.04`, `ubuntu-24.04`, `ubuntu-latest` | Linux x64 | 4/16 public, 2/8 private |
| `windows-latest`, `windows-2025` | Windows x64 | 4/16 public, 2/8 private |

Per-minute rates on private repositories: **Linux 2-core $0.006, Windows 2-core
$0.010, macOS 3-4 core $0.062**. macOS is about 10× Linux, which is the
*"10×-billed runner leg"* the plan already names. **Public repositories are free
and unlimited.** The release workflow lives in the private repository and
publishes to the public releases repository, so the macOS leg is billed.

A rough figure: a 15-minute macOS build leg is about $0.93 a run. A nightly plus
a handful of stable releases is a few dollars a month — not a reason to choose
either way.

### 9.2 What the runner can do, with no Mac in the room

- Build the Electron app for macOS arm64 (`electron-vite build`, then
  `electron-builder --mac --arm64`).
- `cargo build --release -p hearthd` for `aarch64-apple-darwin`, and the Tauri
  shell.
- Import the Developer ID `.p12` into a temporary keychain and codesign
  everything, including the `afterSign` pass over `Contents/Resources`.
- Build the DMG (`hdiutil` exists only on macOS — this is *why* the leg must be
  a macOS runner).
- **Notarise and staple**, via `notarytool` with the App Store Connect API key.
- Produce `latest-mac.yml` and upload the DMG, the ZIP and the blockmap.

**None of that needs Simon to own a Mac.** The Apple Developer Program enrolment
and the certificate creation are browser tasks. He needs a Mac to *verify*, not
to *build*.

### 9.3 What still needs a real machine

| Must be seen on a real machine | macOS | Linux |
| --- | --- | --- |
| Gatekeeper first launch, no warning, correct publisher name | yes | n/a |
| DMG mounts, drag to Applications, app launches | yes | n/a |
| AppImage launches on a stock desktop (libfuse2, chrome-sandbox) | n/a | yes |
| An update downloads, installs and **relaunches by itself** | yes | yes |
| The command sandbox denies a read, a write and a host | yes | yes — WSL2 is enough |
| The violation card appears with the right path | yes | yes — WSL2 is enough |
| TCC prompts, and what they say | yes | n/a |
| A connector process starts under the fence | yes | yes — WSL2 is enough |
| The Metal engine loads and generates | yes | n/a |
| The AppArmor profile clears both sandboxes | n/a | yes |
| `codesign --verify --deep --strict` and `spctl -a -vvv` on the shipped bundle | yes | n/a |

Rows marked "WSL2 is enough" are the §4 port. Everything else in the Linux
column is satisfied by a Hyper-V Ubuntu 24.04 desktop guest. The macOS column is
satisfied by nothing but a Mac.

---

## Recommendation for Hearthscale

1. **Build the macOS and Linux sandbox providers now, as one slice, before any
   packaging work.** It is not a new design — it is `sandbox.ts` minus the
   Windows accommodations, and the file already holds the branches. The whole
   change is: pass `enableLogMonitor: true` to `initialize`; teach
   `violationsFor` the `EROFS` / "Read-only file system" text; make the
   non-Windows `probeNow` prove itself by initialising and running one fenced
   command instead of trusting a dependency check; compute the policy per run
   off Windows instead of stamping a session; and delete the inert per-exec
   network override in `quietOverrides`. Verify on WSL2 Ubuntu for Linux. This
   alone turns Q44 and Q57 from "nothing is fenced there" into "the quiet tier
   exists on every platform", and it removes the Deferred table's Linux trigger.

2. **Depend on `@anthropic-ai/sandbox-runtime`; do not copy the profile
   generators.** Apache-2.0, already a dependency, 13,376 lines of `dist` that
   the two generators cannot be separated from, and vendored binaries we cannot
   rebuild. Pin exactly (`0.0.74`, no caret) in `packages/platform` as well as
   `apps/desktop`, and keep `sandbox.ts` the only importer. Per-platform `files`
   globs drop the vendor trees a platform does not use — a macOS build carries
   about 640 KB of it.

3. **Correct `PLATFORM.md` §9 in the same slice.** The sentence *"static
   binaries bundled so no `apt install` is asked of the user"* is false for
   `bwrap`, `socat` and `rg`; only `apply-seccomp` is vendored. Replace it with
   the dependency list and the chosen route from §8.4.

4. **macOS at launch is affordable and mostly a paperwork problem.** $99/year, a
   Developer ID Application certificate, an App Store Connect API key, a `mac`
   block with `dmg` + `zip`, two entitlements, an `afterSign` pass over
   `Contents/Resources` mirroring the Windows `afterPack`, and a `macos-15`
   runner leg at about $0.06 a minute. GitHub Actions builds, signs, notarises
   and staples with no Mac involved. **The only hard blocker is a Mac to verify
   on**, and on macOS signing is a prerequisite of auto-update, not a polish
   item.

5. **Linux at launch is cheap to build and expensive to make work on first
   run.** The AppImage, the feed and the runner cost almost nothing. The cost is
   three packages plus a root AppArmor step on Ubuntu 23.10+, needed twice over
   — once for `bwrap` and once for Electron's own chrome-sandbox inside a FUSE
   mount — and libfuse2, which modern Ubuntu does not install. Ship the install
   page with one apt line, the AppArmor profile and a settings status that names
   exactly what is missing. Do not vendor `bwrap` and `socat` to dodge it: it
   does not remove the root step and it opens a GPL/LGPL redistribution question
   in an area the project has declared open.

6. **Order.** Sandbox providers, then macOS packaging, then Linux packaging. The
   sandbox slice is verifiable today on this machine (Windows for the control,
   WSL2 for Linux); macOS packaging is blocked on hardware; Linux packaging is
   blocked on a desktop VM that costs an evening. Putting the providers first
   also means that if a Mac never arrives, Linux still ships with a real fence.

7. **Q07 changes shape.** Its recommended answer — Windows at launch, macOS in
   the first update — was written against *"the macOS and Linux sandbox
   providers report `none`"*. Recommendation 1 removes that premise. What
   remains against macOS and Linux at launch is hardware and $99, not
   engineering. Q07 should be re-put to Simon in those terms.

---

## Open questions for Simon

1. **Which Mac, and when?** Nothing in §7 or §9 needs a Mac to *build* — the
   runner does that — but the DMG, Gatekeeper, the self-relaunching update, TCC
   prompts, the Metal engine and `spctl` all need one to *verify*, and rule 4
   makes verification by hand on the real machine the only kind there is. The
   cheapest thing that works is any Apple-silicon Mac running the current macOS;
   a borrowed one for a week covers the whole macOS checklist. *Without an
   answer, macOS ships unverified or it does not ship.*

2. **Do you enrol in the Apple Developer Program, as an Individual, in your own
   name?** $99/year, own credit card, identity check, and it matches §14's
   decided identity. Without it there is no Developer ID certificate, no
   notarisation, and — because Squirrel.Mac checks the signature — no macOS
   auto-update either. *Recommended:* yes, and start it early: enrolment is not
   instant and the certificate must exist before the first macOS release
   workflow runs.

3. **Which Linux desktop do you verify on, and can you run it as a VM?** WSL2
   verifies the sandbox provider completely and the installer not at all. A
   Hyper-V Ubuntu 24.04 desktop guest covers AppImage launch, libfuse2, the
   AppArmor interaction, desktop integration and an end-to-end update.
   *Recommended:* Ubuntu 24.04 LTS as the single reference distribution, in
   Hyper-V, named in `/docs/install/` as what is tested — with Fedora and Arch
   listed as "should work, not verified".

4. **Ask, or ship, for `bwrap`, `socat` and `ripgrep`?** §8.4's table. Shipping
   them is technically supported (`bwrapPath`, `socatPath` and `ripgrep` are
   real config keys) but redistributes LGPL-2.1 and GPL-2.0 binaries, which is a
   legal-area decision, and it still leaves the root AppArmor step.
   *Recommended:* ask, with one apt line and the AppArmor profile on the install
   page.

5. **Does the AppArmor profile ship as a file, a documented command, or a
   button?** It is Linux's counterpart to the Windows elevated step, it needs
   root, and it fixes the Electron sandbox and the command sandbox at once. A
   button that runs `pkexec` is a design decision with a security cost; a
   documented command is honest and slower. *Recommended:* documented command at
   launch, with the settings status naming the exact symptom.

6. **Does macOS x64 stay out of scope?** Q07 says yes and plan 01 agrees (the
   Metal engine is arm64 only). Confirming it keeps the macOS leg to one
   architecture, one notarisation and one artefact pair.

7. **Does the launch build claim auto-update on Linux?** `AppImageUpdater` needs
   `APPIMAGE` set, so a user who extracts the AppImage instead of running it
   gets `ERR_UPDATER_OLD_FILE_NOT_FOUND`. Either the download page says "run the
   AppImage, do not extract it", or the Linux build ships with updates off and a
   "check for updates" link. *Recommended:* auto-update on, with that sentence
   on the download page.

---

## Sources

* [anthropic-experimental/sandbox-runtime](https://github.com/anthropic-experimental/sandbox-runtime)
* [sandbox-runtime README](https://github.com/anthropic-experimental/sandbox-runtime/blob/main/README.md)
* [`@anthropic-ai/sandbox-runtime` on npm](https://www.npmjs.com/package/@anthropic-ai/sandbox-runtime)
* [Claude Code — Choose a sandbox environment](https://code.claude.com/docs/en/sandbox-environments)
* [Claude Code — Configure the sandboxed Bash tool](https://code.claude.com/docs/en/sandboxing)
* [bubblewrap](https://github.com/containers/bubblewrap)
* [socat](http://www.dest-unreach.org/socat/)
* [electron-builder — macOS notarization](https://www.electron.build/docs/features/code-signing/notarization/)
* [electron-builder — `macOptions.ts`](https://github.com/electron-userland/electron-builder/blob/master/packages/app-builder-lib/src/options/macOptions.ts)
* [electron-builder — `linuxOptions.ts`](https://github.com/electron-userland/electron-builder/blob/master/packages/app-builder-lib/src/options/linuxOptions.ts)
* [electron-builder — `AppImageUpdater.ts`](https://github.com/electron-userland/electron-builder/blob/master/packages/electron-updater/src/AppImageUpdater.ts)
* [electron-builder — Auto Update](https://www.electron.build/docs/features/auto-update/)
* [electron/notarize](https://github.com/electron/notarize)
* [Apple — Program enrollment](https://developer.apple.com/help/account/membership/program-enrollment/)
* [GitHub Actions — GitHub-hosted runners](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)
* [GitHub Actions — minute multipliers](https://docs.github.com/en/billing/reference/actions-minute-multipliers)
* [AppImage — Electron sandboxing troubleshooting](https://docs.appimage.org/user-guide/troubleshooting/electron-sandboxing.html)
* [Understanding Ubuntu 24.04 AppImage sandbox restrictions](https://tamim.blog/post/understanding-ubuntu-24-04-appimage-sandbox-restrictions/)

## Local sources read

* `C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale\packages\platform\src\sandbox.ts`
* `C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale\packages\platform\src\paths.ts`
* `C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale\packages\platform\src\deny-read.ts`
* `C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale\packages\agent\src\tools\shell.ts`
* `C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale\packages\platform\package.json`
* `C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale\apps\desktop\package.json`
* `C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale\docs\PLATFORM.md` — §9 and §13
* `C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale\docs\launch\OPEN-QUESTIONS.md` — Q07, Q44, Q57
* `C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale\docs\launch\10-distribution-updates-performance.md`
* `C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale\docs\launch\06-coding-and-workspace-surfaces.md`
* `node_modules/.pnpm/@anthropic-ai+sandbox-runtime@0.0.74/node_modules/@anthropic-ai/sandbox-runtime/` —
  `package.json`, `dist/index.d.ts`, `dist/sandbox/sandbox-manager.js`,
  `dist/sandbox/sandbox-manager.d.ts`, `dist/sandbox/sandbox-config.js`,
  `dist/sandbox/sandbox-config.d.ts`, `dist/sandbox/linux-sandbox-utils.js`,
  `dist/sandbox/linux-sandbox-utils.d.ts`, `dist/sandbox/macos-sandbox-utils.js`,
  `dist/sandbox/linux-violation-monitor.js`, `vendor/`
