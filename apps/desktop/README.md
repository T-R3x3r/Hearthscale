# @hearthscale/desktop — the desktop client

The primary product surface: an Electron app. Its main process attaches to a
running platform daemon through the discovery file (`hearthp.json` plus an
`instanceId` check on `GET /hello`), otherwise spawns `hearthp serve` (the
release build of `apps/platform` in a development run, `resources/hearthp`
once installed) and supervises it (`src/main/daemon.ts`): a crash shows a bar in
the window, and only a person's Restart starts the child again. The window holds one
attachment, registered by main with the bootstrap token from the keychain;
the renderer is a client of the session API over an IPC transport, so the
attachment token and the window's one event stream never reach a renderer.

It reaches models only through the platform daemon; its one call to the
inference Server is the health probe on the Server's loopback port
(`src/main/server-app.ts`). It never runs models itself.

General's **Start Server automatically** defaults on and persists in
`shared/server-startup.json`. `ServerApp` passes it to its owned shell at launch
and over the ownership pipe when it changes. Off leaves inference stopped after
shutdown or desktop relaunch; the ladder's Server rung still opens the
dashboard with its Start Server action. Independent Server processes retain their own lifetime.
`ServerApp` starts before the daemon and keeps probing the engine's port;
its one state (`starting`, `running`, `attached`, `older`, `conflict`,
`stopped`) reaches the renderer on every change.

## Layout

```
bin/                    the installed `hearthscale` command, which runs
                        `resources/hearthp/hearthp`, and `hearthd`, which
                        runs the Server's `resources/inference/hearthd`
linux/                  the AppArmor profile of the Linux builds and the
                        Debian package's install and removal scripts
nsis/                   the Windows installer script and the macOS
                        entitlements
scripts/after-pack.mjs  the packaging pass that signs a macOS build
src/
  main/                 Electron main process: the daemon supervisor, the
                        Server supervisor, the updater, the views' origins,
                        network and device permissions (permissions.ts),
                        the devices the person picks for the views
                        (devices.ts), the apps' web pages, the usage
                        events, this device's sensors and actions
                        (sensors.ts), the apps' notes over other programs
                        (overlays.ts), the windows of the apps' views over
                        other programs and at the tray icon
                        (view-windows.ts), when both stay out of sight
                        (cover.ts), the apps' triggers (triggers.ts)
                        and the native helper that holds the system's
                        hooks for them and sends the keys of the apps'
                        actions (helper.ts, `apps/helper`), the
                        windows of the Servers on other devices this
                        device manages (server-windows.ts: their own
                        session, whose `hs-server://` requests go to the
                        platform's relay of a Server's management routes;
                        a window closes when its Server leaves the
                        managed list, and every one closes first at quit);
                        windows, IPC
    platform/           everything that differs per OS, one module per OS
                        behind one interface: the product's folder, the
                        programs' names, the caption, a child's process
                        tree, a folder's icon, the system's release, the
                        senses, the start at sign-in, the reach into
                        other programs (on Linux, X11 through koffi, and on
                        Wayland the helper's keys and both selections), and
                        the person's default terminal app opened on a
                        folder for a program, which Settings, Model API
                        starts the coding tools in with the program and
                        arguments the platform's launch names (terminal.ts:
                        on Windows a new console of PowerShell with the
                        person's environment read fresh, which Windows hands
                        to the default terminal app; on Linux the terminal
                        `xdg-terminal-exec`, `x-terminal-emulator` or the
                        desktop session names, with every value an argument
                        of `sh` and, under an AppImage, none of the image's
                        folders and variables)
      platform.ts         the interface every OS module implements
      index.ts            the module of the OS the client runs on
      windows/ macos/ linux/
  preload/              what the renderer may reach: the window's, the web
                        pages', the notes' (overlay.ts) and the Server
                        windows' (server.ts)
  renderer/             the product UI (React, @hearthscale/ui components),
                        the page of an app's note (overlay.html), and the
                        page of a Server on another device (server.html,
                        the dashboard of `@hearthscale/inference-ui`)
  shared/               appearance, themes, keybindings and commands, used
                        by main, the preloads and the renderer
