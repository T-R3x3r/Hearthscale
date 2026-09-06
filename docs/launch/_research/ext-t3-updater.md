# T3 Code desktop updates — how it ships, and the 2026 state of the art

Research digest for the Hearthscale launch plan. Topic: **t3-updater**.

Primary source: the local clone at `C:\Users\Bebob\AppData\Local\t3code-src`
(the `pingdotgg/t3code` monorepo, MIT licence, "Copyright (c) 2026 T3 Tools
Inc."). Everything under "Verified" was read out of that tree; everything under
"Inferred" is my reading, not a fact in the file. Secondary source: the
electron-builder docs and 2026 vendor pages, cited inline.

**One-line answer.** T3 Code uses stock `electron-updater` against **GitHub
Releases**, two channels (`latest`, `nightly`) chosen by a regex on the version
string, `autoDownload = false` so the user always presses the button, NSIS on
Windows signed with **Azure Trusted Signing**, DMG+ZIP on macOS signed with a
Developer ID certificate and notarised through `notarytool`, and an unsigned
AppImage on Linux. There is no self-hosted update server and no bespoke
signature scheme.

---

## 1. Library, versions, provider

**Verified** (`apps/desktop/package.json`):

```json
"electron": "41.5.0",
"electron-updater": "^6.6.2",
"electron-builder": "26.15.6"
```

`apps/desktop/src/electron/ElectronUpdater.ts` (172 lines) is a thin Effect
service wrapping the `autoUpdater` singleton from `electron-updater`. Its whole
surface:

```ts
setFeedURL(options)            setAutoDownload(bool)
setAutoInstallOnAppQuit(bool)  setChannel(string)
setAllowPrerelease(bool)       allowDowngrade / setAllowDowngrade(bool)
setFullChangelog(bool)         setDisableDifferentialDownload(bool)
checkForUpdates                downloadUpdate
quitAndInstall({ isSilent, isForceRunAfter })
on(eventName, listener)        // Effect.acquireRelease -> removeListener
```

Every call is wrapped in a tagged error: `ElectronUpdaterCheckForUpdatesError`,
`ElectronUpdaterDownloadUpdateError`, `ElectronUpdaterQuitAndInstallError`, each
carrying the active `channel` so a log line names the feed that failed.

**Provider = GitHub Releases**, resolved at build time in
`scripts/build-desktop-artifact.ts`:

```ts
export const resolveGitHubPublishConfig = Effect.fn(...)(function* (
  updateChannel: "latest" | "nightly",
) {
  const rawRepo = (T3CODE_DESKTOP_UPDATE_REPOSITORY || GITHUB_REPOSITORY || "").trim();
  if (!rawRepo) return undefined;
  const [owner, repo, ...rest] = rawRepo.split("/");
  if (!owner || !repo || rest.length > 0) return undefined;
  return {
    provider: "github",
    owner,
    repo,
    releaseType: updateChannel === "nightly" ? "prerelease" : "release",
    ...(updateChannel === "nightly" ? { channel: "nightly" as const } : {}),
  };
});
```

Two escape hatches: a `-pr.N.M` preview version gets **no** publish block at all
(`isDesktopPreviewVersion`), and `T3CODE_DESKTOP_MOCK_UPDATES=1` swaps in
`{ provider: "generic", url: "http://localhost:<port>" }`.

electron-builder is then run with **`--publish never`**:

```
vp exec --filter @t3tools/desktop -- electron-builder \
  --projectDir <stage> --<platform> --<arch> --publish never
```

The publish block exists only so electron-builder writes a correct
`app-update.yml` into the app's resources and a correct `latest.yml` /
`latest-mac.yml` / `latest-linux.yml` next to the artifacts. The upload is a
separate CI step (`softprops/action-gh-release@v3`). **This is the pattern worth
copying**: the build never needs a GitHub token.

At runtime the app reads its own `app-update.yml` before touching the updater
(`DesktopEnvironment.appUpdateYmlPath`):

```
packaged   -> <process.resourcesPath>/app-update.yml
unpackaged -> <appPath>/dev-app-update.yml
```

`DesktopUpdates.parseAppUpdateYml` is a deliberately dumb line parser
(`/^(\w+):\s*(.+)$/`) that only asks "is there a `provider:` key?". If not,
updates are reported disabled rather than left to fail later.

## 2. Channels

**Verified.** Exactly two: `"latest"` and `"nightly"`
(`packages/contracts/src/ipc.ts`, `DesktopUpdateChannel`). The channel of a
*build* is derived from its version string, in two places that must agree:

```ts
// apps/desktop/src/updates/updateChannels.ts        (runtime)
const NIGHTLY_VERSION_PATTERN = /-nightly\.\d{8}\.\d+$/;
export function resolveDefaultDesktopUpdateChannel(appVersion: string) {
  return NIGHTLY_VERSION_PATTERN.test(appVersion) ? "nightly" : "latest";
}
// scripts/build-desktop-artifact.ts                 (build)
export function resolveDesktopUpdateChannel(version: string) {
  return /-nightly\.\d{8}\.\d+$/.test(version) ? "nightly" : "latest";
}
```

The *user's* channel lives in `desktop-settings.json` (in the app's state dir,
written atomically through a `.<pid>.<suffix>.tmp` + rename), with a companion
flag:

