# 07 Order of work

R0 prepares this PC, then thirteen slices follow. Each slice ends with a
check by hand in the real client on this PC, then a commit and a push, and
leaves a working product. The work happens on a branch, `rework`, which R0
creates from `main`; it is merged into `main` after the check of R13.

## Rules for every slice

- Each section of 01 to 06 lands in the slice this file names for it. A
  contract field, route, event, setting or primitive lands in the slice of
  its first reader (ground rule 6); where 01 or 04 describes it in an
  earlier section, the slice below names it.
- The deletions of `02-chat.md` §15 and the removals in `04-platform.md` §17
  land with the section that replaces them.
- A slice that changes `hearthd` or the Server shell (R2, R3, R6, R11) makes
  a release build of `hearthscale-server` and stages it into
  `apps/desktop/resources/inference` with `tools/release/stage-resources.mjs`
  before its check; the dev client runs the staged Server.
- A slice that changes a test app or a first-party app republishes it into
  the local catalogue: `hearthscale pack` in the app's folder, the zip
  copied into `hs-verify\plans\rewrite\build\s6a\cat\src\`, its entry in
  `cat\make.mts` updated, `make.mts` run, and `serve.mjs` started again. A
  first-party app is also pushed to its repository and released when the
  check passes (decision D33).
- The checks use Ternary-Bonsai-2-27B as the chat model on the PrismML
  build, with no utility model set, so it also reviews, names and compacts
  (decisions D21, D30). They use natural requests as well as precise ones.
  A tool call that fails through the PrismML defect with optional strings
  (backlog B33) is written into the check's notes and not worked around
  (decision D22).
- The local catalogue:
  `HEARTHSCALE_MARKET_URL=http://127.0.0.1:3999/market`, served by
  `node hs-verify\plans\rewrite\build\s6a\cat\serve.mjs`.

## R0 A clean machine

The owner approved removing every Hearthscale install and all test data on
this PC (decision D48).

1. The sources of Ash, Browser and Schedules are pushed to their
   repositories (`06-apps-and-docs.md` §1), and the branch `rework` is
   created from `main`.