```

## The shell

`src/renderer/src/shell/Shell.tsx` only composes the window. It calls the
state hooks beside it in a fixed order, each taking what the hooks before
it return, and hands their results to the parts through `ShellContext`
(`context.ts`), one part per hook:

```
platform.ts      the daemon's data and readers; usePlatformStream reads the
                 event stream and the first catalogue
telemetry.ts     the window's side of the usage events: what the event
                 stream reports, and the rules the person's own acts
                 share where they are recorded
workspace/       the tiles: the split tree, its tabs and rules (model.ts);
                 the window's workspace, kept in localStorage and reported
                 to the platform (useWorkspace.ts); what each tab draws
                 (surfaces.tsx, WorkspaceView.tsx); which surfaces are
                 discarded (lifecycle.ts); the state views keep for their
                 next load (widgetState.ts)
sessions.tsx     the app and conversation on screen, the helpers of its
                 family, the rail's apps in their order, and what opens an
                 app, a conversation or a new one
memory.ts        each conversation's draft, shelf and model, kept through
                 records.ts
pages.ts         Settings, the documentation, the Marketplace and the
                 account, each one tab of the workspace
account/         the account page: the link and the account's devices,
                 each with the programs it holds, read with the link
                 (directory.ts) so that a link that ended reads as not
                 linked at once
settings/        Settings in a tab: the navigation and its search, one file
                 per fixed page under pages/, and each app's page
docs/            the documentation in a tab, read from the copy the client
                 carries; map.json names the page each settings page links
                 to
market/          the Marketplace in a tab
sensors.ts       the window's part of the sensors: the device's report,
                 the requests the platform sends it, the microphone, the
                 camera, the sound the device plays and the pictures of a
                 window (captures.ts), and what runs now for the
                 rail's rung, Settings and the tray, whose mark carries a
                 red dot (`resources/tray-sensing.*`) while an app captures
                 or acts
viewWindows.tsx  the apps' views in windows of their own, over other
                 programs as the platform asks and at the tray icon as the
                 tray's menu opens them: this page opens each window and
                 draws the view's frame into it through a portal, so the
                 view is framed and bridged as in a tab
triggers.ts      the apps' triggers, handed to the main process to register
                 and read again as the apps change, with the triggers it
                 could not register and why for each app's settings page
panels.tsx       what opens in tabs and how it reaches the platform: the
                 person's browser and links, the surfaces apps place in a
                 tab, the web pages and the surface executor, views, and
                 the live terminals of terminal slots
view-extensions.ts  the window's side of the views' `hearthscale/*`
                 extensions: each view's own client under `/view/<instance>`,
                 the picker, the system's file icons, the surfaces,
                 conversations and files a view opens, the rooms, and the
                 notifications it hears
rooms.tsx        the sheet the person gives a room's ticket in, the one
                 way a ticket reaches the platform, from a view or from a
                 `hearthscale://join` link
paths.ts         paths on the platform's machine as the window compares them
chat.ts          the chat source, the window's view chips, the greeting
composer.ts      each chat's model picker, its model's load, and the level
                 change with its refusal
asks.tsx         where a request shows: docked on every tile in front that
                 shows its conversation, in its app's page slots, floating
                 over its app's tile, or over the workspace; a form's
                 answer, its own files and the previews of its resources
appChat.tsx      the shell's chat of one conversation, in an app's own tab
                 or a slot
web.tsx          an app's web pages on the app's partition: a web surface,
                 and the page of a view's tab, registered for the
                 commands of the app's tools
transcriptViews.tsx  the owner of each view that renders a tool result:
                 its frame moves between its place under the result, a
                 tab of its own and a modal over its tile with
                 `moveBefore`, which keeps its document
slots.tsx        a view surface that fills its tab, the chat, composer,
                 cards or live terminal the shell draws in the slots the
                 view reserves, and the tab's web page the view drives;
                 the view's messages go to its chat slot
modals.tsx       the modal over a tab: a view of the tab's app, the view a
                 settings button's result names, or a result's view of the
                 tab's transcript; while it shows, the tab's requests float
                 above it
