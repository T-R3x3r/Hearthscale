# Hearth — the macOS app

The tray app. Deliberately thin: it owns a window, a menu bar item, and the
translation between them. Everything that decides anything — pairing,
revocation, engine supervision, reconnection, the single-instance lock — lives
in [`../core`](../core) and is tested there.

Plan: [`docs/mvp/04-macos-client.md`](../../docs/mvp/04-macos-client.md) branch 2.

## Run it

```sh
../core/scripts/fetch-llama-server.sh   # the inference sidecar, once
cargo tauri dev                          # from this directory
```

`cargo tauri dev` **watches the source tree and restarts the app on every file
change**, including the icons. From the menu bar that looks exactly like a crash
loop, and each restart reloads a multi-gigabyte model. When iterating on assets,
run the built binary instead:

```sh
cargo build -p hearth-macos
../target/debug/hearth-macos
```

An already-paired Mac skips onboarding and starts serving with the window
hidden. The availability branch intends to open Hearth at user login and keep
the Mac from idle-sleep while preparing, connecting or serving. Both settings
default on, can be changed independently from the menu bar, and persist across
launches. The sleep assertion does not keep the display awake or override lid
close, manual sleep or macOS safety conditions, and it is **released while the
daemon is backing off** — a crash-looping engine or a broker that is down all
night lets the Mac sleep instead of draining the battery for nothing.

**This behavior is not release-verified.** It has compile and unit coverage,
but no installed signed build has exercised the LaunchAgent, login/reboot, or a
real sleep/wake cycle. The compile-only build also omitted the real engine
resource. Read the complete shortcut ledger and owner-side acceptance matrix in
[`CLIENT-AVAILABILITY-RELEASE-GATE.md`](../../docs/mvp/CLIENT-AVAILABILITY-RELEASE-GATE.md)
before producing a signed candidate.

The automatic login-item default only applies from a persistent `.app` bundle.
A source build and an app run directly from a mounted DMG do not automatically
register their temporary executable paths. **Do not enable the tray item from
either location:** the explicit toggle bypasses that guard and can leave a
LaunchAgent pointing at a path that disappears. Copy the app to `/Applications`
first.

There is currently **no way to replay onboarding without unpairing**
(`SHORTCUTS.md` §8.23).

## Layout

| Path                 | What it is                                                         |
| -------------------- | ------------------------------------------------------------------ |
| `src/main.rs`        | Tauri wiring: commands, events, tray callbacks, lifecycle          |
| `src/power.rs`       | Scoped macOS idle-sleep assertion                                  |
| `src/preferences.rs` | Persistent, non-secret availability settings                       |
| `src/shell.rs`       | One daemon, started and stopped on request; `DaemonState` → status |
| `src/tray.rs`        | The menu bar item and its menu                                     |
| `ui/`                | Four static onboarding screens — no framework, no build step       |
| `ui/tokens.css`      | Design tokens **vendored** from `apps/web` — see below             |
| `icons/icon-gs.png`  | The menu bar icon; `icon-gs.tga` is its editable source            |

## Four things that will bite you

**A missing capability fails silently.** Tauri 2 permits your own commands by
default but gates `core:*` plugins — including `listen` — behind
`capabilities/default.json`. Without it every listener rejects at load and the
window simply never receives anything, while `invoke` keeps working and `emit`
keeps returning `Ok`. It reads as a broken backend. `listen` is wrapped in
`ui/app.js` so this surfaces rather than vanishing (`SHORTCUTS.md` §8.24).

**The tray icon must be a template image.** macOS draws it from the **alpha
channel only** — RGB is discarded so the system can recolour the silhouette for
light and dark menu bars. Anything largely opaque renders as a featureless
block, which is what both the colour app icon and the brand's
`icon-mono-32.png` (93% opaque, despite looking monochrome) did. The current
asset is 56% transparent. It is embedded with `include_bytes!`, so **a new icon
needs a rebuild** to take effect.