```ts
readonly updateChannel: DesktopUpdateChannel;            // "latest" | "nightly"
readonly updateChannelConfiguredByUser: boolean;
```

`normalizeDesktopSettingsDocument` only honours the stored channel when
`updateChannelConfiguredByUser` is true; otherwise the build's own default wins.
Only non-default values are written back to disk, so the file stays small.

Applying a channel (`DesktopUpdates.applyAutoUpdaterChannel`):

| channel  | `autoUpdater.channel` | allowPrerelease | allowDowngrade | fullChangelog |
|----------|----------------------|-----------------|----------------|---------------|
| latest   | `"latest"`           | false           | false          | false         |
| nightly  | `"nightly"`          | true            | true           | true          |

`allowDowngrade` is on for nightly because a nightly version
(`0.0.34-nightly.20260728.931`) can compare *lower* than the stable `0.0.34` a
user came from. `fullChangelog` on nightly makes `update-available` carry an
**array** of `{version, note}` for every intervening release, which the sidebar
tooltip renders as grouped release notes.

Switching channels (`setChannel`) does more than write the setting:

1. Take the action mutex; fail with `DesktopUpdateActionInProgressError` if a
   check/download/install is running.
2. Persist the setting (`setUpdateChannel` sets
   `updateChannelConfiguredByUser: true`).
3. Reset the whole update state to a fresh base for the new channel.
4. Apply the channel to the updater.
5. **Temporarily force `allowDowngrade = true`**, run one check with the mutex
   already held, restore the previous `allowDowngrade` in an `ensuring`.

So "Nightly -> Stable" immediately offers the stable build even though it is a
lower semver. The settings UI copy is exact about this: *"Stable follows full
releases. Nightly follows the nightly desktop channel and can switch back to
stable immediately."*

Belt and braces: `handleUpdateAvailable` re-checks the offered version against
the selected channel and, if
`resolveDefaultDesktopUpdateChannel(info.version) !== state.channel`, discards
the offer and reports "no update". A mis-tagged asset can never cross channels.

## 3. Releases and nightlies

**Verified.** `.github/workflows/release.yml`, 1189 lines.

```yaml
on:
  push:
    tags: ["v*.*.*", "!v*-nightly.*"]     # stable = push a tag
  schedule:
    - cron: "38 */3 * * *"                # nightly, every 3h, off the hour
  workflow_dispatch:
    inputs:
      channel: {type: choice, options: [stable, nightly], default: stable}
      version: {type: string}             # required for a stable dispatch
concurrency:
  group: release-${{ (schedule || inputs.channel=='nightly') && 'nightly' || 'stable' }}
  cancel-in-progress: false
  queue: max
```

The comment on `concurrency` is worth stealing verbatim: nightly and stable get
separate groups so a nightly never blocks a tag; running publishers are never
cancelled; `queue: max` keeps every pending run instead of newest-wins.

Job graph:

```
check_changes (schedule only)   relay_public_config      build_wsl_node_pty
        |                                |                        |
     preflight ---- quality              |                        |
        |                                |                        |
        +--------------- build (matrix) -+------------------------+
                              |
                        publish_cli
                              |
                          release  ->  publish_aur, deploy_web
```

* **check_changes**: `git tag --list 'v*-nightly.*' 'nightly-v*' --sort=-creatordate | head -n1`;
  if that tag's commit == HEAD, skip the nightly entirely.
* **preflight**: resolves `version`, `tag`, `release_name`, `cli_dist_tag`,
  `is_prerelease`, `make_latest`, `previous_tag`. Stable versions are validated
  with `^[0-9]+\.[0-9]+\.[0-9]+([.-][0-9A-Za-z.-]+)?$`; a bare `x.y.z` gets
  `is_prerelease=false, make_latest=true`, anything else `true/false`.