slotShells.ts    the shells of each tab's terminal slots, which end with
                 the tab
commands.tsx     key chips, bound keys, guest keys, hearthscale:// links
                 from the system, a reply or a view
menus.tsx        the tile menu, an app's rail plate menu (its quick
                 actions, App settings), the places a file may open in
frame.ts         the Settings navigation's fold and the drag flags
Side.tsx         the side column: the rail, the enabled apps that place a
                 surface in it
InnerWindow.tsx  the inner window: the notices, the floating requests, the
                 workspace
rail/ladder.tsx  the rungs of the system ladder, the update's among them
chrome/          the caption symbols and the launcher page
onboarding/      the walkthrough on screen (walk.tsx) and its sequences
                 (Onboarding.tsx)
```

- The top lane row is the window's title row: the rail's top zone and the
  lanes of the tiles at the top drag the window, and the top-right lane
  leaves the system's caption buttons free. `CAPTION_HEIGHT` in
  `src/main/index.ts` equals `--h-lane`; a change of one is a change of
  both.
- `useMemory` and `useWorkspace` set state while `Shell` renders (a
  conversation's recalled record, the app tab met last); they stay hooks
  `Shell` calls, so the update runs in its own render.
- The tile menu, the ticket sheet, the rail menu, the open-with menu, the
  quit sheet and the walkthrough are the frame's last children, in that
  order, which decides which is on top.
- A view's slot is anchored by its insets in the shell's own layout, so it
  follows a tile's resize in the same frame; a change the page makes to
  its own layout trails by one frame, until its next report.
- A terminal slot draws `LiveTerminal` of `@hearthscale/ui` with the
  window's authority, in a folder inside one the person gave the view's
  app; the person's keys reach the shell from the window and never pass
  through the view.
- An app with an agent and no rail surface has no tab of its own on the
  rail; a conversation of it that a notification, a run or a link opens
  shows in its own tab as the shell's chat alone. The shell keeps no list
  of conversations: an app's view lists its own.

## The resources tree

Everything the client reads from disk that is not its own build lives in one
tree: the platform's folder (`hearthp`, the JS host, esbuild, the Windows
sandbox helper, the kit every view loads and the MCP SDK the connectors
import), the colourways, the fonts, the icons, the inference programs and
the documentation Help reads. `RESOURCES` in `src/main/index.ts` is
`process.resourcesPath` in an installed tree and `apps/desktop/resources`
otherwise. Two other paths branch: a development run starts
`apps/platform/target/release/hearthp`, where cargo wrote it, and reads
the documentation from `apps/landing/dist/docs`, where the site's build
wrote it. The views'
sandbox proxy pages come from the design system's build into the main
build, as `out/main/view-host`.

```
pnpm --filter @hearthscale/desktop dev      a development run, from a fresh clone
node tools/release/stage-resources.mjs      add the platform and the inference programs to it
pnpm --filter @hearthscale/desktop package  the Windows installer, the whole list
```

`dev` fetches the Electron binary when it is missing (Electron 43 fetches it
on first use, which electron-vite never triggers), builds the design system
and the app UI kit, then the platform with `cargo build --release`, whose
build script copies the kit beside `hearthp`. Without the inference programs
a development run attaches to a Server already answering on port 7283. The
staging script copies the platform's files and `hearthd` and
`Hearthscale Server.exe` out of the Cargo target directories, the MCP SDK
with its dependencies out of `node_modules`. Only the icons, the colourways,
the fonts and the notices are committed.
`package` runs the release job's own step list and writes the installer to
`build-output/` at the repository root, as the release job does.
The platform reads the Marketplace's catalogue strictly, so a release whose
client reads a field the api adds to the catalogue, such as `downloads`,
ships after the deploy of that api.

A version with a pre-release part, whatever the part is named (1.3.0-beta.1,
0.2.0-rc.6), is published as a pre-release. Stable, in General, reads the
feed's latest release. Beta reads the release or pre-release the feed
published last, from the feed's list of releases, and takes it when it is
newer than the version running; its updates carry no release notes.

A release reaches every install at once, unless the release workflow is
dispatched by hand with a share below 100: the release job then writes
`stagingPercentage` into the update files before it publishes, and the
update reaches that share of the installs. `node tools/release/rollout.mjs
<tag> <percent>` raises the share of the published release; 100 opens it to
every install.

Help reads the documentation of its own version, which the client carries:
the Markdown twins, the manifest and the pictures of the site's build
under `docs/` in its resources, served as `hs-docs://copy/docs/`. A
development run reads them where the site's build writes them, so it
shows Help after `pnpm --filter @hearthscale/landing build`. The links of
the documentation name https://hearthscale.com.

