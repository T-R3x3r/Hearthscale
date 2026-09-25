# 03 The shell

Owner items: S1, S2, S5, S6, S7, S10-S13, S16-S19, S21, S25, S26, S33-S38, S40,
S42-S44, C1, C4. Issues: #1, #2, #5, #7, #8, #17, #21, #22, #24, #25, #39, #41-#44,
#47-#49, #51-#55, #57, #58, #66, #67, #69-#71, #73, #79, #81-#84, #86-#89,
#94-#97.

Paths: `R/` is `apps/desktop/src/renderer/src/shell/`, `M/` is
`apps/desktop/src/main/`.

## 1 Title bar and updates

### 1.1 The icons

Left to right, as in the old bar **(old R/TitleBar.tsx:163-220)**: the update
mark (only while an update exists), Server, Help, **Profile**, Settings,
then the divider (S19, decision D16).

- Profile uses `PersonGlyph` and runs `openAccount()`: read
  `client.account.state()`; when linked, open `<origin>/account`; else open
  the pending link URL, or start a link with `client.account.link()` and
  open its URL, through `window.hearthscale.openExternal`. The routes exist;
  only the button and the handler were dropped.
- Every icon's hover card is `Tip` with its key chip where a binding exists.
  A `Tip` closes on the press and when the window it opened loses the
  pointer, so the Server tip does not stay over the composer (#81).

### 1.2 The update mark

`GoldGlyph` (`01-design-system.md` §2) draws a Remix glyph as a mask over a
gold fill.

| State         | Mark                                                                                                                | Press             |
| ------------- | ------------------------------------------------------------------------------------------------------------------- | ----------------- |
| `available`   | `DownloadGlyph` (`download-2-line`, the icon the Marketplace uses) with `--accent-grad`, the normal fade            | download now      |
| `downloading` | the gold `ProgressGlyph` ring; tip "Downloading 42 %"                                                               | nothing           |
| `downloaded`  | `RestartGlyph`, now `restart-line`, with `--accent-conic`, the fade running around the ring to the arrow head (S36) | the restart sheet |
| `installing`  | the restart glyph, pressed; the sheet stays open and counts "Finishing 2 turns…"                                    | nothing           |

`RestartGlyph` changes from `refresh-fill` to `restart-line`, and
`RetryGlyph` (the same `restart-line`, `shell-icons.tsx:228`) is deleted;
Regenerate uses `RestartGlyph`. `UpdateGlyph` (`download-2-fill`) goes.

### 1.3 The flow

The owner's flow (S18, C1): nothing interrupts the person, and an update
never needs a download at start.

1. The check runs 15 s after start and every 6 hours (as now; the General
   toggle stops it).
2. **Background download.** When a check finds a version, the client
   downloads it when no turn runs and the system has been idle for 10
   minutes (`powerMonitor.getSystemIdleTime()`; decision D17). The mark
   shows "available" until then; a press downloads at once.
3. **Install at quit.** When a download is ready, a quit the person makes
   installs it silently and does not start the app again: the tray's Quit
   and a signal run the same `quit()` (`M/index.ts:617, 636, 674-679`),
   whose last step calls `autoUpdater.quitAndInstall(true, false)`. The
   next start is the new version.
4. **Logoff and shutdown.** Windows emits no `before-quit` for them; the
   main window's `session-end` event runs the same bounded `quit()`, without
   the install, because Windows is ending the session.
5. **A download left behind** (a logoff, a crash, a power cut). The check
   runs at once at start. When the version it finds is the one in the
   updater's cache (the `pending` folder's update info names it), the client
   calls `downloadUpdate()`, which answers from the cache with no download,
   and installs it before the window opens
   (`autoUpdater.quitAndInstall(true, true)`). Offline, the client starts
   as usual and the next quit installs. This is the owner's "or next start"
   (C1).