* **Nightly version** (`scripts/resolve-nightly-release.ts`): read
  `apps/desktop/package.json` version, strip any pre-release/build suffix,
  **bump the patch by one**, then
  `${base}-nightly.${YYYYMMDD}.${github.run_number}`. Tag `v<version>`, name
  `T3 Code Nightly <version> (<12-char sha>)`. The patch bump is what makes a
  nightly sort above the last stable but below the next one.
* **build matrix** (Blacksmith runners):

  | label | runner | platform | target | arch |
  |---|---|---|---|---|
  | macOS arm64 | `blacksmith-12vcpu-macos-26` | mac | dmg (+zip) | arm64 |
  | macOS x64 | `blacksmith-12vcpu-macos-26` | mac | dmg (+zip) | x64 |
  | Linux x64 | `blacksmith-32vcpu-ubuntu-2404` | linux | AppImage | x64 |
  | Windows x64 | `blacksmith-32vcpu-windows-2025` | win | nsis | x64 |

  Windows arm64 is present but commented out, together with the manifest-merge
  step it would need.
* **Collected assets**: `*.dmg *.zip *.AppImage *.exe *.blockmap *.yml`.
* **macOS multi-arch manifest**: the x64 job renames `latest-mac.yml` ->
  `latest-mac-x64.yml`; the release job runs
  `node scripts/merge-update-manifests.ts --platform mac <arm64.yml> <x64.yml>`
  and deletes the x64 copy, so one `latest-mac.yml` lists both architectures'
  files. `scripts/lib/update-manifest.ts` hand-parses and re-serialises the
  YAML (`version`, `releaseDate`, `files[] {url, sha512, size}`, plus `extras`)
  rather than adding a YAML dependency.
* **publish**: `softprops/action-gh-release@v3` with `generate_release_notes:
  true`, `previous_tag`, `prerelease`, `make_latest`,
  `fail_on_unmatched_files: true`, plain `${{ github.token }}`. GitHub's
  generated notes are what the in-app release-note tooltip later parses.
* **PR previews** (`.github/workflows/desktop-macos-preview.yml`): a
  `preview:mac` label builds `${base}-pr.${PR_NUMBER}.${RUN_NUMBER}` arm64 DMGs
  and attaches them to a holding release, with a guard that refuses to publish
  an artifact whose name does not carry this PR's `-pr.N.` marker, and a
  cleanup path on close/unlabel. Preview versions get **no publish config**, so
  a preview build can never auto-update anyone.

## 4. Code signing

**Verified.** All of it is opt-in: if the secrets are absent, the build still
succeeds unsigned and prints `"Windows signing disabled (missing one or more
Azure Trusted Signing secrets)"`. Local builds are therefore free.

### Windows — Azure Trusted Signing

Two workflow steps. First, install the PowerShell module:

```powershell
Install-PackageProvider -Name NuGet -MinimumVersion 2.8.5.201 -Force -Scope CurrentUser
Install-Module -Name TrustedSigning -MinimumVersion 0.5.0 -Force -AllowClobber `
  -Repository PSGallery -Scope CurrentUser