## Guests

Main's `will-attach-webview` sets every `<webview>` guest's preferences
itself and admits one kind: an app's web page, on the app's partition
`persist:web-<id>` at a web address, with no guest preload of its own; it
refuses every other request. An app shows the view or web page it places
in the rail or a tab; views are frames of the window's own document, not
guests.

## Apps' web pages

An app's web page is one `<webview>` guest on the app's own partition,
`persist:web-<app>`, drawn by its tab in the stable layer
(`src/renderer/src/shell/web.tsx`): the page of a `web` surface, which
fills its tab, or the page of a view surface's tab, which lies under the
view and over the view's `web` slot, and under the view's own popups while
the view covers it. The main process holds the partition to the hosts the
app declares in `environment.network` (`src/main/web-surfaces.ts`): every
request, the top document's included, to another host is refused before
it leaves the machine, and a page gets only the device capabilities the
manifest declares. A popup a page opens with a size of its own opens as
a window of the main process on the same partition, which keeps the page
as its opener, as a sign-in needs, and closes with it: the main process
builds that window from its own options, takes only the size from the
page, kept on the screen, names the site in the title, and gives a page
one popup at a time; a password typed there is offered in the opener's
tab. Any other window a page asks for goes to the shell
(`hs:web-window`), which opens its address in a new tab of the view's
surface. A key an app's views name with `hearthscale/web/keys`, one with
Control, Alt or Meta or a function key, does not reach the page: the main
process hands it to the shell (`hs:web-key`), which gives the view of the
page's tab the key and the keyboard. A page opens on the address its tab
kept last, and names its tab: its title, and its icon as a `data:` picture read on the partition
(`hs:web-icon`). The shell's frame preload of the partition
(`src/preload/web-page.ts`, in an isolated world) offers a password a
form sends and fills a kept one, and fills the visible contact fields of
the form the person pressed, in the page's top frame, with the person's
contact details; the keychain of the OS keeps both
(`src/main/web-credentials.ts`), and each is kept only on a click in the
app's view. A page's downloads go to the folder the person picked for
the app, which `shared/download-folders.json` keeps, else to the system's
downloads folder.

The surface executor (`src/renderer/src/shell/surfaceExecutor.ts`) runs
an app's commands on the page of its first surface placed in a tab or
the rail. A view surface's tab that an agent opens with a navigation
stays out of the workspace: its surface is loaded and unseen in the stable
layer, its page muted, until `show` lists the same tab beside the
conversation. A turn keeps the pages it drives running at full speed and
drawing out of sight until it ends (`hs:browser-awake`, `data-awake`).

## The person's browser

The person's browser is an app whose view surface, placed in a tab,
opens `https:` or `http:` (`src/shared/browser.ts`). The person picks it
in Settings, General; with no pick, it is the one such app when exactly
one is usable, and with none, web links go to the system's browser. A
chat's links, the launcher's address field and its New page row open a new
tab of it. The main process keeps the pick and the app the window names
in `browser.json` of the shared folder (`src/main/browser-choice.ts`). A
stored pick that names no usable app reads as no pick.

Ad blocking acts only in that app's pages (`src/main/ad-blocking.ts`):
`@ghostery/adblocker-electron` with EasyList, its engine kept in the
profile's `ad-blocking/` and built again once the list's own `Expires`
time has passed. The list comes through Chromium's network stack, on a
session of its own (`ad-blocking-list`), since the default session's
request filter admits no request of no frame: Node's fetch, reading it on
a busy machine, can fail an assertion that no `catch` takes, and the main
process then stops on Electron's error dialog with no window.
Electron keeps one request listener per event, so the partition's own
filter in `web-surfaces.ts` hands each request it admits to the engine. The switch is the Browser's Block ads row, kept in
`ad-blocking.json`; it is on until the person turns it off.

