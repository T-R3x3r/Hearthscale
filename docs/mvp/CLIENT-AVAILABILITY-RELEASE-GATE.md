# Client availability feature — release gate

Written 2026-07-26 after the implementation was incorrectly treated as
finished. This is the evidence ledger and the owner-side checklist for
launch-at-login plus idle-sleep prevention.

## Status and authority

The implementation commit is `81f4195` on
`feat/prevent-sleep-auto-start`. It is **not merged, not release-verified, and
not ready to be marked done**. No signed candidate containing this code has
been produced. The owner reverted the earlier unauthorized merge; that merge is
not part of the feature's status or evidence.

Only the human owner can authorize each of these actions: merge the branch,
dispatch the paid macOS release workflow, push a `client-v*` tag, publish a
release, or expose a download. Passing checks or opening a PR authorizes none of
them. A `client-v*` tag publishes immediately; it is never a test-build button.

## What the branch implements

- Two default-on, independently persisted tray preferences: **Keep this Mac
  available** and **Open Hearth at login**.
- A per-user LaunchAgent at
  `~/Library/LaunchAgents/com.hearthscale.hearth.plist`, installed through
  `tauri-plugin-autostart` after setup.
- An IOKit `PreventUserIdleSystemSleep` assertion while the daemon is preparing,
  connecting, online, or serving.
- `preferences.json` under
  `~/Library/Application Support/Hearthscale/` for the two non-secret choices.

That is an implementation description, not a statement that the installed app
has been observed doing those things.

## What was actually verified

| Check                                 | Evidence obtained                                                                                                | What it did **not** prove                                                                                                                                                     |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Formatting and strict Clippy          | Passed locally on a Mac                                                                                          | No packaged or signed runtime                                                                                                                                                 |
| `hearth-macos` compile and Rust build | Passed with `TAURI_CONFIG='{"bundle":{"resources":[]}}'`                                                         | The override deliberately removed the real `sidecar-bin/` resource because it was absent. It did not validate resource copying, the `.app`, signing, notarization, or the DMG |
| Rust workspace tests                  | Passed locally; loopback downloader tests needed an unsandboxed rerun                                            | No webview automation, launchd session, reboot, or real sleep/wake cycle                                                                                                      |
| Preference tests                      | Defaults, persistence, atomic replacement, and one old-file shape passed                                         | No migration from an installed signed app; no corrupt-file or unwritable-disk UX                                                                                              |
| Path test                             | Four synthetic paths classified as stable or temporary                                                           | No LaunchAgent was written or loaded; no app was moved on disk                                                                                                                |
| IOKit unit test                       | One assertion was created, idempotently reused, and released; `pmset` showed no Hearth assertion left afterwards | No assertion driven by the real daemon, no idle-sleep test, and no battery/lid/wake test                                                                                      |
| GitHub checks                         | The Linux `client` job and pnpm CI passed                                                                        | `client.yml` builds only `hearth-core`; the pnpm job does not touch `client/`. Neither job compiles this feature's `client/macos` code                                        |

At the end of that validation there was no fetched engine, no new
`Hearth.app`, no new DMG, and no Hearth LaunchAgent on the development Mac.

## Shortcuts and known limitations in this implementation

These are choices or gaps in this branch, not hypothetical future work. The
owner needs to accept them for the MVP or ask for changes before paying for a
signed candidate.

### Launch at login

- The official Tauri plugin is used, but its macOS LaunchAgent backend wraps
  `auto-launch` and writes a plist directly. It does **not** use Apple's modern
  `SMAppService` login-item API.
- The plist is `RunAtLoad` only. There is no `KeepAlive`, crash restart, health
  check, or watchdog. Hearth opens once at login; if it later crashes, launchd
  does not bring it back.
- The dependency defines “enabled” as “the plist file exists.” It does not
  validate the plist contents, executable path, or whether launchd successfully
  ran the job. Hearth caches that result for the process lifetime, so an
  external edit or deletion is not reflected until the next launch.
- Enabling truncates and rewrites the plist in place rather than using an atomic
  replacement. A crash or competing process can leave a file that counts as
  enabled but is empty or partial.
- The plugin writes or deletes the file but does not bootstrap or boot out the
  job in the current login session. The app is already running when it enables
  the item, so this is meant to affect the next login; the checked state is not
  evidence of a live launchd job.
- A moved bundle repairs its plist only after the user manually opens Hearth at
  the new location. Deleting the app without first disabling the tray item
  leaves an orphaned plist; there is no uninstaller.
- Automatic registration is skipped for a source binary and an app running
  under `/Volumes`, but the explicit tray toggle bypasses that guard. Enabling
  it from a mounted DMG or source build can therefore save a path that later
  disappears.
- Any `.app` path outside `/Volumes` is considered stable, including Downloads
  and arbitrary user folders. The check does not require `/Applications` or
  validate the bundle identifier.
- `auto-launch` 0.5.0 inserts the executable path into XML without escaping it.
  A path containing XML-special characters such as `&` can produce an invalid
  plist. The normal `/Applications/Hearth.app` path avoids this.