Import-Module TrustedSigning -MinimumVersion 0.5.0 -Force
Get-Command Invoke-TrustedSigning -ErrorAction Stop
# then export a PSModulePath that includes every module root, into $GITHUB_ENV
```

Then the build passes `win.azureSignOptions` (electron-builder 26 spelling):

```ts
const AzureTrustedSigningOptionsConfig = Config.all({
  publisherName:          Config.string("AZURE_TRUSTED_SIGNING_PUBLISHER_NAME"),
  endpoint:               Config.string("AZURE_TRUSTED_SIGNING_ENDPOINT"),
  certificateProfileName: Config.string("AZURE_TRUSTED_SIGNING_CERTIFICATE_PROFILE_NAME"),
  codeSigningAccountName: Config.string("AZURE_TRUSTED_SIGNING_ACCOUNT_NAME"),
  fileDigest:      Config.string("AZURE_TRUSTED_SIGNING_FILE_DIGEST").pipe(Config.withDefault("SHA256")),
  timestampDigest: Config.string("AZURE_TRUSTED_SIGNING_TIMESTAMP_DIGEST").pipe(Config.withDefault("SHA256")),
  timestampRfc3161: Config.string("AZURE_TRUSTED_SIGNING_TIMESTAMP_RFC3161")
    .pipe(Config.withDefault("http://timestamp.acs.microsoft.com")),
});
```

Auth is the standard Azure triple: `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`,
`AZURE_CLIENT_SECRET` (a service-principal secret in GitHub Secrets). Also set:

```ts
buildConfig.win = {
  target: ["nsis"], icon: "icon.ico",
  signAndEditExecutable: true,   // applies product metadata + icon even unsigned
};
buildConfig.nsis = { differentialPackage: true };
buildConfig.npmRebuild = false;
```

### macOS — Developer ID + notarytool

Secrets consumed by the build step: `CSC_LINK`, `CSC_KEY_PASSWORD`,
`APPLE_API_KEY` (the raw `.p8` text; the step writes it to
`$RUNNER_TEMP/AuthKey_<APPLE_API_KEY_ID>.p8` and re-exports `APPLE_API_KEY` as
that *path*), `APPLE_API_KEY_ID`, `APPLE_API_ISSUER`, plus `APPLE_TEAM_ID` (a
repo *variable*, not a secret) and `MACOS_PROVISIONING_PROFILE` (base64, decoded
with `base64 -D` and sanity-checked with `security cms -D -i`). Signing is only
enabled when all five secrets are present, and the workflow **hard-fails** if
signing is on but `APPLE_TEAM_ID` or the profile is missing — a good pattern:
partial configuration is an error, not a silent downgrade.

The mac config wires a custom signer and the passkey entitlements:

```ts
buildConfig.mac = {
  target: target === "dmg" ? ["dmg", "zip"] : ["dmg"],   // zip is the update payload
  icon: "icon.icns",
  category: "public.app-category.developer-tools",
  protocols: [{ name: "T3 Code", schemes: ["t3code", "t3code-dev"] }],
  sign: "<repo>/scripts/sign-macos.ts",
  entitlements: <path>, provisioningProfile: <path>,
};
```

Note `["dmg", "zip"]`: **Squirrel.Mac cannot read a DMG**, so the ZIP has to be
built and published even though users install from the DMG.

### Linux

Unsigned AppImage. Auto-update on Linux is refused unless the process is
running from the AppImage (the `APPIMAGE` env var is set).

## 5. The in-app update state machine

**Verified.** `apps/desktop/src/updates/updateMachine.ts` is a set of **pure
reducers**; `DesktopUpdates.ts` (872 lines) owns all effects. That split is the
single most copyable idea here — every transition is unit-testable without
Electron.

### The state shape (the IPC contract)

`packages/contracts/src/ipc.ts`:

```ts
type DesktopUpdateStatus =
  | "disabled" | "idle" | "checking" | "up-to-date"
  | "available" | "downloading" | "downloaded" | "error";

interface DesktopUpdateState {
  enabled: boolean;
  status: DesktopUpdateStatus;
  channel: "latest" | "nightly";
  currentVersion: string;
  hostArch: "arm64" | "x64" | "other";
  appArch:  "arm64" | "x64" | "other";
  runningUnderArm64Translation: boolean;
  availableVersion: string | null;
  downloadedVersion: string | null;
  releaseNotes: ReadonlyArray<{ version: string; items: ReadonlyArray<string> }>;
  downloadPercent: number | null;
  checkedAt: string | null;          // ISO timestamp
  message: string | null;            // human error text
  errorContext: "check" | "download" | "install" | null;
  canRetry: boolean;
}