Dark pages act only in that app's pages too (`src/main/dark-pages.ts`):
Chromium's own auto dark mode, set on each page through the DevTools
protocol (`webContents.debugger`), as DevTools' auto dark mode emulation
sets it. Electron has no web preference for it; Chromium's
`--blink-settings=forceDarkModeEnabled=true` darkens every page of the
process from its start, the shell's and the app views' too, and its
`WebContentsForceDark` feature does nothing in Electron.
The page also hears that the person prefers dark, so a site with a dark
scheme of its own draws that scheme, and Chromium darkens the rest. A
frame from another site is a target of its own, attached with
`waitForDebuggerOnStart` off: a page that waits for its debugger also holds
its workers. The switch is the Browser's Dark web pages row, kept in
`dark-pages.json`; it is off until the person turns it on.

## Default apps for kinds of file

A file the person opens, from the transcript or a view's
`openai/files/open`, and an asset of a conversation the person opens, by
its name's extension or else its media type's, has places by its
extension: each usable app whose
view surface names it in `opens`, and the system's own app when the
system shows the kind without running it (`openingExtension` of the
contract's file kinds). A kind with one place opens there; one with
several asks in the open-with menu, whose Always switch makes the pick the
kind's default. A default opens the file with no menu, while its app is
still a place of the kind; once the catalogue is read, a default whose
app is removed, disabled or no longer opens the kind is dropped. Settings,
General, lists each default under Files. The main process keeps them in
`file-defaults.json` of the shared folder (`src/main/file-defaults.ts`).
The browser pick and the defaults name the system's own app `:system`
(`src/shared/system-app.ts`), which no app's id can be.

## Tab previews and the surface lifecycle

The hover card of a tab shows a picture of its page, taken from the
window (`hs:surface-picture`) a moment after the tab comes to the front
and every ten seconds while it stays there (`workspace/previews.ts`). A
view's or a web page's surface out of sight is discarded once one waited
thirty minutes, or once the warm ones would hold more than a quarter of
the memory the machine has free, by what one of them is measured to hold
(`hs:surface-memory`, `workspace/lifecycle.ts`);
it loads again with the state the view kept (`workspace/widgetState.ts`)
or the address the page showed.

## Rules

- **What differs per OS lives under `src/main/platform/`**, behind
  `platform.ts`; the rest of the main process asks `platform/index.ts`
  and never reads `process.platform`. The preload runs in the window's
  own process, where the main's `Platform` is not, and reads it itself:
  for the caption area on Windows, and for `platformName`, which it hands
  the renderer for the grab bar, the key names, the sandbox's words and
  `shell/paths.ts`.
- **Every UI element starts from `@hearthscale/ui`** — no one-off elements
  outside the design system.
- The renderer renders what the daemon says and decides nothing on its
  own: every answer, every silence, comes from the daemon.

## Traps

- The main and preload bundles include every workspace dependency; Electron
  and every `dependencies` entry stay external (`electron.vite.config.ts`),
  the keychain and koffi among them, which carry native binaries.
- electron-builder never copies a `node_modules` folder at the root of an
  `extraResources` source, so the platform's `node_modules` (the MCP SDK
  the connectors import) is an entry of its own, beside the one of
  `resources/hearthp`.
- `dependencies` names only what the client itself loads: the ad blocker,
  the keychain, `electron-updater`, koffi and undici. electron-builder packs those
  packages with their own dependencies, and `asarUnpack` keeps every module
  outside the archive, where a native binary loads.
- `HEARTHSCALE_SHOT` and `HEARTHSCALE_DRIVE` are verification hooks read by the
  main process of a development run; a packaged build never reads them.
- Chromium chooses Wayland or X11 before the main script runs, and a switch set
  there reaches only the GPU process, which leaves a window that shows nothing. So on
  Wayland the client starts itself again with `--ozone-platform=x11`, and a driver of
  the client passes that switch itself, or the new start leaves the driver behind.