- There is no handling or explanation for macOS Background Items restrictions,
  user/MDM disablement, or any system notification caused by installing the raw
  LaunchAgent. The project supports macOS 13+, but this path has not been tried
  on the minimum OS or across current macOS versions.

### Keeping the Mac awake

- `PreventUserIdleSystemSleep` prevents idle system sleep only. It does not
  wake a sleeping Mac, schedule wake, keep the display on, defeat lid close,
  override manual sleep, or override macOS thermal/battery safety behavior.
- The assertion is unconditional across AC power, battery, and Low Power Mode.
  Preparing, downloading, a long broker outage, and reconnecting all count as
  active, so the default can keep a laptop awake and consuming battery for an
  unbounded time.
- The checked tray item represents the saved preference, not confirmation that
  IOKit accepted the assertion. An IOKit failure is logged but is not shown to
  the user.
- Daemon state events are advisory and can be dropped (§8.4). If the daemon
  exits with an error after publishing an active state, the shell has no
  terminal-state monitor; the tray can stay stale and the assertion can remain
  held until pause or quit.

### Preferences, migration, and errors

- Preferences are an unversioned JSON file with serde defaults, not a migration
  system. Missing fields default on. A malformed or unreadable file falls back
  to both settings on; on an already-paired Mac the next activation can replace
  the user's previous choice with those defaults.
- Already-paired Macs are opted into both defaults on their first launch of this
  build. There is no migration notice or confirmation beyond the checked tray
  items.
- Preference, LaunchAgent, and IOKit failures go only to `tracing`/stderr. The
  menu-bar app has no persistent log file, notification, or error screen for
  these failures, so a normal login launch may fail silently.
- The saved preference, plist, and actual launchd job are three sources of
  state. They are reconciled at app launch, not continuously.
- The core's instance lock protects the serving daemon, not the Tauri process.
  Preferences and the LaunchAgent are reconciled before that lock is acquired,
  and the preference store uses one fixed `.tmp` path. Two forced app instances
  can therefore race on both files even though only one daemon may serve.

### Keychain and coverage

- The Keychain storage was deliberately left unchanged. The implementation
  assumes a per-user LaunchAgent starts late enough to read the existing login
  Keychain item; that assumption has not been exercised after reboot.