2. Removed:
   - the installed client (its uninstaller), its Start menu and start-up
     entries, and the updater's cache
     (`%LOCALAPPDATA%\@hearthscaledesktop-updater`);
   - `%LOCALAPPDATA%\Hearthscale\{desktop,platform,platform-api1,platform-before-rewrite,shared}`;
   - in `%LOCALAPPDATA%\Hearthscale\inference`: `grants.json`,
     `client.key`, `device.key`, `knocks.json`, `children.json`,
     `download-intents.json`, `plans\` and `logs\`;
   - the webview data of the installer and the Server window
     (`com.hearthscale.installer`, `com.hearthscale.server`), the packaging
     folders and logs (`hearthscale-package*`, `hearthscale-wt-*.log`,
     `hearthscale-ui-review`);
   - Hearthscale entries in the Windows credential store;
   - the test data under `hs-verify` (the tour's data and captures, the
     rewrite's scratch data roots, old probes), and `C:\hs-outside`.
3. Kept:
   - in `inference`: `models\` (47 GB, with Ternary-Bonsai-2-27B),
     `engines\` (9.3 GB of builds and `engines.json`), `python\` and
     `python-cache\` (the music worker), `settings.json`,
     `model-identities.json`, `model-settings.json` and the
     `hearthscale-*.ini` files;
   - `hs-verify\plans\rewrite\build\s6a\cat\` whole (the catalogue, its
     generator and the test apps' only sources) and `s6a\conn-echo`;
   - the check harness: `hs-verify\tour\{lib.js,step.mjs,drive.js,cap.ps1}`,
     `hs-verify\shots\hs.ps1`, `hs-verify\pty.mjs` and `hs-verify\tui.mjs`;
   - `hs-verify\rework\` (the plan's inputs) until the rework ships;
   - LM Studio and Ollama with their models, which R11 checks, and the build
     caches (`hearthscale-target*`, `hearthscale-vite`).
4. Set up: start the dev client on the empty data root with the local
   catalogue's URL, select the PrismML build on the Server window's Runtime
   page (it replaces the CUDA b11076 selection that
   `05-server-and-providers.md` §5 records), set Chat model to
   Ternary-Bonsai-2-27B in Providers, leave Utility model unset, and install
   Ash from the local catalogue.

Check: no Hearthscale process runs; no Hearthscale folder is left but the
kept ones; the dev client starts into onboarding; after the set-up, Ash
answers on Bonsai 27B on the PrismML build.

## R1 The design-system foundation

`01-design-system.md` §1-8, with the primitives `Card`, `InfoRow`,
`ToggleRow`, `FactRow`, `Button` and `Label` (the others land with their
first caller, below); `03-shell.md` §11.

- The tokens, the font rule, the gold and status colours, `color-scheme`
  and the scrollbar on every document's root, the frame rule and the
  platform notice card.
- The General and Appearance pages are converted whole to the primitives,
  including `hs-appearance-row` and `hs-settings-note`, so the check can see
  a page that owns no geometry.
- The " · " sweep of `packages/ui` and `apps/desktop/src/renderer`.
- The ESLint rules on the files this slice converts; stylelint on
  `shell.css` and `theme.css`, with a named disable region around each block
  not yet converted (`01-design-system.md` §7).
- `conventions.md`, `CLASSES.md`, `.design-sync/config.json`, the previews;
  `ArtifactCard` deleted.

Check: change `--pad-row-x`, `--r-ctl` and `--r-card` in a theme file and
see the rows, buttons and cards of General and Appearance and the notice
card follow; dark, light and System give the right scrollbars and native
controls; kill the daemon and see the notice inside the window with the
layout unmoved; `pnpm lint` green.

## R2 Consent, the reviewer, the fence

`04-platform.md` §1 (with Bypass all permissions, §1.4, and its line in
the "What is decided" list of `CLAUDE.md` and `AGENTS.md`), §2, §3, §4
(except `/fs/list`'s required path, R10), §8 (the
`choose` rule for the utility role, Auto's availability, and the deletion
of `seedUtility`); `05-server-and-providers.md` §1 item 5; the Browser
plugin's `origins` removal (`06-apps-and-docs.md` §2); the app contract at
api 3 (`04-platform.md` §17); the test apps of `06-apps-and-docs.md` §5 for
R2.

Check, with Ash, Browser and the test apps, at each level:

- Full raises no card; Auto raises no card, reviews `bash`, and refuses in
  words when the review refuses; Supervised asks once per act, in words,
  naming the tool's title.
- A Scratch Post view button at Supervised names the tool's title and
  quotes the button; at Auto and Full it runs.
- A fence violation at Auto is refused in words with no card; `rm` of a
  file in the workspace runs in the quiet tier; a real denial at
  Supervised names the path alone; "Allow for this session" on a fence card
  survives a second command.
- The Terminal tab opens with no card; the Files panel reads the home
  folder with no card; a panel read of a deny-read path is refused in words
  with no card, at every level but Bypass all permissions.
- The Notebook page's terminal button, which also types a command: at
  Supervised the open and the line ask; at Auto the reviewer judges both,
  and a refused line never reaches the shell; at Full both run with no
  card; the person's own typing in the tab never waits.
- Scratch Echo 1.0.1 (one more tool): at Supervised the changed-tools card
  asks, at Auto the reviewer decides, at Full the tools change.
- With the Server stopped (no chat model), Auto shows as unavailable with
  the reason; with the Server running and no utility model set, Auto
  reviews on Bonsai.
- Bypass all permissions: the composer's switch does not offer it; on Ash's
  settings page it opens the warning dialog, and Cancel changes nothing;
  once chosen, the composer shows it in red, and a `bash` command writes a
  file outside every root and reads a browser profile with no card, no
  review and no sandbox; choosing Full access in the composer lowers it;
  `hearthscale level ash bypass` changes nothing without `--confirm`.
- An app manifest at api 2 is refused in words at install.

## R3 Models, titles, memory, helpers

`04-platform.md` §5-7 (except `spawnedByCall` and the `lightbulb` role,
R6), the rest of §8 (the `effective` answer, the CLI), §9, §11, §12 (except
`Job.callId` and the render-job path, R6), §15 L-F1, L-F2, L-A7, §16;
`05-server-and-providers.md` §1 items 1-3.

Check:

- A new session gets a two or three word title after its first reply, and
  a rename wins; a title arrives while Bonsai loads another request (no
  global lock).
- "Remember that we picked sage green tiles" saves a note through the
  memory tool, and a new session in the project recalls it.
- `delegate` offers only real agents, and the helper shows the agent's
  name; deleting a session deletes its helpers; deleting a project keeps its
  conversations, which move to the loose list.
- Compact on a short conversation says "Nothing to compact yet" and folds a
  long one.
- The CLI's `authority` follows the log and exits 0 on Ctrl-C, `chat` works
  on a new root, `model role` prints "automatic (…)".
- Bonsai 27B loads with "Loading Ternary Bonsai 27B into memory, 40 %" in
  the chat and the CLI, and no deadline error; an unloadable file gets the
  runtime words.
- With Qwen3 4B as the chat model for this one step (Bonsai sees pictures
  itself), a picture description no longer quotes the message.
- A generated speech file is named, not hashed; live `bash` output shows
  while a command runs.

## R4 The bus, Browser, Schedules' backend

`04-platform.md` §10, §14.2 (except `ConnectorInfo.name`, R6;
`ConnectorInfo.icon`, R9; the `icon` of `apps.list`, R12; the refusal of a
`hs:realm:session` of another app, R5); `06-apps-and-docs.md` §2, §3.2.

Check on Bonsai 27B with natural requests:

- "What does Wikipedia say about the Eddystone Lighthouse?" browses, finds
  the fact and shows the tab; a sign-in page raises the handoff with the
  sign-in words.
- A search for a tool of a package that is not installed offers the
  install; a call without a describe runs; a direct call of a deferred name
  runs; an attached connector's tool is called without `bash`.
- "Remind me every minute to drink water" makes a schedule in Ash that runs
  every minute, in words; a wrong app name is refused with the choices.
- Installing an app makes Schedules suggest recurring tasks; a dismissed
  suggestion does not come back.
- A notification follows a run (with "Do not disturb" off) and opens the
  run on click; run titles show local time; a card raised while no window
  shows raises an OS notification.

## R5 Realms and views

`03-shell.md` §5, §6 (except the realm chat's level control, R7), with
the refusal of a `hs:realm:session` of another app (`04-platform.md`
§14.2); the test apps of `06-apps-and-docs.md` §5 for R5.

Check:

- The sidebar's session menu, tooltips and cards draw over the Schedules
  and Notebook pages; dragging the panel edge over an app page does not
  stall.
- A Notebook session chosen in the sidebar opens in the page, and the
  page's session shows in the header.
- A realm page that navigates away or opens a window stays put; a scheme
  change reaches the realm page.
- Views are readable in dark, light and System, follow a change live, show
  the design scrollbar, fit one message without a scrollbar, keep "inline"
  after opening in the panel, and title their panel tab with their manifest
  title; a view that declares fullscreen opens over the inner window.

## R6 The transcript

`02-chat.md` §1-5, §9, §10 (except the banner, R7), §11, §12 (except the
draft and shelf record and the realm chat's record, R7, and the panel
record, R10), §14 (L-A1 with the realm bridge's `openLink`, L-A8, L-A9,
L-A11 to L-A18); the primitives `Meter`, `StatusWord`, `Chip` and
`AppIcon`; the app icons' loading (`03-shell.md` §13: `apps.file`,
`useAppPicture`), which the transcript's app rows read first; the native
file icons (`03-shell.md` §4.2: `hs:file-icon`, `hs:folder-icon`,
`packages/ui/src/panel/fileIcons.tsx`, `ChatSource.fileIcon`);
`Session.spawnedByCall` and the `lightbulb` role (`04-platform.md` §7,
§17); `Job.callId` (`04-platform.md` §12); `ConnectorInfo.name`
(`04-platform.md` §14.2); `05-server-and-providers.md` §1 item 4 (every job
kind as a render job) with `04-platform.md` §12's render-job path;
`openCreated` (`03-shell.md` §12.2 L-D9).

Check with real sessions:

- A turn with eight calls shows one live row, then "Read 3 files, ran 2
  commands and changed 1 file" behind "Worked for 22s"; failed calls show
  red words; thinking sits in the group with the brain; memory calls show
  the lightbulb; a connector call reads "Used Scratch Echo".
- While Bonsai loads, the live row says "Loading Ternary Bonsai 27B into
  memory, 40 %".
- A generated picture is a media row outside the fold, opens in the
  lightbox, zooms and steps; speech plays; image, music, speech and
  transcription jobs show a percentage.
- A helper turn shows a spawn row that opens the child; Fork from here
  opens a forked session with its "Forked from" line, and its copied turns
  show no duration.
- A link in a reply opens; the changed-files card opens the Diff with
  "Show changes"; an app's entry shows as a quiet row; the thread mark shows
  where the model reads word for word; compaction shows its separator;
  killing the daemon during a turn ends the live row with "Hearthscale
  stopped. The reply will not finish."
- Sent files show native icons; the scroll stays put when a row opens; a
  restart restores the open groups and the scroll position.

## R7 The composer and its drawers

`02-chat.md` §6-8, §10 (the banner), §13, §14 (L-A2 to L-A6, L-A10,
L-A19, L-A20, L-B1 to L-B3), §12 (the draft and shelf record, the realm
chat's record); the primitives `Kbd` and `TextInput`; `03-shell.md` §6 (the
realm chat's level control); `04-platform.md` §13 (except `/fs/raw`, R10),
§15 L-A6, L-B2; the file roots of D46 (`SessionRoot.kind: 'file'`, the
daemon half of `03-shell.md` §12.3 L-E10); `client.asks.anchor`; the test
apps of `06-apps-and-docs.md` §5 for R7.

Check:

- The footer holds the level switch (it changes Ash's level), attach, the
  ring, Stop in red and Send in gold, and no model picker; the ring's
  popover says "Compact" and hides the technical rows under Details.
- An approval docks on the composer with two buttons and More, never over
  the transcript; an ask of another session floats in the inner window; an
  ask of the Notebook page's chat docks on that page's composer and ignores
  a press in its first half second; a suggestion is a drawer row.
- `/` lists commands, then skills; `/compact` and `/fork` run; `@` lists the
  project's files with native icons; both arrive as parts the model uses,
  also on the empty chat before the first message; a folder attached on the
  empty chat reaches the session at the first send.
- A file outside the session's folders, attached with `+`, is edited by the
  agent in place; pictures show as tiles and reach the model as pictures;
  drop and paste attach; Regenerate keeps attachments.
- A running helper shows the banner with View and Stop, also after the
  parent's turn ended.
- A review comment and a terminal selection become shelf chips; the
  Connectors submenu switches a connector off for Ash; Scratch Note's
  "Choose a folder" card picks, and its backend gets the folder.
- A draft survives a restart; the realm chat has the same composer, and its
  level control opens the shell's menu; a script in the app page that
  calls the bridge cannot change the level.

## R8 The shell

`03-shell.md` §1, §2 (except §2.7, R9), §3, §8-10, §12.2 (except L-D9,
R6), §12.4, §13 (except the icon loading, R6); the primitive `GoldGlyph`;
`ModelCard.identity` (`04-platform.md` §17); `04-platform.md` §15 L-E2
(`ModelsAnswer` per app and kind), which the header picker reads for an app
with no session on screen; `recommendedAtFirstRun` also leaves
`cat\make.mts`; the seed catalogue's deletion updates the `tools/` line of
`CLAUDE.md` and `AGENTS.md`.

Check in the dev client:

- The sidebar files sessions into projects by drag, shows the line or
  filled folder, insets members and helpers, springs a closed project open,
  has "Move to", keeps projects after a restart, and lists no session block
  for Schedules.
- The header's model picker shows the model's mark from the Server
  (PrismML's for Bonsai) in the app font, in Ash, in Notebook's own page
  and in Schedules, which has no chat and declares a chat model.
- The header's panel toggle is last with its key chip, and every bound key
  works, also from inside a browser tab or an app page; Profile opens the
  account page; the Server tip closes on the press; another app's project
  list and hover state close on an app switch; a project's empty chat names
  the project; app icons show everywhere.
- The onboarding's last page offers no install; an empty install sends the
  person to the Marketplace; with no network the Marketplace says "Connect
  to the internet to browse the Marketplace."; an install asks first with
  the fact lines in words; a notification names its app.
- The Server starts with the client, and the picker says "Starting the
  Server…" until it answers.

Check with a packaged build and the mock feed
(`tools/release/mock-update-server.mjs`), installed on this PC:

- The gold download mark appears only with an update; an idle client
  downloads in the background; the tray's Quit installs it, and the next
  start is the new version.
- A logoff ends the client within the bound, with no error dialog; a
  client killed after the download installs the update at its next start,
  before the window opens.
- Restart now drains with the count in the sheet and restarts.
- The tray's Quit with a terminal open, a realm open and a turn running
  closes within the bound, with no error dialog, and leaves no process
  behind; a daemon started by `hearthscale serve` keeps running.

The slice ends by uninstalling the packaged build, so the dev client of
the later slices never attaches to its daemon.

## R9 Settings

`03-shell.md` §2.7, §7 (except the Plugins section, R10), §12.3;
`04-platform.md` §14.3 (skills on and off); `ConnectorInfo.icon`
(`04-platform.md` §14.2); the primitives `LinkRow` and `ListRow`.

Check every page against the old client's screenshots (`docs/issues/` and
the old tree):

- One inset everywhere; change `--pad-row-x` in a theme file and every
  settings row follows; no `padding` literal on any `hs-setrow`.
- The shared level row and grant list with marks; Memory; Connectors (names
  and marks); Skills with a page per skill, where a skill switched off is
  gone from the `/` menu and from the agent; Permissions (every app's folder
  grants listed, "Grant a folder" only for apps with an agent or with
  `roots` in `uses`, the two-choice grant form, the "Left behind" section
  after a Remove); Archive with Restore; Disable and Enable on an app page;
  each app's Model section with "Automatic (Ternary Bonsai 27B)"; the
  Plugins navigation group; "Show onboarding".
- The lint rules on for `apps/desktop/src/renderer/src/shell/settings`; the
  settings blocks' stylelint regions removed.

## R10 The right panel

`03-shell.md` §4, §7 (the Plugins section), §12.1; `02-chat.md` §12 (the
panel record); `04-platform.md` §4 (`/fs/list`'s required path), §13
(`/fs/raw`), §14.1; Ash's and Notebook's `corePanels` and Scratch Note's
panel (`06-apps-and-docs.md` §4, §5).

Check:

- Native icons in the tree and the tabs; a tab opens at home.
- A PDF opens in the Files tab and in the browser; Markdown, CSV and a
  Mermaid file preview; "PowerPoint presentation, 3.2 MB" with its icon on
  "Open in PowerPoint".
- A previewed HTML file that tries to load another local file, or the
  network, gets nothing; a web page in the browser tab and a realm page
  cannot load an `hs-file:` URL.
- Google search; mouse buttons 4 and 5 go back and forward in the browser
  and the Files tab; opening and resizing the panel is smooth over chat,
  browser and app pages; tabs survive a restart and the first send of a new
  chat; the terminal caret is white.
- Ash shows four core panels, Notebook its Files panel, Schedules none; an
  app panel shows its icon.
- Switching Scratch Note off for Ash on Ash's settings page removes its
  tools from Ash's agent (a call is refused in words) and its panel from
  Ash's launcher; switching it on brings both back.

## R11 Providers

`05-server-and-providers.md` §2-4, with the Server shell's `--model`
argument.

Check: with LM Studio's server running on 1235, its row shows its models
with the LM Studio mark, and Ash runs on its Qwen3-VL-4B; with the server
stopped, the row says "Installed, not running" and its models are not
offered; the same for Ollama and its smollm2; "Settings in the Server" on a
row of This device opens the Server window at that model's settings.

## R12 Schedules' look and the first-party apps

`06-apps-and-docs.md` §3.1, §4 (except `corePanels`, R10), §5 (what is
left); the `icon` of `apps.list` (`04-platform.md` §14.2), which Schedules'
rows read.

Check: Schedules looks like the old app (list, filters, search, rows with
app icons and state dots, the row menu, the detail panel with Frequency and
Notifications), in dark and light, at a narrow width with the panel open; a
schedule made in the form and one made by Ash both run, with the chosen
notification and model; the form's model row says "Automatic (Ternary
Bonsai 27B)"; the test apps follow the contract.

## R13 Docs and the last sweep

`01-design-system.md` §5, §7, §9; `06-apps-and-docs.md` §6-8.

- The developer and user docs, the Help map, a local docs origin for dev
  builds, new figures from the real client.
- The " · " sweep of what is left: the Server dashboard, the installer,
  both CLIs, the api's store pages, the previews, the docs.
- The lint rules for the whole tree, and the last stylelint disable regions
  removed; the docs typography and the Marketplace hero on their own
  tokens.
- `pnpm dlx knip` over the tree (config in `knip.json` at the root) finds
  no unused export, file or dependency; every entry of `RIGHTS` has a
  reader.
- `THIRD-PARTY-NOTICES.md`.
- `docs/BACKLOG.md` changes (below).
- The leftover folders `packages/{agent,platform,app-sdk}` (only
  `node_modules`) are removed.
- `docs/rework/`, `docs/ISSUES.md` and `docs/issues/` are deleted;
  `CLAUDE.md` and `AGENTS.md` lose their exception note.

Check: the site builds; every docs link, image and Help target resolves;
`pnpm typecheck`, `pnpm lint` and `pnpm format:check` green; then the full
end-to-end tour of 2026-09-25 again, with screenshots, on Bonsai 27B, and
every finding of `docs/ISSUES.md` closed or moved to the backlog with its
reason, together with any B33 failures the checks recorded.

## The backlog

What this rework does to `docs/BACKLOG.md` **(report: backlog-review)**:

**Built by this rework, deleted from the backlog:** B24 (the cookie measure
goes), B29 (fullscreen views), B32 (the load deadline), B36 except the
Linux thumbnail, B37 (`/` and `@`), B38 (child sessions in the sidebar),
the local half of B8 (Ollama and LM Studio checked on this PC), B44 (the
link check, `06-apps-and-docs.md` §6), part of B41 (release notes in the
restart sheet), part of B23 (durable fence approvals; the per-session level
and the level per turn stay).

**Stale lines, corrected:** B1 (the elevated sandbox step ships from
onboarding and Permissions; only the installer's step waits on signing),
B4 (the seed catalogue is gone, D45; a registered GitHub App and a
Marketplace connector entry are needed), B18 (the Job Object is built; the
rest joins B55), B19 (a rule, not work: it moves to the Server README), B27
(keeps "discarding idle browser tabs"; "the browser panel on
`WebContentsView`" goes, because every guest is a `<webview>`, D1), B28
(the ring is back on the harness estimate; a per-entry count cached by
entry id is still not built), B33 (the core tools `find`, `grep` and
`delegate` also have optional strings before other properties), B49 (the
previews of the mapped components that stay after the rework; `AskCard`,
`ContextMeter` and `HarnessView` are deleted), B55 (moves to the Server
section), the heading "After the merge, in this order". B30 and B47 stay as
they are.

**Added:** a virtual transcript (D3); media rows for video, when a video
kind exists; the Server running other apps' model files in place (LM
Studio, Ollama, the Hugging Face and llama.cpp caches, Jan, GPT4All, Msty)
without their servers (D19, D50); and, if the cause is in the feed, the
full download of #95. Memory consolidation at idle and "always loaded"
connectors (planned in the rewrite, never built) are added too.
