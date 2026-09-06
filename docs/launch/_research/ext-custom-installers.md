# A fully custom installer — how one is built, and what it costs Hearthscale

Topic: `custom-installers`. Prepared 2026-09-06 for the Hearthscale launch plan.

Scope: how a shipped product draws its own setup experience on Windows, what
technology sits under each of them, whether `electron-builder` and
`electron-updater` survive a bespoke bootstrapper running their NSIS package
silently, what a WebView2 bootstrapper costs against an Electron one, and what
the equivalent is on macOS and on Linux.

**Verified** = I read the vendor documentation, the source file or the
repository line on 2026-09-06. **Inferred** = my reasoning on top of it, and a
planner must re-check it before it becomes a build dependency. Every
repository reference below is a line I opened.

---

## 0. The decision this digest serves, and what it reverses

**Decided 2026-09-06.** The installer is **fully custom**: styled to
Hearthscale's design, drawn from the same vocabulary as the product, and it
walks the user through onboarding **while the payload downloads**. It is not
NSIS chrome with a different bitmap. The flow itself is designed by hand later;
this digest is only how such a thing is built.

**What that reverses.** Three written positions change, and they should change
together or the plans contradict each other:

Line numbers are deliberately absent: all three positions have since been
rewritten on the decision, so each is named by its document and its heading, and
the column records what it said before the reversal.

| Where | What it said before this decision |
| --- | --- |
| Plan 10, the packaging decision that struck `PLATFORM.md` §3.5's family installer | *"**Deleted and replaced.** `PLATFORM.md` §3.5's family installer… A bespoke installer costs its own UI, its own payload host, its own signature check and its own update protocol."* |
| `OPEN-QUESTIONS.md`, Q117 — "Is the installer literally one surface with onboarding, or does it hand over?" | Recommended answer: hand-over — *"The installer shows no page of its own."* The decision takes neither branch: one surface, and the installer is ours. |
| Plan 12, constraints **C4** ("Both hosts draw from `packages/ui`") and **C7** ("The installer never becomes a second product") | *"It is not a fourth rendering surface"*, and the one shape that keeps canon true is hand-over. |

**What it restores.** Both restored sentences are canon that plan 10 struck,
so the decision moves the product back towards `PLATFORM.md`, not away from it:

- `docs/archive/PLATFORM.md:144-145` — *"Four consumers render outside the Electron
  client: **the installer**, the api-served approval page, the server app's
  dashboard and `apps/landing`."*
- `docs/archive/PLATFORM.md:266` — *"**The payload is streamed** from our own origin
  with our own progress UI."*
- `docs/archive/PLATFORM.md:271` — *"**The installer ends in first-run onboarding**."*

**What is not reopened.** Plan 10's Design **a** keeps its whole install
layout, its `extraResources` list, its `asarUnpack` globs, its
`node-linker=hoisted` change and its three-artefacts-one-version rule; Design
**i** keeps Azure Trusted Signing and the Apple Developer ID identity; the
updater keeps `electron-updater` against the public releases repository. A
custom installer is an **extra binary in front of the NSIS package**, not a
replacement for it. §3.5 below is the evidence that it can be exactly that.

---

## 1. A "custom installer" is one of five things

Five shapes exist in the field, and they differ by what they are able to draw.

| Shape | What renders | What it can draw | Cost |
| --- | --- | --- | --- |
| **1. Splash-only bootstrapper** | A native window showing one image | A logo, a progress bar. No text you did not bake into the image | Almost none |
| **2. Toolkit chrome with custom pages** | NSIS `nsDialogs` / MUI2, Inno Setup | Native Win32 widgets — a header bitmap, a font, a page order. Not our type scale, not our colourways, not our marks | Low |
| **3. Toolkit plus an embedded browser** | NSIS or Inno hosting `IWebBrowser2` or WebView2 | Our real HTML and CSS | Medium; the bridge is hand-written |
| **4. A managed bootstrapper application** | WiX Burn engine plus a .NET WPF/WinForms front end | Anything WPF draws — but WPF is not our design system | High; a second UI stack |
| **5. A program that is the installer** | A normal signed application that downloads and installs the payload | Anything that program can draw | Medium to high, by which program |

Shapes 3 and 5 are the only two that can render `packages/ui` as written.
Shape 4 can imitate it, never share it. Shapes 1 and 2 cannot.