interface DesktopUpdateActionResult { accepted: boolean; completed: boolean; state: DesktopUpdateState }
interface DesktopUpdateCheckResult  { checked:  boolean; state: DesktopUpdateState }
```

Renderer bridge:

```ts
getUpdateState():   Promise<DesktopUpdateState>
setUpdateChannel(c): Promise<DesktopUpdateState>
checkForUpdate():   Promise<DesktopUpdateCheckResult>
downloadUpdate():   Promise<DesktopUpdateActionResult>
installUpdate():    Promise<DesktopUpdateActionResult>
onUpdateState(listener): () => void          // push on IpcChannels.UPDATE_STATE_CHANNEL
```

`accepted` vs `completed` is a nice distinction: `accepted:false` means the
request was ignored (wrong state, mutex held); `accepted:true, completed:false`
means it was taken and failed (or, for install, that the app is now quitting).

### Transitions

Every reducer is `(state, ...) => state`. The interesting ones:

* `onCheckStart(state, checkedAt)` -> `checking`. If a download is already on
  disk it **keeps** `releaseNotes` and pins `downloadPercent: 100`, so a routine
  poll never wipes an offer the user has already seen.
* `onCheckFailure(state, message, checkedAt)` -> if `downloadedVersion` exists,
  go back to `downloaded` with `message: null` (a network blip must not hide a
  ready install); otherwise `error`, `errorContext: "check"`, `canRetry: true`.
* `onUpdateAvailable(state, version, checkedAt, notes)` -> `available`, unless
  `version === downloadedVersion`, in which case `downloaded` + percent 100 and
  the previous notes are kept when the new payload is empty.
* `onNoUpdate` -> `downloaded` if something is on disk, else `up-to-date` with
  everything cleared.
* `onDownloadStart` -> `downloading`, percent 0.
* `onDownloadProgress(percent)` -> `downloading`, percent.
* `onDownloadComplete(version)` -> `downloaded`, percent 100, `canRetry: true`.
* `onDownloadFailure(message)` -> `available` if a version is still known, else
  `error`; `errorContext: "download"`.
* `onInstallFailure(message)` -> back to `downloaded` with
  `errorContext: "install"`, `canRetry: true`.

### Timing and policy

```ts
const AUTO_UPDATE_STARTUP_DELAY = "15 seconds";
const AUTO_UPDATE_POLL_INTERVAL = "4 minutes";
...
electronUpdater.setAutoDownload(false);
electronUpdater.setAutoInstallOnAppQuit(false);
```

One check 15 s after start, then every 4 minutes, both as scoped forked fibers
whose failures are logged as `DesktopUpdatePollerError` and never propagate.
**Nothing downloads or installs itself** — the user presses the pill.

### The disabled ladder

`getAutoUpdateDisabledReason` returns the first matching string, in this order:

```
no app-update.yml provider  -> "Automatic updates are not available because no update feed is configured."
dev or not packaged         -> "Automatic updates are only available in packaged production builds."
T3CODE_DISABLE_AUTO_UPDATE  -> "Automatic updates are disabled by the T3CODE_DISABLE_AUTO_UPDATE setting."
linux && !$APPIMAGE         -> "Automatic updates on Linux require running the AppImage build."
```

### Concurrency

A single `Ref<Option<"check" | "download" | "install" | "channel">>` is the
mutex. `tryStartUpdateAction` is a `Ref.modify` compare-and-set;
`finishUpdateAction(action)` only clears the ref if it still holds *that*
action. `checkForUpdates` takes an extra `actionReservation: "acquire" |
"held"` parameter so the channel change can run a check inside its own
reservation without deadlocking.

### The install sequence (the part most people get wrong)

```ts
Ref.set(desktopState.quitting, true);
const instances = yield* pool.list;
yield* Effect.forEach(instances, (i) => i.stop({ timeout: Duration.seconds(5) }),
                      { concurrency: "unbounded" });
yield* electronWindow.destroyAll;
yield* electronUpdater.quitAndInstall({ isSilent: true, isForceRunAfter: true });
```

With the in-file comment: stopping *every* backend, not just the primary, because
`quitAndInstall`'s `app.quit()` beats the scope cascade and the OS would
hard-kill the rest instead of letting them take SIGTERM plus grace.

Paired with it, in `DesktopLifecycle.ts`:

```ts
electronApp.onBeforeQuitForUpdate(() => {
  // Electron's updater owns the remaining quit/install/relaunch sequence.
  // Cancelling the following app "before-quit" event breaks that sequence,
  // most visibly on macOS where the native updater performs the relaunch.
  updaterQuitAllowed = true;
});
```

An app with a "are you sure you want to quit" guard **must** listen for
`before-quit-for-update` and stand down, or macOS updates silently never
relaunch.

### Progress throttling

`shouldBroadcastDownloadProgress` only pushes an IPC frame when the floor of
`percent/10` changes, or at 100, or when leaving another status, or when an
error message needs clearing. A separate `lastLoggedDownloadMilestoneRef`
throttles the *log* line to one per 10 %.

### Release-note laundering

`apps/desktop/src/updates/releaseNotes.ts` turns electron-updater's
`releaseNotes` (a string, or with `fullChangelog` an array of `{version, note}`)
into `{version, items[]}` groups. It: strips HTML (`<br>` -> newline, `<li>` ->
`\n- `), decodes a small entity table plus `&#NNN;`/`&#xHH;` with a range check,
unwraps markdown links and bold, drops boilerplate lines (`what's changed`,
`full changelog`, `new contributors`, anything containing `/compare/`), then
caps at 6 groups x 8 items x 220 characters. The `UpdateInfo` schema leaves
`releaseNotes: Schema.optional(Schema.Unknown)` on purpose:

> Left unvalidated on purpose: a malformed release-notes payload must never fail
> the decode and block the update state transition.

## 6. The UI

**Verified.** Renderer state (`apps/web/src/state/desktopUpdate.ts`) is one
Effect `Atom` over a `Stream.callback`: subscribe to `onUpdateState` first, then
read `getUpdateState()` with 3 attempts, and only seed from the read if no push
arrived first. Outside Electron the atom stays `null` and every update control
renders nothing.

Presentation logic is a pure module,
`apps/web/src/components/desktopUpdate.logic.ts`:

```ts
resolveDesktopUpdateButtonAction(state): "download" | "install" | "none"
shouldShowDesktopUpdateButton(state)      // false unless enabled
isDesktopUpdateButtonDisabled(state)      // true while downloading
getDesktopUpdateButtonTooltip(state)      // per-status copy
getDesktopUpdateInstallConfirmationMessage(state)
getDesktopUpdateReleaseUrl(version)       // https://github.com/pingdotgg/t3code/releases/tag/v<version>
canCheckForUpdate(state)
shouldShowArm64IntelBuildWarning(state)   // hostArch==="arm64" && appArch==="x64"
```

Surfaces:

* **`SidebarUpdatePill`** — one sidebar item that is "Check for updates" when
  idle and becomes a download/install pill with a spinner and percentage when
  there is something to do. On nightly with release notes, the tooltip expands
  into a scrollable "What's changed" list per version.
* **Install confirmation** — a plain confirm string:
  `"Install update <v> and restart T3 Code?\n\nAny running tasks will be
  interrupted. Make sure you're ready before continuing."`
* **`SidebarUpdateArchitectureWarning`** — an alert when an Intel build is
  running on Apple Silicon, with copy that changes with the available action
  ("Download the available update to switch to the native Apple Silicon
  build"). The main process backs this up by calling
  `setDisableDifferentialDownload(true)` whenever
  `hostArch === "arm64" && appArch === "x64"`, because a delta against an x64
  package cannot produce an arm64 one.
* **Settings** — a two-value channel control ("Stable" / "Nightly") wired to
  `setUpdateChannel`.
* **Toast** — `desktopUpdate.toast.tsx` shows "update downloaded" with a link to
  the GitHub release tag.

## 7. Local verification

**Verified.** `scripts/mock-update-server.ts` is a ~200-line static file server
over the `release-mock` directory, port from
`T3CODE_DESKTOP_MOCK_UPDATE_SERVER_PORT` (default 3000), root from
`T3CODE_DESKTOP_MOCK_UPDATE_SERVER_ROOT`. It resolves `realPath` and refuses
anything that escapes the root, rejects `%00`, and only serves regular files.
The desktop side pairs with it: `T3CODE_DESKTOP_MOCK_UPDATES=1` makes the build
emit a `generic` publish block *and* makes the running app call
`setFeedURL({ provider: "generic", url: "http://localhost:<port>" })`. That is
how an update flow is exercised end to end without cutting a release.

`scripts/release-smoke.ts` builds fixture manifests (`latest-mac.yml`,
`latest-mac-x64.yml` at version `9.9.9-smoke.0`) in a temp workspace and runs
the merge script against them.

## 8. Distribution surfaces

* **Marketing site** (`apps/marketing`, Astro, `src/pages/download.astro`): the
  page ships with every card pointing at
  `https://github.com/pingdotgg/t3code/releases`, then a client script calls
  `https://api.github.com/repos/pingdotgg/t3code/releases/latest`
  (session-storage cached under `t3code-latest-release`) and rewrites each
  `a[data-asset]` href to the first asset whose name *ends with* `-<suffix>`:

  | card | `data-asset` |
  |---|---|
  | macOS Apple Silicon | `arm64.dmg` |
  | macOS Intel | `x64.dmg` |
  | Windows | `x64.exe` |
  | Linux | `x86_64.AppImage` |

  Any failure falls back to the releases page. The artifact name template is
  `"T3-Code-${version}-${arch}.${ext}"`, which is what makes the suffix match
  work. No download counting, no CDN, no redirect service.
* **AUR** (`packaging/aur/t3code-bin`, `t3code-nightly-bin`, pushed by
  `.github/workflows/publish-aur.yml` with `AUR_SSH_PRIVATE_KEY`): the PKGBUILD
  downloads the AppImage from `releases/download/v${pkgver}/`, extracts it with
  `--appimage-extract`, and installs to `/opt/t3code-bin` with a `chmod 4755
  chrome-sandbox` and a hand-written `.desktop` entry carrying
  `MimeType=x-scheme-handler/t3code;`.
* **npm** — the CLI is published separately with dist-tags `latest` / `nightly`.

---

## 9. State of the art, 2026

**Verified against the docs; versions checked in September 2026.**

* **`electron-updater` is still the default answer.** Latest 6.8.x (the docs
  site also describes v27 features shipped with newer electron-builder); latest
  `electron-builder` 26.15.x. Both MIT — free to vendor, patch, or fork.
  Providers: **GitHub Releases, generic HTTP(S), S3, DigitalOcean Spaces,
  Cloudflare R2, Keygen, Bitbucket, Snap**. Switching later is a config change,
  not a rewrite. ([electron.build/docs/features/auto-update](https://www.electron.build/docs/features/auto-update/))
* **Windows target: NSIS.** Squirrel.Windows is maintained but deprecated and
  is *not* supported by electron-updater's simplified auto-update; MSIX is for
  the Microsoft Store, where the Store does the updating. NSIS + `blockmap`
  differential downloads is the live path. ([electron.build/docs/win](https://www.electron.build/docs/win/))
* **Signature verification.** On Windows, electron-updater inspects the
  Authenticode signature of the downloaded installer and compares the certificate
  subject against the `publisherName` baked into `app-update.yml` at build time.
  Historically a missing `publisherName` **silently skipped verification**; it
  now logs a warning, and electron-builder v28 will fail closed. Set
  `publisherName` explicitly and confirm it lands in `app-update.yml`. The 2020
  Doyensec bypass (shell-injection through a crafted filename in the signature
  check) is a reminder that this path is security-critical.
  ([Doyensec write-up](https://blog.doyensec.com/2020/02/24/electron-updater-update-signature-bypass.html))
  On macOS the guarantee comes from Squirrel.Mac + Gatekeeper: the app must be
  signed, and the ZIP the updater installs must itself be signed and notarised.
  On Linux there is no signature check unless you opt into
  `allowUnverifiedLinuxPackages: false` with GPG.
* **`autoInstallEvent` (v27+)** replaces the old `autoInstallOnAppQuit`
  boolean: `"onQuit"` (current default), `"onNextLaunch"`, `"manual"`. v28 will
  default to `"onNextLaunch"` to avoid corrupting a session that ends mid-write.
  A manual, explicit install button (what T3 does) is forward-compatible with
  all three.
* **Staged rollouts** are a one-line edit to the published manifest:
  `stagingPercentage: 25` in `latest.yml`. Each client hashes a persisted GUID
  and decides locally. Free canarying with no server.
* **`disableWebInstaller` defaults to `true`** in v27 (blocks the NSIS web
  installer path), and `v27` added `allowUnverifiedLinuxPackages`.
* **Windows signing, cost and identity (2026).**
  * **Azure Trusted Signing / "Azure Artifact Signing"**: **$9.99/month** Basic
    (5,000 signatures) or $99.99/month Premium (100,000), overage $0.005 each.
    No hardware token, no cert file in CI — just a service principal. Eligibility
    in 2026 covers businesses in the US, Canada, the EU and the UK, and
    self-employed individuals; the old "3+ years trading history" preview rule is
    gone. Individuals need a government photo ID plus a selfie check. Watch out:
    at least one report says the role assignment needed to use the account can
    drag in an Entra ID P2 licence.
    ([Microsoft blog](https://techcommunity.microsoft.com/blog/microsoft-security-blog/trusted-signing-is-now-open-for-individual-developers-to-sign-up-in-public-previ/4273554),
    [Azure product page](https://azure.microsoft.com/en-us/products/artifact-signing),
    [Microsoft Q&A on the P2 snag](https://learn.microsoft.com/en-us/answers/questions/5595324/i-signed-up-to-generate-certificates-to-sign-my-co))
  * **OV certificate**: roughly $200-300/year, **plus** a hardware token
    ($50-150) and shipping, because since 1 June 2023 all code-signing keys must
    live on an HSM or encrypted USB token. A token in a drawer is a poor fit for
    GitHub Actions.
  * **EV certificate**: roughly $250-500/year, hardware-bound. **The old reason
    to buy EV is gone**: since 2024 EV no longer bypasses SmartScreen on first
    download; EV-signed binaries build reputation like OV.
    ([desktopcore cost comparison](https://desktopcore.com/compare/code-signing-costs),
    [Microsoft code-signing options](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options))
  * electron-builder 26 supports four backends under `win.sign`: `signtool`
    (file or cert-store; uses `osslsigncode` on macOS/Linux), `hsm` (beta),
    `pkcs11` (beta), and `azure` (beta). ([code-signing-win](https://www.electron.build/docs/features/code-signing/code-signing-win/))
* **macOS signing**: Apple Developer Program, $99/year, Developer ID
  Application certificate, hardened runtime on every nested binary, and
  `xcrun notarytool` (altool was retired on 1 November 2023). Turnaround is
  typically 2-15 minutes. Build **both** DMG and ZIP; the ZIP is the update
  payload, the DMG is the first install. ([Electron code signing](https://www.electronjs.org/docs/latest/tutorial/code-signing),
  [electron-builder notarization](https://www.electron.build/docs/features/code-signing/notarization/))
* **Alternatives briefly.** `update-electron-app` + Electron's hosted
  `update.electronjs.org` is the smallest possible thing, but it is macOS +
  Windows only, requires a *public* GitHub repo, gives you no channels, no
  progress events, and no manual gate — too little for a product with a
  background daemon to drain. Nuts / Hazel / Cadence are generic-provider
  servers you would only want if you needed download analytics or paid gating.

---

## Recommendation for Hearthscale

Context checked in-repo: `apps/desktop` is `electron-vite` + Electron 43 with
**no packaging or updater at all yet**, and `docs/archive/PLATFORM.md` already decides
"the desktop client updates the daemon it supervises" and "a planned restart
drains turns first".

* **Simplest that works: `electron-builder` + `electron-updater` against GitHub
  Releases, exactly T3's shape.** Both MIT, so the config and the wrapper can be
  copied outright. Build with `--publish never` and upload with
  `softprops/action-gh-release`, so the build job never holds a token. Because
  `hearthp` and `hearthd` ship inside the app bundle (`extraResources`), one app
  update replaces all three binaries and the whole "update the daemon" clause in
  PLATFORM.md is satisfied by the Electron updater — no second update channel to
  build.
* **Copy the three ideas that carry the value**, not the Effect plumbing: (1)
  pure reducers for the update state with the effects kept outside; (2)
  `autoDownload = false` + `autoInstallOnAppQuit = false` so the user always
  presses the button — this is what lets the drain run first; (3) a single
  action mutex so check/download/install/channel-change can never interleave.
  The whole state is ~15 fields and eight statuses; that is the right size.
* **Wire the install to the existing shutdown path.** PLATFORM.md already
  defines one shutdown path (stop accepting turns, drain with a bound, run
  disposers, kill app hosts and connector children, close the index, delete
  `hearthp.json`). The install action should *be* that path, followed by
  `quitAndInstall(true, true)` — and `before-quit-for-update` must release any
  quit guard, or macOS never relaunches.
* **Windows: Azure Trusted Signing at $9.99/month.** Cheapest, no hardware
  token, works from GitHub Actions with three secrets, and EU self-employed
  individuals are now eligible. Set `publisherName` explicitly and verify it
  appears in the packaged `app-update.yml`, so update signature verification is
  actually on and stays on when electron-builder v28 makes it fail closed.
  macOS costs $99/year for the Developer Program and needs DMG **and** ZIP
  targets.
* **Start with one channel.** Add `nightly` only when someone other than Simon
  is running builds. If it is added, use T3's version-regex trick
  (`/-nightly\.\d{8}\.\d+$/`) so a build's channel is a property of its version
  and cannot drift from its config, and keep the "ignore an offer whose version
  does not match the selected channel" guard.
* **Build the mock update server on day one.** A ~150-line static server plus a
  `HEARTHSCALE_MOCK_UPDATES=1` flag that swaps the feed to
  `{provider: "generic", url: "http://localhost:3000"}` is the only way to test
  this by hand, which is the house rule. Without it the first real proof is a
  public release.

## Open questions

1. **Public repo or private?** The GitHub provider needs a token for a private
   repo, which means shipping a token to every client — in practice this forces
   either a public releases repo (a separate `hearthscale/releases` repo is a
   common answer) or a generic provider behind R2/Cloudflare. This decides the
   provider, so it has to be settled before the updater is written.
2. **Does Simon accept Azure Trusted Signing's identity check** (government
   photo ID plus selfie, and a Microsoft-held identity record) and the $9.99
   monthly line, or should Windows ship unsigned until there is revenue and
   accept the SmartScreen warning on every download?
3. **Apple Developer Program, $99/year, now or later?** Without it, macOS
   auto-update does not work at all (Squirrel.Mac needs a signed app), not just
   a scarier first-run dialogue. Unsigned macOS effectively means "no macOS".
4. **How much does an update interrupt?** T3 shows one confirm and warns that
   running tasks will be interrupted. Hearthscale has long-running turns,
   schedules and a "keep this computer available" inhibitor. Is the rule "drain
   with a bound, then restart", "wait for idle then restart", or "prompt and
   never act on its own"? This drives whether `autoInstallEvent` should be
   `"manual"` or `"onNextLaunch"`.
5. **Which platforms at launch?** T3 pays for four build matrix legs plus an
   AUR package. Windows-first would halve the signing bill and the CI surface,
   but it forecloses macOS demo videos.
6. **Are models and other large payloads inside the app bundle?** If a model or
   a large sandbox runtime ships in `extraResources`, every patch release becomes
   a multi-gigabyte download and the blockmap delta stops helping. That argues
   for a separate, content-addressed asset store outside the updater.