6. **Install now.** A press on the restart mark opens the sheet ("Hearthscale
   restarts to install 0.1.1. Running turns finish first, up to 30
   seconds."). Restart drains, installs and starts again.
7. **The drain count.** `shutdown` takes `onDraining` again (`M/index.ts:689`
   drops it today), and `Daemon.stop(onDraining)` reports it by polling
   `hello().running` every 500 ms after `POST /shutdown` (the daemon answers
   `/hello` until its HTTP server closes). The sheet shows the count; the
   title bar mark stays (fixes #94).
8. Release notes: the sheet shows the notes the updater reports
   (`UpdateInfo.releaseNotes`: the GitHub release's body on the published
   feed, the `latest.yml` field on the mock feed; backlog B41, first part).

The double download of #95 (a full 195 MB package after both blockmaps) is
checked against electron-builder's `nsis.differentialPackage` and the
feed's blockmap URLs, with the mock feed. If it is a feed defect, it goes to
the backlog with the cause.

## 2 Sidebar

The old `Sidebar.tsx` is the reference; the owner called it perfect (S2).
Its structure is ported onto the new types **(report: shell-regressions §3)**.

### 2.1 Rows and projects

- One flat `Row` list per app **(old shell/Sidebar.tsx: Row 110-114,
  windowing 275-313)**: projects sorted by `rank`, each open project
  followed by its sessions, then loose sessions; right under a session
  that is selected, or whose child is selected, its child sessions (§2.3). The
  windowing by prefix sums comes back.
- Project members and child sessions are inset by the same token
  (`--sidebar-inset`, 14 px), as classes
  (`.hs-session-row[data-filed='true']`, `[data-child='true']`), not inline
  margins. Loose rows are never indented under an open project (#58).
- The project mark: `folder-line` when empty, `folder-fill` when it holds
  sessions, the open forms when open (the glyph table exists).
- Projects load at boot, on the daemon's `running` state, on resync and on
  `project.changed` (today only the last; #86).

### 2.2 Drag and drop

- Drop targets: a project row (files the dragged sessions into it), the app
  row (unfiles them), and between rows (re-ranks, inside one list only).
- A closed project springs open after 600 ms of hover (old `Sidebar.tsx:105`); the target shows an
  outline class.
- `dropSessions` patches `{ project, rank }` together; the client and the
  daemon accept both.
- The selection bar gets "Move to" back.

### 2.3 Child sessions

Child sessions show under the session that started them, inset like
project members, with the robot mark and their status; a click opens them
(backlog B38, #36; decision D6). They show only while their parent or one
of them is selected; otherwise they fold away. The chat's
spawn row (`02-chat.md` §10) opens the same sessions.

### 2.4 Apps without sessions

An app lists sessions exactly when its manifest declares an `agent`. For
any other app there is no session block, no `+`, and a click opens the app
(S42). Today every app gets a 7 px empty block (`shell.css:2433-2438`),
which is also the likely cause of "the Schedules name looks smaller" (S44);
after the fix, measure the row text on screen. All app rows keep one class.

### 2.5 Rows before the first message

"New conversation" opens the empty chat and adds no sidebar row until the
first message is sent (#17; decision D28). The row appears with the
session.

### 2.6 Titles and hover

- Titles come from the daemon (`04-platform.md` §6).
- The hover fade ends where the actions start: a token
  `--sidebar-rowact-w` sets the mask (`theme.css:672-679`), so the pin and
  menu never sit over the title (#47).
- Selecting another app closes the last app's open project and clears its
  hover state; the open projects of each app are kept in the per-app
  record and come back when the person returns to it (#49).
- A click on a project row opens the project's empty chat, which names it
  (`02-chat.md` §6.1; #44).

### 2.7 Archive

The app's settings page gets an "Archived conversations" section again
(`ArchiveSection` of the old client): title, then the date and the number
of entries as two spans, Restore and Delete (#88).

## 3 The inner window header and keys

- Order: sidebar toggle, the app's icon and name, the breadcrumb, a spacer,
  the model picker (§3.1), then the panel toggle, always last at the right
  (S5). The context meter moves into the composer as the ring
  (`02-chat.md` §6.5).
- The toggle shows when the app has any panel: core kinds it declares,
  panels of its own, or panels of the plugins attached to it (§4.7), for
  chat and own apps alike (#48).
- Its `Tip` is "Toggle panel" with `Kbd` from the binding (S13).
- The key dispatch handles every bound command again: `panel.toggle`,
  `tab.new`, `files.open`, `terminal.open` (today only `settings.open` and
  `sidebar.toggle`), limited to the kinds the app declares. `togglePanel()`
  opens the one app panel directly when it is the only choice.
- Keys pressed while a guest (a browser tab, a realm, a view) has the focus
  reach the shell: main matches `before-input-event` on every guest's
  webContents against the bindings file and sends the command to the shell.
- Back from Help goes to where the person was before Help (#79).

### 3.1 The model picker

The header is always visible, so it shows the models an app runs, for every
kind of app: a chat app, an own app with a realm chat, and an app with no
chat at all (a music app shows its music model).

- `packages/ui/src/ModelPicker.tsx`, drawn by the shell in the header. One
  trigger per model kind the app uses: `chat` when it has an agent, and each
  kind its manifest's `models` names (decision D54). Beyond two kinds, the
  third and later share one trigger that opens a menu of them, so the
  header keeps its breadcrumb at the window's narrowest width.
- The trigger: the model's `ModelAvatar` at 16 px, the display name in
  `--font-app` at `--fs-body` (no capitals, no mono), a chevron (S6).
- The avatar comes from the Server: hearthd serves `identity` on every
  catalogue row; hearthp copies it into `ModelCard.identity`
  (`04-platform.md` §17). `ModelAvatar` and `BrandMark` exist unchanged
  (S7).
- The popover (T3's layout, `ProviderModelPicker.tsx` and
  `ModelPickerContent.tsx`): a provider rail on the left (this computer,
  paired Servers, LM Studio, Ollama, OpenAI-compatible), a search field
  above 12 models, rows with the avatar, the display name and a second line
  with where the model runs (L-D4, L-D5). `absent` and `unavailable` cards
  are grey with the reason. Section headings are sentence case.
- An "Automatic (Ternary Bonsai 27B)" row shows the daemon's own choice
  (`04-platform.md` §8); the window never guesses a card.
- `ModelCard.identity` (`04-platform.md` §17) lands with this picker.
- What a choice sets: in a chat session, the session's chat model (as
  today, `Shell.tsx:882-885`); on the empty chat, the draft's model; for
  any other kind, and for an app with no session on screen, the app's model
  for that kind (the same setting as the app page's Model section, §12.3
  L-E1).
- While the Server starts, the trigger says "Starting the Server…" (§9).

## 4 The right panel

### 4.1 Performance (S12)

**(report: panel-realm-schedules §3)**

- The drag keeps the width in `Panel`'s own state and writes it to the host
  once, on `mouseup`. It sets `data-rdrag="true"` on the frame through an
  `onResizing` prop, which makes the dead CSS in `theme.css:919-928` live
  again: no width transition during a drag, and guests ignore the pointer.
- With realms as `<webview>` guests (§6), no bounds IPC runs per frame.
- One realm per app serves all its panel tabs (keyed by app, as the old
  client did), not one webContents per tab.
- The terminal sends its size at most every 100 ms and once more at the
  drag's end.
- When the window cannot fit both, the panel overlays the main view instead
  of pushing it under 592 px (#54).

### 4.2 Files

- **Native icons** (S11): main restores `hs:file-icon` (`app.getFileIcon`)
  and `hs:folder-icon` (`nativeImage.createThumbnailFromPath`, because
  `getFileIcon` answers nothing for many folders) from the old client
  (`main/index.ts:364-386`); the cache and `SystemIcon` (old
  `renderer/src/fileIcons.tsx`) move into
  `packages/ui/src/panel/fileIcons.tsx`.
  These are built in R6 with `ChatSource.fileIcon`, because the chat's sent
  files, the shelf and the `@` menu use them first. R10 adds
  `PanelSource.fileIcon(path, isDir)` and makes a listing prime the icons
  before it paints.
- **Home first**: a tab with no path loads `source.home`; the daemon's
  `/fs/list` refuses a request with no path instead of picking the drive
  root (#21).
- **Previews** (S38): PDF, pictures, SVG, audio, video and HTML show in
  place in a `<webview plugins partition="persist:hs-preview">`, so
  Chromium's PDF viewer works. The guest loads `hs-file:` URLs, a
  privileged scheme (`standard`, `secure`, `supportFetchAPI`, `stream`)
  that main registers **only on the `persist:hs-preview` session** and
  forwards to a new daemon route `GET /fs/raw` (the same reach check and
  deny list as `/fs/read`, the type from the extension, `Range` for
  seeking). R10 first proves that the PDF viewer opens an `hs-file:` PDF.
  A previewed file is not trusted:
  - the handler answers every file with
    `Content-Security-Policy: default-src 'none'; img-src hs-file: data:;
media-src hs-file:; style-src 'unsafe-inline' hs-file:`, so an HTML or SVG
    file runs no script and fetches nothing;
  - the preview session cancels every request that is not `hs-file:` or the
    PDF viewer's own (`webRequest.onBeforeRequest`), so nothing leaves the
    machine;
  - the guest refuses navigation and new windows;
  - only the shell's Files tab creates the preview guest: main admits a
    `persist:hs-preview` guest only from the shell window
    (`will-attach-webview`, §6), because `protocol.handle` does not see
    which guest asks.

  No other session has the scheme: the default session (the browser tab
  and the hidden browse windows) and the realms' partitions cannot load a
  local file. Markdown, CSV, diagrams and charts are drawn in the shell
  with the renderers of `packages/ui` (the old client's
  `renderer/src/artifacts.ts` and `shell/RightPanel.tsx:1479-1585`, with
  `Diagram.tsx` and `Chart.tsx`; decision D40).

- **Open in the system app**: the old `FILE_KINDS` words come back ("PowerPoint
  presentation, 3.2 MB") with the file's system icon on the Open button
  **(old RightPanel.tsx:1026-1094, 1777-1789)**. The owner remembers
  "PowerPoint": the old client showed the kind and the PowerPoint icon, not
  an app name. The button also names the app the system opens the file
  with ("Open in PowerPoint"; decision D27): main asks the OS for the
  default app of the extension, once per extension and cached (Windows:
  `AssocQueryStringW` with `ASSOCSTR_FRIENDLYAPPNAME`, called through
  `koffi`, a new desktop dependency (MIT) for this one call; macOS:
  `NSWorkspace.URLForApplicationToOpenURL` through `osascript -l
JavaScript`; Linux: `xdg-mime query default` and that desktop file's
  `Name`). With no default app, the button says "Open".

### 4.3 Browser

- Google is the default search again (`BrowserTab.tsx:175`; S10).
- The `plugins` attribute (PDF in the browser). The tab stays on the
  default session, which it shares with the hidden browse windows
  (`M/index.ts:455`), so a sign-in in the tab serves the agent's browsing.

### 4.4 Mouse buttons 4 and 5

Restored from the old client (S37): `panel/history.ts` (the context and the
hook; old `renderer/src/panelHistory.ts`), the registrars and the
`mousedown` listener for buttons 3 and 4 in `Panel` (old
`shell/RightPanel.tsx:298-308`), and main's `input-event` hook on guest
webContents that sends `hs:panel-step` for presses a guest swallows (old
`main/index.ts:637-644`). The browser registers back
and forward; the Files tab gets its folder trail back.

### 4.5 Durable tabs

The panel is part of the per-session record (`02-chat.md` §12): open, width,
full, the active tab, and per tab its kind, title, path, url, source,
terminal and app or view target. Terminal tabs reattach to their shell by
id (#87).

### 4.6 Terminal

The caret is `--text` (S40). The tab title says "PowerShell in Bebob", no
" · ".

### 4.7 App panels and core panels

- `corePanels` is opt-in, as the docs say and the old client read it: the
  launcher shows the core kinds the app declares, its own panels, and the
  panels of the plugins attached to it under "From other apps"
  (`04-platform.md` §14.1), and "This app offers no panels." when it has
  none of the three (decision D26; S21, C4). Ash's manifest declares all
  four and Notebook's declares `files` in the same slice
  (`06-apps-and-docs.md` §4, §5), so neither loses its panels.
- A panel's `icon` is read: the launcher row and the tab show the panel's
  icon, else the app's icon (§13).
- An app that offers no panel shows no toggle and no `<Panel>`.

## 5 Views: theme and fit

S34, S35; #50-#53, #55, #57.

- **The scheme is resolved** by `useScheme()` (`01-design-system.md` §6),
  never "System mapped to light".
- **Appearance reaches the view.** `ViewSource.theme` becomes
  `ViewSource.appearance`: scheme, theme and colourway layers, fonts. The
  daemon's view document carries a marker in its head; `ViewFrame` replaces
  it with `data-theme` on `<html>` and the theme, colourway and font styles,
  so a view built on the design system wears the person's look on its first
  paint. A change reaches it through the SDK's `setHostContext`
  (`ui/notifications/host-context-changed`), handled by a short script in the
  document.
- **Standard variables.** `hostContext.styles.variables` maps the SDK's keys
  to Hearthscale tokens (`--color-background-primary` from `--win`,
  `--color-text-primary` from `--text`, `--border-radius-md` from `--r-ctl`,
  `--font-sans` from `--font-app`, …) and `styles.css.fonts` carries the
  faces. A third-party view that calls the SDK's `applyHostStyleVariables`
  and `applyDocumentTheme` matches too. A view that hard-codes its colours
  cannot be helped; the developer docs say so.
- **The scrollbar**: `<html class="hs-shell hs-view">` in the view document,
  plus the root rules of `01-design-system.md` §6 (S34).
- **Height**: the frame adds its borders to the height the view asks for (or
  draws the edge as an inset ring), so one message never scrolls (#50).
- **Display modes**: the host answers each frame with its own mode (the
  inline frame stays `inline` after its panel copy opens; #55), and sends
  only the modes the manifest declares (#52). The test view's debug note
  goes.
- **Titles**: a view tab and the iframe's `aria-label` use the manifest
  title of the view, never its id (#53).
- A view may declare `fullscreen`: the host grants it as a sheet over the
  inner window (backlog B29).

## 6 Realms

S12, S43; #48, #54, #73.

**The host becomes a `<webview>` guest again** (decision D1). A realm is a
`WebContentsView` today, drawn by the OS above the whole page, so no menu,
tooltip or dialog can draw over an app page, drags stall at its edge, and
its bounds follow the page a frame late over IPC
**(report: panel-realm-schedules §9)**. The old client drew app pages as
`<webview>` guests; they take part in the page's stacking and clipping.

- `RealmSlot` renders `<webview src="<daemon>/realm/<app>"
partition="persist:app-<app>">`, one per app and slot kind. Each slot's
  element stays mounted in one place, as the old client kept it, because
  a `<webview>` reloads when React moves it to another parent.
- Main's `will-attach-webview` sets every guest's `webPreferences` itself
  (`sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`) and
  admits exactly four kinds; it refuses every other request:

  | Guest         | Preload           | Partition                                               | Extra     |
  | ------------- | ----------------- | ------------------------------------------------------- | --------- |
  | Realm         | the realm preload | `persist:app-<app>`                                     |           |
  | View host     | the view-host one | the default session, on the view's own origin, as today |           |
  | Browser tab   | none              | the default session                                     | `plugins` |
  | Files preview | none              | `persist:hs-preview`                                    | `plugins` |

  The kind is read from the attributes the shell set, and the preload and
  partition must match it; a page cannot ask for another preload. A request
  from any embedder but the shell window is refused, and every guest gets
  `webviewTag: false`. `did-attach-webview` registers a realm guest with the
  daemon as `Realms.place` does now, so the realm token and the attribution
  by webContents stay.

- The guards of today's realms and view hosts stay on every guest:
  `will-navigate` is prevented and `setWindowOpenHandler` denies
  (`M/realms.ts:126-127`, `M/view-hosts.ts:184-185`), and every IPC checks
  its sender against the registered guests (`M/realms.ts:85-86`,
  `M/view-hosts.ts:269-270`).
- Appearance reaches a realm from the renderer: the shell sends
  `hs:realm:appearance` (scheme, theme and colourway layers, fonts, from
  `useScheme()` and `ThemeRoot`) to the guest with `webview.send`, on attach
  and on every change. Main's own scheme resolver for realms
  (`M/realms.ts:73-75`) goes.

- View hosts over a realm are `<webview>` guests too, placed by the shell
  inside the realm slot's box at the rectangle the realm reports and
  clipped by the slot. Main receives `hs:realm:view-place` from the realm
  and forwards it to the shell renderer, which places the guest. The
  trusted host stays outside the realm.
- `M/realms.ts` and `M/view-hosts.ts` are rewritten: `hs:realm:place`, the
  bounds messages, the `WebContentsView` placement, and the 500 ms polling
  timers in `RealmSlot` and `ViewSlot` go. The `covered` state that hides a
  realm under a card goes: a card now draws over it.
- The rewrite plan's rule "a realm is never an Electron `<webview>`"
  (rewrite `04-apps.md`) is reversed; the developer docs and the desktop
  README change with it.

**The realm and the shell share the session on screen** (#73, #48):

- `RealmSlot.session?: string | null` on the main slot; the shell sends the
  selected session to an own app, and the boot script calls `chat.open` on
  the page's mounted chats.
- The realm's chat reports its session with `hs:realm:session`; the shell
  selects it, so the sidebar highlight, the header and the panel follow. The
  shell refuses a session that belongs to another app.
- The realm chat's level control shows the level (`levels.get`); a press
  asks the shell to open the level menu, which the shell draws over the
  guest and which alone calls `client.levels.set`. No realm bridge call
  changes a level, a grant or any other authority (`02-chat.md` §13). This
  control lands in R7 with the composer.
- An own app switches to a narrow layout with a width media query in its
  own `ui.css`; the developer docs say so. The realm chat stays usable at
  360 px.

## 7 Settings pages

S17, S33; #7, #8, #41-#43, #66, #67, #70, #71, #82-#84, #89, #90.

Every page is built from the primitives of `01-design-system.md` §2; no page
builds its own row.

| Page        | Change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared      | `LevelRow` (an `InfoRow`: "Permission level", sub, help to the docs, value `PermissionLevelControl`) is one component again, used by the App and Permissions pages. It offers the four levels; choosing Bypass all permissions opens the warning dialog of `04-platform.md` §1.3 first, and an app at that level carries the warning mark in `--bad` here, on the Permissions page and on its sidebar row. `GrantGroups` comes back as the old page had it **(old GrantGroups.tsx:164-194, 296-389)**: grants grouped per app into Local files, Websites, Connectors, Terminals and Other, the right words, not raw ids; a globe for websites, a plug for connectors, and the path's system icon for folders, files and terminals. |
| App         | The level row, the grant list, Readers and conversation rows as `ToggleRow`, an **Enable** or **Disable** control (the daemon has `POST /apps/:id/disable`; #83), the Archive section (§2.7), environment facts in words ("Runs apart from your files and other apps", "Can reach: example.com"; #82), connectors by name (#82), a Model section per kind (§12.3 L-E1), and a Plugins section with a switch per plugin (`04-platform.md` §14.1, landing in R10). The level control shows only for apps with an agent.                                                                                                                                                                                                              |
| Permissions | Existing folder grants of every app always show, so they can be revoked. "Grant a folder" shows only for apps with an agent or whose manifest `uses` names `roots` (#89). The grant form uses a two-choice control "Read only / Read and write" and sends a label in words (#90). The fence facts as rows, no " · ". A "Left behind" section lists what removed apps left (their data folders and grants), with Delete per row, as the old client did (old `shell/settings/pages/Permissions.tsx`); Remove lands on it (#84, L-E23).                                                                                                                                                                                               |
| Memory      | Store rows as `ListRow` with Edit and Delete; the switch's sub follows its state ("On: agents keep notes …" / "Off: …"; #41); the store named "Ash, Kitchen renovation", not its path (#42).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Connectors  | `LinkRow` per connector with its mark (`ConnectorMark`: the icon of its `connector.json`, else the plug mark; `04-platform.md` §14.2) and its manifest name ("Scratch Echo", not the id; #66); the install form with left-aligned `TextInput`s and plain words (#67).                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Skills      | `LinkRow` per skill with its title, description and owner app's name; a per-skill page with its text and an on and off switch (#8; decision D38; the daemon half is `04-platform.md` §14.3).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Providers   | `05-server-and-providers.md` §4.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| General     | The update rows without " · "; the "Show onboarding" row back (decision D38).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Navigation  | App icons (§13); a Plugins group again for apps without a main view (decision D38).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

After this slice no `padding` literal is set on any `hs-setrow`.

## 8 Onboarding and empty states

- The last page, "Make it yours.", has the picture, title, text and the
  three rows, and no install control, as the old flow **(old
  Onboarding.tsx:679-704)** (S16).
- Deleted with the offers: the offer code in `Onboarding.tsx`, the
  `market.changed` event, `recommendedAtFirstRun` in the contract, its api
  admin route and its copy in the admin upsert. The daemon's market refresh
  and `market.install` stay for the Marketplace. The backlog line that
  commit `fa026831` added (the setup step after an install on a computer
  with an older Server state) is about the installer, not the offers, and
  stays.
- With no app installed, the sidebar says "Install your first app from the
  Marketplace." with a button to it (#2), as the old empty view did.

## 9 Start: the Server always comes up

S1 **(report: shell-regressions §1)**. The launch code did not change, and the
Server does start; but it starts late (after the daemon) and nothing says
so. In a measured start the engine answered 44 s after the Server's launch,
and the header said "No model" the whole time. Four paths never start it.

- The Server starts first, in parallel with the daemon
  (`serverApp.initialize()` before `daemon.start()`); the daemon's engine
  link dials again every 2 s, so the order does not matter to it.
- `ServerApp` has one supervised state, `starting | running | attached |
conflict | stopped`, pushed to the renderer on every change. The model
  picker shows "Starting the Server…" instead of "No model" while it
  starts (#96).
- An attached Server (one another client started) is watched; when it goes
  silent and "Start Server automatically" is on, the client launches its
  own.
- A conflict is probed again on the back-off schedule, not given up.
- A start during another instance's long quit is covered by the bounded
  quit (§10).

## 10 Quit

S25 **(report: shell-regressions §7)**. Measured on 2026-09-25: one quit
waited the client's full 40 s before the daemon was killed; a quit with no
running turns took 3 s. The daemon's log showed that closing an open
terminal makes node-pty start its helper
`conpty_console_list_agent.js`, which fails with "AttachConsole failed". In
the packaged app that helper is started with `process.execPath`, which is
the Electron app; if the helper then runs as an Electron main process, its
error is exactly the "A JavaScript error occurred in the main process"
dialog the owner saw. The quit slice reproduces it in the installed build
and fixes it (the terminal module closes its shells before the daemon
exits, and the helper runs as Node).

One bounded, visible quit:

1. At once: set `quitting`, disable the tray menu, and show the quit sheet
   ("Closing Hearthscale. 2 turns finishing…", the same sheet as the update
   drain).
2. Main-process teardown before any await: stop the caption poll and its
   hook, remove the `nativeTheme` and file watchers, drop every realm and
   view host, destroy the hidden browse windows, answer `second-instance`
   with nothing, and make `Daemon.setState` listeners respect `quitting`.
3. The daemon: `AbortSignal.timeout` on `hello` and `shutdown`; the drain
   reported through `onDraining`; one overall bound from one constant that
   the daemon and the client share, in `packages/contract` (today 30 s and
   40 s are separate literals); on timeout, kill the process tree (`taskkill /T /F` on
   Windows, as the daemon does for runs).
4. In the daemon (`boot.ts:398-414`): log each teardown step, bound each
   step, and run every step even when one fails.
5. The Server this client started: close stdin, wait 5 s, then kill its
   tree. An attached Server keeps running.
6. When this client started the daemon, the tray's Quit stops it even when
   a CLI attachment is still in its grace time; a CLI that needs the daemon
   starts it again (decision D41). A daemon the client attached to (one a
   person runs with `hearthscale serve`) keeps running.

## 11 The frame rule and the platform notice

S26, #5, #6.

- The layout moved down because the "platform stopped" bar is an in-flow
  flex item between the title bar and the frame body; the frame's glass
  layers are positioned and paint over it, so it takes height and cannot
  be seen **(report: shell-regressions §8)**.
- Rule (written in `conventions.md` and the `Shell.tsx` header comment):
  `.hs-shell-frame` has exactly two in-flow children, the title bar and the
  frame body. Every other layer is `absolute` or `fixed`, or lives inside
  the inner window.
- The stopped-platform message becomes a notice in the inner window: a
  `Card` centred over the window's content, in every mode, with the reason
  and Restart. `.hs-daemon-bar*` goes from `shell.css` and `CLASSES.md`.

## 12 More from the old client

**(report: lost-features-ledger §4C-§4F)**. Each item is restored in the
slice that builds its part.

### 12.1 The right panel

| #            | Item                                                                                         | Restore                                                                                                                                                                                                                                                                                                            |
| ------------ | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| L-C1         | The dot on a tab the agent drives                                                            | draw `.hs-tab-dot` with its tip when `tab.driven` (the colour `--info`, not gold)                                                                                                                                                                                                                                  |
| L-C2         | A broken favicon falls back to the globe                                                     | the `deadIcons` set and `.hs-panel-favicon`; the inline radius goes                                                                                                                                                                                                                                                |
| L-C3 to L-C5 | Key chips in the launcher, the browser menu's New tab, the terminal menu's Copy and Paste    | `PanelSource.shortcuts` from the bindings; `Kbd` on each row                                                                                                                                                                                                                                                       |
| L-C6         | Browser zoom 25 % to 500 %                                                                   | the old steps                                                                                                                                                                                                                                                                                                      |
| L-C7         | Right-click a file row: "Add to chat"                                                        | `onFileMenu(path, e)`; the shell draws the menu; the file is attached by the rule of `02-chat.md` §6.6: a path to the real file, granted for that one file when it is outside the session's folders, and an upload for a picture or an audio file (decision D46)                                                   |
| L-C8         | A coloured glyph per file kind until the system icon loads                                   | the placeholder of §4.2, colours from tokens                                                                                                                                                                                                                                                                       |
| L-C9         | Every app's panels show in every app's window; `panel.place` is never read                   | a plugin's panels show in the window of each app the plugin is attached to, beside that app's own panels and the core panels it declares; one switch per app on the app's settings page attaches both the plugin's tools and its panels; the `panel.place` right is deleted (`04-platform.md` §14.1; decision D42) |
| L-C10        | "This panel is no longer placed here." for a tab whose panel went                            | `.hs-panel-unavailable` with the sentence                                                                                                                                                                                                                                                                          |
| L-C11        | A one-instance panel opens a second tab; a keyless many-instance request focuses the old one | the old instance rule                                                                                                                                                                                                                                                                                              |
| L-C12        | An agent's `open` or `navigate` on a visible tab does not bring the panel forward            | the old condition                                                                                                                                                                                                                                                                                                  |
| L-C13        | The Diff tab runs `git` for every granted folder on every card change                        | one cached repository list in the shell, read again on `grant.changed` and Refresh                                                                                                                                                                                                                                 |

### 12.2 Shell, sidebar, picker, onboarding, Marketplace

| #            | Item                                                                                                      | Restore                                                                                         |
| ------------ | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| L-D1         | Help on an app or connector settings page fails ("no page for app:…")                                     | `helpTarget` maps app pages to the apps page and connector pages to the connectors page         |
| L-D2         | The `?` links from settings rows to docs anchors                                                          | `onDocs` from the shell through `SettingsView` to every `HelpTip`                               |
| L-D3         | "Show introduction" for an app                                                                            | a row on the app page when the manifest has onboarding                                          |
| L-D4, L-D5   | The model picker's search above 12 models, and where a model runs (this computer, the network, the cloud) | in §3.1's picker                                                                                |
| L-D6         | The app row's `…` menu: App settings, Revoke permissions                                                  | restored, Revoke behind a confirmation                                                          |
| L-D7         | The bold name field when naming a project                                                                 | a class, no inline style                                                                        |
| L-D8         | Selecting several sessions inside a project                                                               | part of §2.1's flat row list                                                                    |
| L-D9         | Opening a conversation the sidebar does not list yet (a child, one another app started)                   | `openCreated`: read it, add it, switch to its app, select it; it lands in R6 with the spawn row |
| L-D10, L-D11 | Offline and "the engine has not answered yet" words; account-link errors in words                         | one shared words module; statuses map to sentences                                              |
| L-D12        | The enable card says nothing about an app's own window, panels and views                                  | the lines come back in `factLines`                                                              |

Marketplace:

- The detail page's "Access and requirements" says the same fact lines in
  words as the app page ("Reads files", "Can browse as you"), not raw facts
  such as "Tool click:mutating,outbound" (#24).
- Every install asks first with those lines, in the confirmation the
  Marketplace already shows for packages with recommendations; the press on
  Install alone no longer enables a plugin (#25).

### 12.3 Settings

| #              | Item                                                                                                                                               | Restore                                                                                                                                                                                     |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L-E1, L-E2     | The model row per app ("Automatic (Ternary Bonsai 27B)" or a chosen model), with the reason when none fits and a Download for each model that fits | a Model section on the app page; `ModelsAnswer` gets the resolved card or the reason and candidates per app and kind (`04-platform.md` §8, §15 L-E2); Download through `client.models.pull` |
| L-E3           | "No longer listed in the Marketplace"                                                                                                              | a fact row                                                                                                                                                                                  |
| L-E4, L-E5     | The app page's Connectors section (attach, detach, the switch of L-A6) and hints for recommended connectors                                        | a section on the app page                                                                                                                                                                   |
| L-E6           | The breadcrumb with a clickable parent                                                                                                             | "Settings / Connectors / Scratch Echo"                                                                                                                                                      |
| L-E7, L-E8     | Settings search finds connectors, grants, skills, "File readers", "Grant access"                                                                   | the index loads them while Settings is open                                                                                                                                                 |
| L-E9           | One overview of file readers across apps                                                                                                           | a "File readers" section on Permissions                                                                                                                                                     |
| L-E10, L-E11   | Grant files, not only folders; one path to several apps                                                                                            | a File or Folder menu, on the file roots of `04-platform.md` §13 (built in R7); `SelectionDialog` (exists, unused)                                                                          |
| L-E12 to L-E17 | The access filter, group summaries with collapse, "Show all (N)", `~` for the home folder, plain words per grant, the system icon per path         | the shared grant list of §7                                                                                                                                                                 |
| L-E18          | Token cost of connector tools                                                                                                                      | not restored: connector tools are deferred now (decision D43)                                                                                                                               |
| L-E19          | Re-install a changed connector in one press                                                                                                        | the Marketplace install route                                                                                                                                                               |
| L-E20          | "From the Marketplace" on theme and colourway tiles                                                                                                | restored                                                                                                                                                                                    |
| L-E21 to L-E23 | Trash marks on dangerous buttons; opening a settings page on one row (`reveal`); after Remove, landing on the leftovers                            | restored; the leftovers are the "Left behind" section of §7                                                                                                                                 |

### 12.4 Data and tooling

| #    | Item                                        | Restore                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---- | ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L-F3 | With no connection the Marketplace is empty | nothing is bundled (decision D45): the Marketplace says "Connect to the internet to browse the Marketplace." The seed catalogue (`apps/hearthp/data/registry.json`), `tools/seed-registry.mjs`, the daemon's code that reads the seed (`boot/paths.ts:36-40`, `boot.ts:277`, `market/market.ts:99-104, 557-558`) and its copy step (`build.mjs:47`) are deleted, and the `tools/` line of `CLAUDE.md` and `AGENTS.md` changes with them |
| L-F4 | The dev hooks capture only the shell window | the capture hook also captures realms and view hosts (dev builds only), so checks can see app pages                                                                                                                                                                                                                                                                                                                                     |
| L-F5 | A notification does not name its app        | the title is prefixed with the app's name                                                                                                                                                                                                                                                                                                                                                                                               |

## 13 App icons

S21, #1, #43. The manifest's `icon` shows everywhere an app shows: the
sidebar, the header, Settings, Permissions, the panel launcher, tool rows.
`AppIcon` in `packages/ui` draws it from bytes the host supplies; the client
gets `apps.file(id, name)` over the existing `/apps/:id/ui/*` route, cached
as blob URLs by a desktop hook `useAppPicture`. The role mark shows only
when the manifest declares no icon. `apps.list` on the app channel also
answers each app's icon, for app pages; it lands in R12 with its first
reader, Schedules' rows (`04-platform.md` §14.2).