**Shape 1, verified.** Squirrel.Windows' `Setup.exe` is *"a C++ bootstrapper
application"* and the framework's stated aim is that it has **no UI at all** —
*"the goal of a Squirrel installer is to install so blindingly fast that
double-clicking on Setup.exe feels like double-clicking on an app shortcut."*
Its only concession is `-g loading.gif`, a centred, optionally animated image
shown *"only if installation takes more than a pre-set amount of time."*
([loading-gif.md](https://github.com/Squirrel/Squirrel.Windows/blob/master/docs/using/loading-gif.md),
[install-process.md](https://github.com/Squirrel/Squirrel.Windows/blob/master/docs/using/install-process.md))

**Shape 3, verified, and it is the best-documented custom installer in
public.** Mozilla's Firefox stub installer: *"The stub installer's primary GUI
is built using the web platform, rendered by the native Windows browser control
`IWebBrowser2`"*, embedded through *"a custom NSIS plugin, called
WebBrowser"*, with *"the HTML file for each page… kept in the `installer`
directory next to `stub.nsi`"* and per-branding CSS. It is an NSIS script whose
pages are our-side HTML and CSS, and it downloads the full package.
([Firefox stub installer GUI](https://firefox-source-docs.mozilla.org/browser/installer/windows/installer/StubGUI.html))

**Shape 4, verified.** WiX's Burn engine is native, but *"WiX supports writing
bootstrapper applications using managed code (.NET), enabling integration with
richer UI frameworks such as Windows Forms or WPF"*, hosted by
`ManagedBootstrapperApplicationHost` over `BootstrapperCore.dll`. This is the
Microsoft-sanctioned way to put arbitrary chrome around MSIs, and it is why
enterprise installers look bespoke.
([Managed Bootstrapper Applications](https://devblogs.microsoft.com/setup/introducing-managed-bootstrapper-applications/),
[wix Bootstrapper Applications](https://deepwiki.com/wixtoolset/wix/4.3-bootstrapper-applications),
[WixWPFWizardBA](https://github.com/nickguletskii/WixWPFWizardBA))

---

## 2. What shipping products actually run on Windows

| Product | What `setup.exe` is | What the user sees first | Confidence |
| --- | --- | --- | --- |
| **Firefox** | NSIS stub with a `WebBrowser` (`IWebBrowser2`) plugin rendering HTML/CSS; downloads the full package | A branded two-page web UI while the browser downloads | Verified from Mozilla's own source docs |
| **Steam** | NSIS bootstrapper that *"dynamically downloads the latest Steam version during setup"*; `/S` supported | NSIS chrome, then the Steam client downloads itself | Verified from vendor packaging notes and the NSIS forum's Steam plugin thread |
| **Spotify** | A small web installer stub; the real payload `SpotifyFullSetupX64.exe` is fetched and cached, and the stub drops `SpWebInst0.exe` under `%APPDATA%\Spotify` | A custom, minimal downloading window | Verified by third-party teardown, not by vendor documentation |
| **Discord**, **Figma**, **Slack** | Squirrel.Windows `Setup.exe`, a C++ bootstrapper that unpacks a `.nupkg` into `%LOCALAPPDATA%` | A logo splash, then the app | Verified — `SquirrelTemp`, `RELEASES`, `Update.exe`, `*-full.nupkg` are Squirrel's own artefacts |
| **Notion** | `electron-builder` NSIS — the artefact is literally `Notion Setup <version>.exe` and it honours `/S` | Stock NSIS chrome | Verified from Notion's own IT deployment page |
| **Zoom** | An EXE for users, a separate `ZoomInstallerFull.msi` for administrators | A custom small window; MSI chrome for admins | Verified from Zoom's deployment documentation |
| **JetBrains Toolbox** | A wizard EXE; the Toolbox **application** is then the downloader for every IDE | Wizard, then the product's own designed surface does the real work | Verified from JetBrains' installation docs |
| **Arc** | Unknown. Published sources are marketing and the Microsoft Store listing; no teardown found | — | **Not verified. Do not plan against it.** |

**The pattern worth taking.** Every product that has a genuinely designed setup
does the same thing: **a small signed program with its own UI downloads the
real payload and installs it**. Firefox, Steam, Spotify and JetBrains Toolbox
differ only in what draws the small program's window. Nobody achieves it by
bending a toolkit's chrome.

---

## 3. `electron-builder`'s own options

### 3.1 `nsis` — how far the stock chrome bends

**Verified** ([electron-builder NSIS](https://www.electron.build/docs/nsis/)).
`oneClick: true` (the default) is a progress window with no questions;
`oneClick: false` is an assisted wizard. Customisation is by macros in
`build/installer.nsh` — `customHeader`, `preInit`, `customInit`,
`customInstall`, `customWelcomePage`, `customPageAfterChangeDir`,
`customUnInstall` — or, for a full replacement, the `script` option, which
*"allows you to provide completely different NSIS script"* (default
`build/installer.nsi`).

So a *fully* custom NSIS installer is possible: it is the Firefox shape, and it
means owning `installer.nsi` outright plus a browser-control plugin. What is
**not** possible is drawing our design with `nsDialogs`: those are Win32
controls, not a rendering engine.

### 3.2 `nsis-web` — the built-in downloading installer

**Verified**
([NsisWebOptions](https://www.electron.build/docs/api/app-builder-lib.interface.nsisweboptions/)).
`target: 'nsis-web'` produces a small installer that *"automatically detects OS
architecture and downloads corresponding package file"*. `appPackageUrl` is
*"the application package download URL. Optional — by default computed using
publish configuration"*; a version-independent URL works because the request
carries a custom `X-Arch` header. When the download fails the user may supply
the package locally, or pass `--package-file=path_to_file`.

This proves the **mechanism** we want is already in the tool. It does not give
us the **UI** we want: `nsis-web` is stock NSIS chrome with a download step.
Note also that `disableWebInstaller` defaults to `true` from electron-builder
v27 (`_research/ext-t3-updater.md:607`), so this path is being discouraged
upstream — another reason to own the bootstrapper rather than lean on it.

### 3.3 `squirrel.windows` — ruled out already

Deprecated, and **not supported by `electron-updater`'s auto-update**
(`_research/ext-t3-updater.md:584-586`). Its only UI is the loading GIF of §1.
It cannot be the payload installer here.

### 3.4 `msi` / WiX

Available, and the only route to a Burn managed bootstrapper application. It
buys enterprise deployment and costs a second UI stack in .NET that shares
nothing with `packages/ui`. Against `PLATFORM.md:144-145` — every UI element
comes from `packages/ui` — a WPF front end is the worst of the five shapes for
this product, however respectable it is elsewhere.

### 3.5 The decisive fact: a bootstrapper running the package silently is what `electron-updater` already does

This is the finding that makes the whole design safe, and it is verified from
electron-updater's own source.

**Verified** ([`NsisUpdater.ts`](https://github.com/electron-userland/electron-builder/blob/master/packages/electron-updater/src/NsisUpdater.ts)).
When `electron-updater` installs a Windows update it spawns the downloaded NSIS
package with:

```
--updated                       always
/S                              when isSilent
--force-run                     when isForceRunAfter
/D=<path>                       when a custom installDirectory is set
--package-file=<path>           when a web-installer package file exists
```

and it verifies the package's Authenticode signature against the
`publisherName` read from `app-update.yml` before running it — skipping
verification with a deprecation warning when `publisherName` is absent, which
**v28 will treat as a failure**.

**Therefore:** a bootstrapper of ours that runs the same package with `/S` is
issuing the same command the updater issues on every subsequent update, on the
same file, for the life of the product. There is no second install path to keep
working and no divergence to test. `app-update.yml` is written **into** the
package by `electron-builder` and lands in `resources/` whatever launched the
installer; the install layout, the HKCU uninstall entry, the shortcuts, the
PATH entry and the `WM_SETTINGCHANGE` broadcast that plan 10 Design **a**
specifies are all NSIS sections, and `/S` runs them.

**Two rules the bootstrapper must respect**, both verified:

- `/D=` *"must be the last parameter used in the command line and must not
  contain any quotes, even if the path contains spaces"*, and only absolute
  paths are supported ([NSIS Chapter 3](https://nsis.sourceforge.io/Docs/Chapter3.html)).
- Under `/S` the installer does **not** launch the app — `runAfterFinish` is
  bypassed and `--force-run` is what re-enables it. The bootstrapper should
  launch the installed client itself rather than pass `--force-run`, so that it
  controls the moment its own window gives way.

---

## 4. Velopack

**Verified** ([Velopack — Installers](https://docs.velopack.io/packaging/installer),
[Setup.exe reference](https://docs.velopack.io/reference/cli/content/setup-windows)).
Velopack is Squirrel's modern successor and it is explicit that a custom UI is
not on offer: *"Velopack takes a relatively light-touch when it comes to
installers, so there is not a lot of customisation available like you would
find in other installation frameworks."* Its `Setup.exe` *"will not show any
questions / wizards to the user"*; the only knob is `--splashImage {path}`
(JPEG, PNG or animated GIF), drawn with a progress bar over it. For more, it
points at its **MSI** output (WiX 5) with welcome, readme, licence and
conclusion pages — MSI chrome, not ours. A wizard installer is a
[standing open issue](https://github.com/velopack/velopack/issues/30).

Velopack is therefore the shape-1 answer, and it is out. It is worth recording
only because it is the framework most often recommended for exactly this
problem and it does not solve it.

---

## 5. A WebView2 bootstrapper against an Electron one

### 5.1 Sizes

| Thing | Size | Source |
| --- | --- | --- |
| Electron app, packaged | 80–150 MB installer, 150–300 MB resident | Multiple 2026 comparisons |
| Tauri app, packaged | Under 600 KB minimal; typically 3–15 MB; one reported like-for-like pair was **85 MB Electron against 2.5 MB Tauri** | Same |
| WebView2 Runtime Bootstrapper | *"a tiny (approximately 2 MB) installer"* that fetches the Evergreen Runtime | Microsoft |
| WebView2 Fixed Version binaries | *"over 250 MB"* | Microsoft |
| **`apps/inference/shell/ui/dist` as built in this repository** | **213 KB** — `index.html` plus one JS and one CSS asset, React and `@hearthscale/ui` included | Measured, 2026-09-06 |
| `packages/ui/dist/fonts` | 384 KB | Measured, 2026-09-06 |

**Read that fourth row twice.** The entire design system, React, and a working
product surface compile to 213 KB in this repository today. The weight of a
bootstrapper is therefore almost entirely its host process, not our UI.

### 5.2 WebView2 availability

**Verified** ([Distribute your app and the WebView2 Runtime](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution)).
*"The Evergreen WebView2 Runtime will be included as part of the Windows 11
operating system"* and *"the vast majority of Windows 10 devices have the
WebView2 Runtime installed already"*, with a small remainder that does not.
Microsoft's guidance is to detect it — the `pv` value under
`HKLM\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}`
or the `HKCU` equivalent — and, if missing, run the 2 MB bootstrapper with
`MicrosoftEdgeWebview2Setup.exe /silent /install`.

This is the one real hazard of a WebView2 bootstrapper: **the machine that has
no WebView2 is exactly the machine that must see our first screen.** The
answer is the same one Microsoft gives — detect, and install the runtime
silently first, which adds one short unstyled moment on a small minority of
Windows 10 machines. It is not a fallback design; it is a prerequisite check
with one outcome.

### 5.3 Tauri, and why it is not a new dependency here

**Verified in the repository.** `apps/inference/shell` is already a Tauri 2
application: `Cargo.toml:11` (`tauri = { version = "2", … }`), `:17`
(`tauri-build = "2"`), rendering `apps/inference/shell/ui`, whose
`package.json:12` depends on `@hearthscale/ui` at `workspace:*` and whose
`src/App.tsx` imports `Button`, `Card`, `HearthPulse`, `Modal`, `ListRow` and
the rest straight from it. `tauri.conf.json:18` even carries our
`additionalBrowserArgs`. Its `bundle.active` is `false` (`:26`) because nothing
packages it yet, and plan 10 Design **a** already adds a Rust build leg per
platform for it and signs its output.

So a Tauri bootstrapper is **a second binary of a kind this project already
builds, signs and ships**, rendering the same package the product renders, in
the same workspace as `hearthd`. Against `AGENTS.md`'s *"lean on the
dependencies already in the project"*, nothing else comes close.

**Two Tauri caveats, verified.** Tauri's bundler emits NSIS or MSI installers,
and *"the executable can be found in `target/release/` if you run `tauri build`,
however this .exe is typically not shippable as-is"* — it works only where
WebView2 and the Visual C++ runtime are present
([tauri discussion 3048](https://github.com/tauri-apps/tauri/discussions/3048)).
The C++ runtime part is solvable: `-C target-feature=+crt-static` in
`.cargo/config.toml` statically links the CRT for the MSVC target, at the cost
of statically linking the Universal CRT too
([Rust forum](https://users.rust-lang.org/t/windows-binaries-vcruntime140-dll-not-found-unless-crt-static/94517),
[`static_vcruntime`](https://docs.rs/static_vcruntime/latest/static_vcruntime/)),
and Tauri links `WebView2LoaderStatic.lib` on the MSVC toolchain. **Inferred:**
a single-file Tauri bootstrapper of 4–8 MB is achievable, and proving it is a
one-afternoon experiment that must happen before the shape is committed to.

### 5.4 An Electron program as the installer

An Electron bootstrapper renders `packages/ui` with zero adaptation and is the
same runtime the client uses. It costs 80–150 MB **before it has downloaded
anything**, which means the user waits through an unstyled browser download of
roughly the size of the product in order to see a styled screen about
downloading the product. It defeats the purpose of the exercise. Recorded and
rejected.

---

## 6. macOS

**The convention is the DMG, and the convention is strong.** Drag-to-
Applications supports a custom background image, a licence screen and window
geometry; the whole ceremony is the user moving one icon. The update payload is
a signed ZIP, because Squirrel.Mac cannot read a DMG — plan 10 Design **i**
already decides `mac.target: ['dmg', 'zip']` for that reason, and
`_research/ext-t3-updater.md:314` records the same trap in T3's tree.

**A custom macOS installer is possible and expensive.** It would be a small
`.app` delivered inside a DMG, which downloads the real `.app` into
`/Applications`. That downloader is itself a distributed application, so it
needs its own Developer ID signature, its own notarisation and its own
stapling, and any embedded helper inside it must be signed too or notarisation
fails ([Revenera on notarisation](https://www.revenera.com/blog/software-installation/apples-application-notarization-for-macos/)).
It doubles the macOS signing surface for a platform this project cannot yet
verify on at all (`OPEN-QUESTIONS.md`, Q103 — "Which Mac and which Linux machine
is everything verified on, and is the Apple membership current?").

**A `.pkg` cannot be restyled.** `Installer.app` owns the chrome; a
`Distribution` XML plus an `InstallerPlugin` bundle can add a *pane*, not
replace the window, and Apple publishes no supported guidance for bundling
such plugins through `productbuild`
([Apple Developer Forums thread 784818](https://developer.apple.com/forums/thread/784818),
[Scripting OS X on Distribution files](https://scriptingosx.com/2020/12/platform-support-in-macos-installer-packages-pkg/)).
`.pkg` also needs the separate Developer ID **Installer** certificate. It buys
MDM deployment, which is not a launch requirement.

**Inferred:** on macOS the styled surface belongs entirely inside the client.
The DMG is 15 seconds of a user's life and it is the 15 seconds every Mac user
already knows.

## 7. Linux

**There is nothing to attach an installer to.** Plan 10 Design **j** ships one
AppImage: one file, no package manager, no install step. The first styled thing
a Linux user can possibly see is the client's own first window. Whatever else
is decided, Linux is client-side onboarding — the only question is whether the
first two screens the Windows bootstrapper shows are duplicated there, which is
a design question for the flow, not a packaging one.

## 8. Signing a bootstrapper, and what SmartScreen does with two files

**Verified** ([Microsoft — SmartScreen reputation for Windows app developers](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation)).
SmartScreen weighs two signals: **publisher reputation** (the signing
certificate) and **file-hash reputation** (this exact binary). *"Even when
signed, a newly created binary could still show a SmartScreen warning until its
hash or publisher certificate accumulates sufficient evidence of positive
reputation"*, and *"reputation cannot transfer from previous versions unless
both were signed using the same publisher identity"*. EV no longer bypasses
anything: *"Paying a premium for EV solely to avoid SmartScreen warnings is no
longer justified."* Microsoft's own recommended non-Store route is Artifact
Signing, formerly Trusted Signing, *"starts at $9.99/month"* — which is what
plan 10 Design **i** already buys.

**The consequence is an argument in favour of a bootstrapper, not against it.**
Today the file a browser downloads is a versioned NSIS package: a **new hash on
every release**, so file-hash reputation restarts every time and only the
certificate's reputation carries over. A bootstrapper that resolves the release
at run time is **version-independent**: one file, one hash, rebuilt only when
the bootstrapper itself changes. Every download in the product's life
accumulates on that one hash. **Inferred, but it follows directly from the two
rules Microsoft states.**

The payload is then never downloaded by a browser, so it never carries the
Mark-of-the-Web that triggers the SmartScreen check at all — while remaining
signed, because Windows 11's Smart App Control *"will block execution of
unsigned files"* regardless of origin, and because `electron-updater` verifies
its Authenticode signature on every update anyway (§3.5).

**What must be signed:** the bootstrapper, the NSIS package, and everything
plan 10 Design **i** already enumerates. One more `.exe` in the `afterPack`
signing pass and one more line in the §15 rule 13 signed-set checklist.

---

## A design for Hearthscale

### The three shapes, priced

**(a) A small WebView2 bootstrapper.** A signed ~5 MB `.exe` that opens our
design within a second of the double-click, downloads the NSIS package while
the user reads and answers, runs it with `/S`, launches the installed client
and exits.

**(b) The client as its own installer.** The browser downloads the whole
Electron app; it starts; it installs itself. The longest, least explained part
of the experience — a 150 MB download — happens inside a browser's download
shelf with no surface of ours anywhere. It gets the ordering exactly backwards:
it makes the user wait *before* the product can speak, which is the problem the
decision exists to solve. **Rejected.**

**(c) NSIS with a custom-drawn UI.** In its honest form this is the Firefox
shape: own `installer.nsi`, plus a browser-control plugin, plus a hand-written
NSIS↔JavaScript bridge. It is one artefact instead of two, and it is the only
option with no second toolchain. Against it: we would own an NSIS script of
real size, the maintained WebView2 plugins for NSIS are third-party and thin
next to Mozilla's in-tree one, and the payload installer is *also* NSIS — two
NSIS scripts, one of them exotic, against one Tauri crate in a workspace we
already build. **Second choice, and a real one if the Tauri single-file
experiment in §5.3 fails.**

### The download sizes

| Artefact | Size | Basis |
| --- | --- | --- |
| `Hearthscale-Setup-x64.exe` — the bootstrapper | **~4–8 MB**, one hash for the life of the release series | §5.1 and §5.3; measured only after the first build |
| The NSIS package it fetches | **~150 MB, inferred** — an Electron payload of roughly 120 MB plus llama.cpp Vulkan 35 MB and `sd-cli` Vulkan 39 MB (plan 10 Design **a**), plus `hearthd`, the dashboard, `packages/ui/dist` and the bundled apps, under LZMA | Plan 10's own figures; the true number arrives with 10-4's first build |
| WebView2 Runtime, when absent | 2 MB bootstrapper, then Microsoft's own silent install | §5.2 |

At 50 Mbit/s the payload takes about 25 seconds; at 10 Mbit/s, about two
minutes. **That is the window the onboarding steps fill, and it is why the
first screen must never be a bare progress bar.**

### What the user sees, second by second

```
t-0        the landing page's Download button
           -> Hearthscale-Setup-x64.exe, ~5 MB, done before the page scrolls

t+0        double click. SmartScreen may appear; it reads Simon's name,
           because the file is signed (§8). This is the only OS chrome
           in the whole flow.

t+1s       our window. No title-bar wizard, no grey MUI2 panel: the mark,
           the type scale and the colourway of the product. The payload
           download has already started; it is a thin line, never the subject.

t+1s...    the steps that need nothing installed:
             - what Hearthscale is, in Simon's words
             - where it installs, with the data root named
             - the elevated sandbox step (Windows only) — the one UAC
               prompt, asked where a user expects an installer to ask
             - what runs without asking: one sentence, setting nothing

t+25s...2m payload complete. sha512 checked against latest.yml.
           "Installing" — the NSIS package runs with /S. A few seconds.

t+~30s     the bootstrapper starts the installed client and holds its own
           window until the client's first window is up, so the desktop
           is never bare. Then it exits.

t+~32s     the client's first window is onboarding, continuing the same
           flow in the same design:
             - the account step, with Skip and one benefit sentence
             - the model bundle, over plan 01's hardware survey
             - Ash, installed from the marketplace by the user's own press
             - Ash's enable card
           These four cannot happen earlier: each needs a running platform,
           a running hearthd, or both.
```

### How state hands over: it does not

**The design's most important property is that there is nothing to hand over.**
`12-onboarding.md:177` (C2) already requires that every step *"asks the product
what is true — the sandbox status, the level, the account, the installed apps
— rather than remembering that the user pressed something"*, and that the only
thing written is that the first run has been seen. Apply that across the
boundary and the bootstrapper writes nothing at all: the client's flow opens at
the first step whose live state is not yet true, and the sandbox step it
already reads as done because `sandboxSetup()` is idempotent and its status is
readable through `GET /hello` (`12-onboarding.md:122-130`).

No handover file, no step index, no format to migrate, and a machine that loses
power mid-install resumes correctly because nothing was remembered. The
bootstrapper passes the installed client a single argument on the launch it
performs, and that argument is a hint for the window it opens, never a fact
about the user.

**The one honest gap.** A user who *skips* the sandbox step inside the
bootstrapper will meet it once more in the client, because live state cannot
tell "declined" from "not yet done". Either the flow accepts one repeat, or the
single "first run seen" fact grows a second field. That is a design decision,
not a technical one, and it is an open question below rather than something
invented here.

### How auto-update coexists

It is untouched, and §3.5 is the reason. The bootstrapper exists for the first
install only. Every update afterwards is `electron-updater` downloading the
same NSIS package from the same `latest.yml` and running it with the same
flags — plan 10's Design **f** and **g**, its drain, its title-bar mark and its
General page all stand exactly as written. `app-update.yml` with an explicit
`publisherName` is written into the package by `electron-builder` and does not
care who ran it.

**One change to plan 10's asset-name contract** (`10-…:599-610`). Today the
stable unversioned name is the NSIS package. It becomes the bootstrapper, and
the package keeps only its versioned name — the name `latest.yml` already
records:

```
releases/latest/download/Hearthscale-Setup-x64.exe        the bootstrapper (unversioned)
releases/download/v<version>/Hearthscale-<version>-x64.exe  the NSIS package (versioned)
releases/latest/download/latest.yml                        what the bootstrapper reads
```

**The bootstrapper resolves and verifies its payload exactly as the updater
does**: read `latest.yml`, take the file name, size and `sha512`, download,
check the hash, run it. No second manifest format, no second signature scheme,
and one origin for both paths — which answers the objection at
`10-…:352` that a bespoke installer *"costs its own payload host, its own
signature check and its own update protocol"*. With `latest.yml` it costs none
of the three.

### The same design on macOS and Linux

Not with a bootstrapper, and the reason is per platform rather than a
compromise:

- **macOS.** The DMG stays. A downloader `.app` doubles the notarisation
  surface (§6) on the platform this project cannot verify on yet. The user
  drags one icon; the first Hearthscale-drawn pixel is the client's first
  window, and the whole flow runs there.
- **Linux.** There is no install step to decorate (§7). The AppImage's first
  run is the flow.

The consequence for Simon's design pass: the flow's steps must be **ordered so
that the first two or three are the ones the Windows bootstrapper shows**, and
so that the same steps read correctly when the client draws them itself. One
step list, two entry points, no branching copy. The steps that need a running
platform sit after that boundary on every platform anyway, so the split falls
out of the product rather than out of the packaging.

### What it costs to build

Against plan 10 slice 4 as written, the additions are:

- one Rust crate, `apps/installer` — a Tauri window, an HTTP download with
  progress, a sha512 check, `ShellExecute` of the package with `/S` and `/D=`,
  a WebView2 presence check, and the launch of the installed client;
- one small React app beside it, reusing `apps/inference/shell/ui`'s exact
  build shape (Vite, `@hearthscale/ui`, 213 KB output);
- one more signing target in the release workflow and one more line in the
  signed-set checklist;
- one changed row in the asset-name contract, and `apps/landing/src/download.ts`
  pointing Windows at the bootstrapper;
- the `+crt-static` experiment of §5.3, **before** any of the above.

Everything else in slice 4 — the `build` block, `extraResources`, `asarUnpack`,
`node-linker=hoisted`, the tray, the drain — is unchanged, because the package
it produces is unchanged.

---

## Recommendation for Hearthscale

1. **Take shape (a): a Tauri bootstrapper on Windows.** It renders
   `packages/ui` as written, at a size that reaches the user's screen in about
   a second, and it restores `PLATFORM.md:144-145` and `:266` rather than
   fighting them. The measurement in §5.3 is of `apps/inference/shell`, which
   stays on Tauri (Q127, 2026-09-06), so the bootstrapper is a second binary of
   a toolchain the release already builds and signs — the "already in the tree"
   argument stands beside the size and the rendering. Shape (c) renders
   `packages/ui` too, at the cost §5 prices.

2. **Keep the NSIS package exactly as plan 10 Design a specifies, and run it
   with `/S`.** This is not a workaround: it is the identical command
   `electron-updater` issues for every update for the rest of the product's
   life (§3.5). One install path, verified once, exercised on every release.

3. **Resolve the payload from `latest.yml`, and check its `sha512`.** One
   origin, one manifest and one integrity check shared with the updater. This
   removes the three costs plan 10 named when it struck the bespoke installer.

4. **Hand over nothing.** Every step reads live state, per `12-onboarding.md`
   C2, so the boundary between the bootstrapper and the client needs no file,
   no step index and no recovery code. Keep it that way even when it is
   tempting to pass one more thing across.

5. **Prove the single-file Tauri binary before committing.** Build
   `apps/inference/shell`'s executable with `+crt-static`, copy it alone to a
   clean Windows machine with no Visual C++ redistributable, and confirm it
   opens. If it does not, fall to shape (c) — Firefox's NSIS-plus-WebView2 —
   rather than to an Electron installer or to stock chrome.

6. **Detect WebView2 and install it silently when missing**, per Microsoft's
   own guidance (§5.2). One registry read, one 2 MB runtime bootstrapper, one
   short unstyled moment on a small minority of Windows 10 machines. It is a
   prerequisite, not a fallback.

7. **macOS keeps the DMG and Linux keeps the AppImage**, and both get the whole
   flow inside the client. Design the step list so its first steps work in
   either host, and no copy branches per platform.

8. **Expect the SmartScreen warning anyway, and let the bootstrapper be the one
   file that outgrows it.** Plan 10's Design **i** criterion — *"the publisher
   name is shown and correct"*, not *"no warning appears"* — still holds, and a
   version-independent bootstrapper is the fastest way to a hash SmartScreen
   trusts (§8).

---

## Open questions for Simon

**Answered 2026-09-06.** Items 1 and 2 became Q122 and Q123 and are decided:
**Q122** takes the recommendation — a signed Tauri bootstrapper, decided by the
`+crt-static` experiment that opens 10-6, with NSIS-plus-embedded-browser as the
named **second choice**; only one shape is ever built, so neither is a fallback
branch beside the other. **Q123** takes the recommendation too — DMG on macOS,
AppImage on Linux, with the client drawing the identical flow on first run.
Items 3 to 6 are settled inside plans 10 and 12 rather than by a question: the
step split, the repeated sandbox offer, the single download button and the
bootstrapper's one lifetime are all written there. The items stand below as the
survey's own reasoning, with their slice numbers corrected to plan 10's build
order.

1. **Which technology draws the bootstrapper: Tauri, or NSIS with an embedded
   browser?** Tauri is already in the tree, renders our design system unchanged
   and shares a workspace with `hearthd`; its risk is the single-file
   experiment of §5.3. NSIS-plus-WebView2 is Firefox's proven shape and one
   artefact instead of two; its cost is owning an `installer.nsi` and a
   hand-written bridge, in a plugin ecosystem far thinner than Mozilla's
   in-tree one. *Recommended:* Tauri, decided after the `+crt-static`
   experiment, with NSIS-plus-browser as the named second choice if it fails.
   *Blocks:* 10-6, and 12-1's step list.

2. **Do macOS and Linux get a custom installer too, or the platform convention
   with onboarding inside the client?** A macOS downloader `.app` needs its own
   Developer ID signature, its own notarisation and its own stapling, on a
   platform with no verification hardware yet (Q103); Linux's AppImage has no
   install step to decorate at all. *Recommended:* the convention on both —
   DMG drag-to-Applications, AppImage — with the identical flow drawn by the
   client. *Otherwise:* the macOS signing surface doubles and Linux still gets
   nothing. *Blocks:* 10-10, 10-12 and 12-1.

3. **Which steps live in the bootstrapper, and which wait for the client?**
   Four steps cannot move — the account, the model bundle, Ash's marketplace
   install and Ash's enable card each need a running platform or a running
   `hearthd`. Everything else is Simon's choice, and it decides how much of the
   download window has something to say. *Recommended:* welcome, the install
   location, the elevated sandbox step and the one sentence about what runs
   without asking. *Blocks:* 12-1.

4. **What happens when a user skips the elevated sandbox step inside the
   bootstrapper?** Live state cannot distinguish "declined" from "not done", so
   the client's flow will offer it once more. Either that repeat is accepted,
   or the single "first run seen" fact of C2 grows a second field and stops
   being a single fact. *Recommended:* accept the repeat, worded as an offer
   rather than a re-ask. *Blocks:* 12-1 and 12-2.

5. **Does the download page still offer the NSIS package directly, for anyone
   who cannot run the bootstrapper?** A second visible download is a second
   thing to explain and a second file whose hash never matures with SmartScreen;
   no download at all leaves an air-gapped or proxy-blocked machine with
   nothing. *Recommended:* one button, and `/docs/install/` names the versioned
   package for the rare case — documentation, not a second product surface.
   *Blocks:* 10-8's asset-name contract and plan 11's install page.

6. **Does the bootstrapper ever run again?** It could be the repair and the
   reinstall path, since it already resolves, verifies and installs the latest
   package. That is a second lifetime for a program otherwise used once per
   machine — and a second behaviour to design and verify. *Recommended:* no.
   First install only; repair is a reinstall over the top, which the NSIS
   package already handles. *Blocks:* nothing at launch; it decides whether the
   bootstrapper needs a name in the Start menu.

---

## Sources

* [electron-builder — NSIS](https://www.electron.build/docs/nsis/)
* [electron-builder — `NsisWebOptions`](https://www.electron.build/docs/api/app-builder-lib.interface.nsisweboptions/)
* [electron-builder — `NsisOptions`](https://www.electron.build/docs/api/app-builder-lib.interface.nsisoptions/)
* [electron-updater — `NsisUpdater.ts`](https://github.com/electron-userland/electron-builder/blob/master/packages/electron-updater/src/NsisUpdater.ts)
* [electron-builder — Auto Update](https://www.electron.build/docs/features/auto-update/)
* [NSIS — Chapter 3, installer command-line switches](https://nsis.sourceforge.io/Docs/Chapter3.html)
* [NSIS — Adding custom installer pages](https://nsis.sourceforge.io/Adding_custom_installer_pages)
* [Mozilla — Firefox stub installer GUI](https://firefox-source-docs.mozilla.org/browser/installer/windows/installer/StubGUI.html)
* [Squirrel.Windows — loading GIF](https://github.com/Squirrel/Squirrel.Windows/blob/master/docs/using/loading-gif.md)
* [Squirrel.Windows — install process](https://github.com/Squirrel/Squirrel.Windows/blob/master/docs/using/install-process.md)
* [Electron Forge — Squirrel.Windows maker](https://www.electronforge.io/config/makers/squirrel.windows)
* [Velopack — Installers](https://docs.velopack.io/packaging/installer)
* [Velopack — `Setup.exe` (Windows) reference](https://docs.velopack.io/reference/cli/content/setup-windows)
* [Velopack — "Support wizard installer on Windows" (issue 30)](https://github.com/velopack/velopack/issues/30)
* [Microsoft — Introducing Managed Bootstrapper Applications](https://devblogs.microsoft.com/setup/introducing-managed-bootstrapper-applications/)
* [WiX — Bootstrapper Applications](https://deepwiki.com/wixtoolset/wix/4.3-bootstrapper-applications)
* [WixWPFWizardBA](https://github.com/nickguletskii/WixWPFWizardBA)
* [Microsoft — Distribute your app and the WebView2 Runtime](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution)
* [Microsoft — SmartScreen reputation for Windows app developers](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation)
* [Azure — Artifact Signing (formerly Trusted Signing)](https://azure.microsoft.com/en-us/products/artifact-signing)
* [Tauri — Windows Installer](https://v2.tauri.app/distribute/windows-installer/)
* [Tauri — "Is it possible to create a standalone binary?" (discussion 3048)](https://github.com/tauri-apps/tauri/discussions/3048)
* [Rust users forum — VCRUNTIME140.DLL and `+crt-static`](https://users.rust-lang.org/t/windows-binaries-vcruntime140-dll-not-found-unless-crt-static/94517)
* [`static_vcruntime`](https://docs.rs/static_vcruntime/latest/static_vcruntime/)
* [Notion — Deploy Notion for Windows](https://www.notion.com/help/deploy-notion-for-windows)
* [JetBrains — Toolbox App installation](https://www.jetbrains.com/help/toolbox-app/installation.html)
* [Zoom — Desktop Client silent install](https://silentinstallhq.com/zoom-desktop-client-silent-install-how-to-guide/)
* [Spotify installer payload teardown](https://blog.haqsecurity.com/2025/07/unearthing-real-deal-how-we-found.html)
* [Apple Developer Forums — bundling an installer plugin with `productbuild`](https://developer.apple.com/forums/thread/784818)
* [Scripting OS X — Platform support in macOS installer packages](https://scriptingosx.com/2020/12/platform-support-in-macos-installer-packages-pkg/)
* [Revenera — Apple's application notarization for macOS](https://www.revenera.com/blog/software-installation/apples-application-notarization-for-macos/)

## Local sources read

* `docs/archive/PLATFORM.md` — §2 rule 13 (`:144-145`), §3.5 (`:258`, `:266`, `:271`)
* `docs/launch/10-distribution-updates-performance.md` — Design **a**
  (`:326-476`), the feed (`:570-611`), the install sequence (`:730-805`),
  signing (`:876-961`), Linux (`:962-1000`), slices 4, 5, 7, 9, 10
  (`:1483-1673`)
* `docs/launch/12-onboarding.md` — the whole file; C2 (`:177`), C4 (`:189`),
  C7 (`:203`), open question 2
* `docs/launch/OPEN-QUESTIONS.md` — Q103 (`:40`), Q117 (`:363`)
* `docs/launch/_research/ext-t3-updater.md` — §9 (Squirrel.Windows and
  `disableWebInstaller`, `:584-607`), macOS DMG plus ZIP (`:314`), one channel
  (`:682`)
* `apps/inference/shell/Cargo.toml` (`:11`, `:17`),
  `apps/inference/shell/tauri.conf.json` (`:18`, `:26`),
  `apps/inference/shell/ui/package.json` (`:12`),
  `apps/inference/shell/ui/src/App.tsx`
* `apps/inference/shell/ui/dist/` — measured at 213 KB, 2026-09-06
* `packages/ui/package.json` (`:13`, `:20`), `packages/ui/dist/fonts` —
  measured at 384 KB, 2026-09-06
* `apps/desktop/src/main/index.ts` (`:67-68`, `:147-149`),
  `packages/platform/src/paths.ts` (`:9-23`)