- The open password-prompt risk in [`SHORTCUTS.md`](SHORTCUTS.md#812-a-keychain-password-prompt-reaches-the-user--high)
  remains: install one signed build, pair, replace it with a second signed
  build, and prove no login-password modal appears.
- There is no automated tray interaction, LaunchAgent, installed-bundle,
  login/reboot, sleep/wake, battery, or UI coverage. The macOS shell is not
  compiled by ordinary CI. Onboarding replay and coverage also remain open in
  §8.23.

## Gate A — decisions before a signed build

The owner should resolve these explicitly. They are product/reliability choices,
so an agent must not guess them.

- [ ] Accept the raw LaunchAgent approach for the MVP, or require
      `SMAppService` before testing.
- [ ] Accept “start once at login” with no crash restart, or require a
      `KeepAlive`/watchdog policy.
- [ ] Accept always-on battery behavior, or specify AC-only / Low Power Mode
      behavior.
- [ ] Decide whether silent failures are acceptable for the MVP, or require a
      visible error and persistent diagnostics.
- [ ] Decide whether corrupt preferences should fail on, fail off, or prompt.
- [ ] Decide whether the explicit toggle must reject source, DMG, Downloads,
      and XML-unsafe paths instead of merely guarding the automatic default.
- [ ] Decide whether a shell-level single-instance guard and atomic plist write
      are required before release, or explicitly accept the multi-process race.
- [ ] Decide which OS matrix is required; at minimum, record whether macOS 13
      and the current supported macOS release must both pass.
- [ ] Decide whether §8.23 onboarding replay/coverage must land before the
      client is called finished.
- [ ] Review and approve the feature branch. Approval to test is not approval
      to merge, tag, or publish.

## Gate B — free local package check

Do this before spending macOS CI minutes. It requires a real engine resource;
do not use the `TAURI_CONFIG` override from the compile-only check.

```sh
client/core/scripts/fetch-llama-server.sh

cd client
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace

cd macos
./scripts/sync-design-tokens.sh --check
./scripts/package.sh --adhoc --skip-notarize
```

The ad-hoc DMG checks the real resource layout and signing order. It is not a
release candidate: it has no stable Developer ID identity, no hardened runtime,
and no notarization, so it cannot settle launch-at-login Keychain behavior or
Gatekeeper behavior.

- [ ] Confirm the commands above pass without a Tauri resource override.
- [ ] Confirm the resulting app contains executable
      `Contents/Resources/sidecar-bin/llama-server` and its dylibs.
- [ ] Record the commit and DMG SHA-256 used for the next stage.

## Gate C — signed candidate without publishing

Use **Actions → Release (macOS client) → Run workflow**, selecting the feature
branch. Use `workflow_dispatch`, never a tag. A dispatch signs, notarizes, and
uploads the private `hearth-dmg` artifact while the Publish step remains
skipped. This costs macOS runner minutes and requires the existing Apple
secrets, so it requires explicit owner approval.

A dispatch has no release tag, so it keeps the version in `tauri.conf.json`
(currently `0.1.0`). Treat that as a candidate label, not as a downgrade or a
release version.

- [ ] Download the artifact and record the workflow URL, commit SHA, app
      version, DMG SHA-256, test Mac, macOS version, and power source.
- [ ] Verify the DMG and copied app with `spctl`, `codesign`, and stapler as in
      the packaging checklist.
- [ ] Copy `Hearth.app` to `/Applications` **before first launch**. Do not test
      automatic registration from the mounted DMG.

## Gate D — real-Mac acceptance matrix

Use a disposable macOS user or test Mac for the fresh-install checks. Use a Mac
paired by the previous signed version for the update check.

### Defaults and persistence

- [ ] Complete setup and confirm both tray items are checked.
- [ ] Confirm `preferences.json` contains both `true` values and the LaunchAgent
      plist has `RunAtLoad = true` plus the executable path under
      `/Applications/Hearth.app/Contents/MacOS/`.
- [ ] Quit and reopen Hearth; both choices must persist.
- [ ] Turn each item off and on independently; neither may change the other.
- [ ] Force a second app instance with `open -n /Applications/Hearth.app`.
      Confirm only one daemon and one sleep assertion exist, then inspect the
      preference and plist files for corruption. Record the second shell's
      misleading/error behavior if the race is accepted.

Useful read-only evidence:

```sh
plutil -p "$HOME/Library/LaunchAgents/com.hearthscale.hearth.plist"
launchctl print "gui/$(id -u)/com.hearthscale.hearth"
pmset -g assertions | rg 'Hearth|PreventUserIdleSystemSleep'
```

The `launchctl print` check is expected to work after the login test, not merely
after writing the plist in the current session.

### Login behavior

- [ ] With login enabled, log out and back in (then repeat once with a reboot).
      The tray must appear without a Dock icon or onboarding window, the device
      must come online, a remote chat must complete, and no Keychain or login-
      password prompt may appear.
- [ ] Inspect **System Settings → General → Login Items & Extensions** after
      enabling. Record how Hearth is represented, any background-item notice,
      and whether disabling it in System Settings is detected or repaired.
- [ ] Disable login, quit Hearth, log out and back in, and confirm it does not
      start. Open it manually and confirm the disabled choice does not recreate
      the plist.
- [ ] Re-enable it from the installed `/Applications` copy and repeat login.
- [ ] Move the app to the other supported persistent location
      (`~/Applications`), open it manually, and confirm the plist path is
      repaired. Move it back and repeat.

### Sleep behavior

- [ ] While Preparing, Connecting, Online, and Serving, confirm `pmset` lists a
      Hearth `PreventUserIdleSystemSleep` assertion.
- [ ] Toggle **Keep this Mac available** off while online; the assertion must
      disappear immediately. Toggle it on; it must return.
- [ ] Pause, sign out/revoke, and quit in separate checks; each must release the
      assertion. Resume/re-pair must reacquire it only after the daemon really
      starts.
- [ ] On AC power, leave the Mac idle beyond its configured system-sleep delay.
      The display may sleep, but a phone on cellular must still reach Hearth and
      complete a chat.
- [ ] Repeat with the toggle off and confirm the Mac follows its normal idle-
      sleep policy. Restore any changed Energy settings afterwards.
- [ ] On a laptop, repeat the on/off observation on battery and decide whether
      the measured drain is acceptable for a default-on feature.
- [ ] Put the Mac to sleep manually (and close the lid on a laptop). Hearth is
      expected to go offline. Wake it and confirm automatic reconnection.
- [ ] Make the broker unreachable while Hearth is Connecting and confirm the
      Mac remains awake; explicitly accept that behavior or change the policy.

### Update identity and cleanup

- [ ] On an existing paired Mac, replace the previous Developer ID-signed
      release with the signed candidate. Confirm the token is retained, both new
      defaults migrate on, and **no login-password prompt** appears (§8.12).
- [ ] If no paired installation of the previous signed release is available,
      use two distinct signed candidates instead: install the first, pair, then
      replace it with the second built by the same identity. One clean install
      alone cannot close §8.12.
- [ ] Before deleting Hearth, turn off **Open Hearth at login** and confirm the
      plist is gone. The current implementation has no uninstall cleanup.

## Gate E — merge and release

- [ ] Attach the completed matrix and evidence to the PR; record every skipped
      case and the owner who accepted it.
- [ ] Obtain explicit owner approval to merge. Do not infer it from approval to
      build or from green checks.
- [ ] After merge, run a non-publishing manual candidate from the exact merged
      commit if it differs from the tested commit.
- [ ] Obtain separate explicit approval for the release version and
      `client-v*` tag. Pushing that tag publishes a GitHub Release.
- [ ] Keep public distribution deferred until the client itself is signed off,
      as required by [`REMAINING.md`](REMAINING.md#1-packaging--was-the-only-thing-between-here-and-a-shippable-demo).