**The design tokens are copied, not imported.** `client/` has no JS toolchain,
so `ui/tokens.css` is a verbatim copy of the `:root` block from
`apps/web/src/styles/design-system.css`. Re-copy it with
`./scripts/sync-design-tokens.sh` (or `--check` to fail when stale) after any
palette or type change. Only tokens are vendored — components are not, so there
is one place to look when a colour changes. Recorded as `SHORTCUTS.md` §8.20.

**The engine ships as a resource, not a sidecar.** Tauri's `externalBin` copies
a single binary; `llama-server` needs its 35 dylibs beside it, because it
resolves them through `@rpath` with an `LC_RPATH` of `@loader_path`. So the
whole `sidecar-bin/` directory is a bundle resource, and `resolve_sidecar` looks
in `Contents/Resources/` before falling back to the repo copy. That fallback is
what makes `cargo tauri dev` work — and is what hid a bundle with no engine in
it for an afternoon (`SHORTCUTS.md` §8.22).

## Tests

```sh
cargo test -p hearth-macos
```

Sixteen: nine on the state and activity mapping the tray and the sleep
assertion render from, five on persisted preferences and their default-on
migration, one on classifying login-item paths, and one direct IOKit assertion
create/release cycle. None drives an installed app, tray interaction,
LaunchAgent, login, or sleep/wake cycle. **The onboarding screens have no
automated coverage** (`SHORTCUTS.md` §8.23); the four screens a new user cannot
avoid are verified by hand.

## Packaging

```sh
# no Apple account needed: builds, ad-hoc signs and produces a mountable DMG
./scripts/package.sh --adhoc --skip-notarize

# the real thing
./scripts/package.sh --identity "Developer ID Application: Name (TEAMID)"
```

### Cutting a release

Do not start here for the availability branch. First complete its
[release gate](../../docs/mvp/CLIENT-AVAILABILITY-RELEASE-GATE.md), including a
manual, non-publishing workflow dispatch and real-Mac acceptance. Merging,
dispatching, and tagging each require explicit owner authorization.

**The tag is the version.** Push `client-v1.2.3` and the workflow rewrites
`tauri.conf.json` from it before building, so the app's
`CFBundleShortVersionString`, the DMG filename and the GitHub release title all
say `1.2.3`. Nothing to bump by hand.

```sh
git tag client-v1.2.3 && git push origin client-v1.2.3
```

A tag that is not semver (`client-v1.2`, `client-vbeta`) fails in the first few
seconds rather than deep in the bundler, and the build asserts afterwards that
the DMG it produced actually carries the tagged version.

The `version` in `tauri.conf.json` is therefore only what **local** builds use;
in CI it is overwritten. The Cargo workspace version in `client/Cargo.toml` is
separate again, is never shown to a user, and is deliberately left alone —
changing it would rewrite `Cargo.lock` and bust the release cache key.

`scripts/` also holds `make-csr.sh` and `import-cert.sh` for getting a
certificate in the first place. CI does the same work on a tag in
[`.github/workflows/release.yml`](../../.github/workflows/release.yml); the
whole sequence, and what is still blocked on Apple, is
[`docs/mvp/REMAINING.md`](../../docs/mvp/REMAINING.md) §1.

**Do not put `signingIdentity` in `tauri.conf.json`.** It is the obvious thing
to do and it produces a broken app. Tauri's bundler assembles its list of things
to sign from frameworks and `externalBin` sidecars; our engine is a bundle
**resource**, because `llama-server` needs its 35 dylibs in the same directory
and `externalBin` copies a single file. `copy_resources` output never reaches
that list, so the app would get a valid outer signature wrapped around 36
unsigned binaries — and the failure is at launch on someone else's Mac, not at
build time. `package.sh` builds with `--no-sign` and `sign-app.sh` signs all 37
files inside-out. `entitlements` **is** set in the config, deliberately: it is
the right place to declare them and `sign-app.sh` reads the same files.

The ad-hoc path signs without hardened runtime on purpose. An ad-hoc signature
has no Team ID, Library Validation rejects every dylib without one, and the
engine would not start — so that path checks bundle structure and signing order,
never runtime behaviour. Only a real certificate can tell you the engine still
runs, which is why `sign-app.sh` launches it as its final step.