- On Wayland, XWayland's `_NET_ACTIVE_WINDOW` names an X11 window in front and no
  other, so the Server's window opens through XWayland too: that is how the client
  keeps an app's keys out of the Server's requests.
- A paste on Linux puts back the text, HTML, RTF and PNG picture the clipboard held,
  and the text of the primary selection. Copied files and every other format do not
  come back. On Wayland the program that holds the clipboard has 5 s to give it, or
  nothing is pasted.
- electron-vite's `dev` rebuilds nothing in main on an edit: a change under
  `src/main/` or `src/preload/` needs the dev run started again.
- The main process's tool shell may carry `ELECTRON_RUN_AS_NODE`; a dev run
  started with it set is Node, not Electron, and shows no window.
- The window's preload is CommonJS (`out/preload/index.cjs`).
- A note's window is transparent around the note. Without a compositing
  window manager, as on Xvfb, X11 paints that margin black.
- A view's window outside the main one is the shell page's own
  `window.open` child, and the bridge runs in the shell page: a message the
  bridge posts names the shell page as its source, not the child window
  that frames the proxy, so the proxy hears its parent's opener too. The
  transport listens on the child window and its frame's size is observed
  with the child window's `ResizeObserver`.
- A view's window shows once its view reports a size. A window shown
  before its view loaded keeps its page hidden, and the view's frames
  never lay out.
- A `<webview>` loads again when React moves it to another parent, and
  when its `src` changes; a tab's page lies in the stable layer, which
  never moves it, and writes its `src` once.
- The owned Server's stdin must stay piped to the desktop. Closing that pipe
  on Quit, or losing it when the desktop crashes, stops the hidden Server.
  Ignoring stdin lets a hidden Server outlive its owner without a tray.
- The quit in `src/main/index.ts` stops every timer, watcher and hook that
  touches the window before its first wait, and every late event checks
  `quitting`: a main-process throw on the destroyed window is the "A
  JavaScript error occurred in the main process" dialog.
- Calls a window has in flight when the quit detaches it from a daemon
  another process started come back `unauthorized`. `Daemon` registers no
  window once that detach begins, and waits for a registration already
  under way; otherwise the new attachment outlives the client.
- On a loaded machine the quit's `POST /shutdown` to the daemon the client
  started can miss its bound, and the client kills that daemon, which then
  cannot remove its own `hearthp.json`. `Daemon.stop()` removes the file
  while it still names the ended child.
- Keys pressed in a guest page never reach the shell's DOM; main reads them
  with `before-input-event` against `src/shared/commands.ts` and the
  bindings file, and sends the command on `hs:command`.
- The usage events leave on a session of their own, held in memory
  (`usage-events` in `src/main/telemetry.ts`): the default session's
  request filter holds the views' network and refuses a request of no
  frame (`net::ERR_BLOCKED_BY_CLIENT`).

## Themes

The bundled themes are the folders under `resources/themes`, read-only, and
the runtime reads them and the user's themes folder without network access.
The Server's window wears the same colourways: its page reads these folders
when it is built, and the user's themes folder through its daemon.
Cupertino is a community theme developed and released in
[T-R3x3r/hearthscale-cupertino](https://github.com/T-R3x3r/hearthscale-cupertino);
it is not bundled. A theme installs from the Marketplace, or by extracting a
release folder into Appearance's Themes folder. A theme the Marketplace
installed carries `marketplace.json` in its folder and follows the
catalogue: at start and every six hours, while one is there, the client puts
the listed version in place, without asking, when it differs. A folder of
the person's own, an extracted release among them, is never replaced; the
Marketplace page of its id asks for a rename in place of Install.

`HEARTHSCALE_DEV_THEME=<folder>` makes a development run read that theme
folder ahead of every other, under its manifest's `id` whatever the
folder's name, and watch the whole folder: each save re-reads the worn
appearance in place, without a reload. A packaged build ignores it. The
theme guide in the developer documentation describes the loop.

`shared/worn-appearance.ts` resolves the independent appearance axes;
`renderer/src/font-faces.ts` renders a font set's faces.
