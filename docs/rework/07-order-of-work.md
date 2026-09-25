# 07 Order of work

A clean-up (R0), then thirteen slices. Each ends with a check by hand in the real client on this
PC, then a commit and a push. Each leaves a working product. The work
happens on a branch, `rework`, merged into `main` after the last slice's
check, like the rewrite.

Checks use Ternary-Bonsai-2-27B as the chat model, on the PrismML build
(`05-server-and-providers.md` §5; decision D21), with no utility model set,
so it also reviews, names and compacts. Checks use natural requests
as well as precise ones. The checks start from the clean machine of R0,
with the local catalogue for the test packages:

```
HEARTHSCALE_MARKET_URL=http://127.0.0.1:3999/market   (node hs-verify\plans\rewrite\build\s6a\cat\serve.mjs)
```

## R0 A clean machine

The owner approved removing every Hearthscale install and all test data on
this PC (decision D48). Before anything is removed, the sources of Ash,
Browser and Schedules are pushed to their repositories (decision D33), and
the rework's inputs (`hs-verify\rework`) stay until the rework ships.

Removed:

- the installed client (its uninstaller), its Start menu and start-up
  entries, and the updater's cache (`%LOCALAPPDATA%\@hearthscaledesktop-updater`);
- `%LOCALAPPDATA%\Hearthscale\{desktop,platform,platform-api1,platform-before-rewrite,shared}`;
- the Server's state in `%LOCALAPPDATA%\Hearthscale\inference` except the
  model library and the runtime builds: grants, keys, links, plans, logs;
- the webview data of the installer and the Server window
  (`com.hearthscale.installer`, `com.hearthscale.server`), the packaging
  folders and logs (`hearthscale-package*`, `hearthscale-wt-*.log`,
  `hearthscale-ui-review`);
- Hearthscale entries in the Windows credential store;
- the test data under `hs-verify` (the tour, the rewrite's scratch folders
  and data roots, old probes), and `C:\hs-outside`.

Kept: the model library (47 GB, with Ternary-Bonsai-2-27B) and the runtime
builds (the PrismML build among them), because a new download costs hours
and the checks need them (9.3 GB of builds); the check harness scripts in `hs-verify`
(`hs.ps1`, `cap.ps1`, `tour\lib.js`, `tour\step.mjs`, the terminal tools); LM Studio and Ollama with their models, which R11
checks; the build caches (`hearthscale-target*`, `hearthscale-vite`); the
local test catalogue.

Check: no Hearthscale process runs, no Hearthscale folder is left but the
kept ones, and the dev client starts into onboarding on an empty data root.

A slice that changes `hearthd` (R2, R3) makes a release build of
`hearthscale-server` and stages it into `apps/desktop/resources/inference`
with `tools/release/stage-resources.mjs` before its check; the dev client
runs the staged Server.

## R1 The design-system foundation

`01-design-system.md` §1-8; `03-shell.md` §11.

- Tokens, the primitives (`Card`, the row family, `Button`, `Chip`, `Kbd`,
  `Label`, `StatusWord`, `TextInput`, `Meter`, `GoldGlyph`, `AppIcon`), the
  font rule, the gold reservations, `color-scheme` and the scrollbar on every
  document's root, the frame rule and the platform notice card.
- The ESLint rules, switched on for the `packages/ui/src` files this slice
  converts; stylelint on `shell.css` and `theme.css` with a named disable
  region around each block not yet converted (`01-design-system.md` §7).
- `conventions.md`, `CLASSES.md`, the previews; `ArtifactCard` deleted.

Check: change `--pad-row-x`, `--r-ctl` and `--r-card` in a theme file and see
the primitives' previews and the General and Appearance pages (built from
primitives only) follow; dark, light and System give the right scrollbars
and native controls; kill the daemon and see the notice inside the window
with the layout unmoved; `pnpm lint` green.

## R2 Consent, the reviewer, the fence

`04-platform.md` §1-4, §8 (the model choice rule), `05-server-and-providers.md`
§1.5; the Browser plugin's `origins` removal (`06-apps-and-docs.md` §2);
the Scratch Post view's button label (`06-apps-and-docs.md` §5).

Check, with Ash and Browser, at each level: Full raises no card; Auto raises
no card, reviews `bash`, refuses in words when the review refuses; Supervised
asks once per act, in words, naming the tool's title; a view button at
Supervised names the tool's title and quotes the button; a fence violation
at Auto is refused in words with no card; `rm` of a file in the workspace runs in the
quiet tier; a real denial names the path alone; "Allow for this session" on
a fence card survives a second command; the Terminal tab opens with no card;
the Files panel reads the home folder with no card; Auto is unavailable with
no usable utility card, with the reason; the realm terminal, the changed
connector tools and deny-read behave as decision D47 says.

## R3 Models, titles, memory, helpers

`04-platform.md` §5-9, §11, §12, §15, §16; `05-server-and-providers.md` §1.1-1.4.

Check: a new session gets a two or three word title after its first reply,
and a rename wins; "remember that we picked sage green tiles" saves a note
through the memory tool, and a new session in the project recalls it;
`delegate` offers only real agents, and the helper shows the agent's name;
Compact on a short conversation says "Nothing to compact yet" and folds a
long one; the CLI's `authority` follows the log and exits 0, `chat` works on
a new root, `model role` prints "automatic (…)"; with the PrismML build
selected, Bonsai 27B loads with "Loading … into memory, 40 %" in the chat and the CLI and
no deadline error; a picture description no longer quotes the message; a
generated speech file is named, not hashed; an unloadable file gets the
runtime words.

## R4 The bus, Browser, Schedules' backend

`04-platform.md` §10, §14; `06-apps-and-docs.md` §2, §3.2 (with the
optional strings of Schedules' schemas last).

Check on Bonsai 27B with natural requests: "What does Wikipedia say about
the Eddystone Lighthouse?" browses, finds the fact and shows the tab; a
sign-in page raises the handoff with the sign-in words; an attached
connector's tool is called without `bash`; "remind me every minute to drink
water" makes a schedule in Ash that runs every minute, in words, and a wrong
app name is refused with the choices; a notification follows a run (with
"Do not disturb" off) and opens the run on click; run titles show local time.

## R5 Realms and views

`03-shell.md` §5, §6; the Scratch Post view changes of
`06-apps-and-docs.md` §5.

Check: the sidebar's session menu, tooltips and cards draw over the
Schedules and Notebook pages; dragging the panel edge over an app page does
not stall; a Notebook session chosen in the sidebar opens in the page, and
the page's session shows in the header; views are readable in dark, light
and System, follow a change live, show the design scrollbar, fit one message
without a scrollbar, keep "inline" after opening in the panel, and title
their panel tab with their manifest title; a view that declares fullscreen
opens over the inner window; the realm chat's level control opens the
shell's menu, and a script in the app page that calls the bridge cannot
change the level.

## R6 The transcript

`02-chat.md` §1-5, §9-12, §14 (L-A1, L-A7 to L-A18); the native file
icons (`hs:file-icon`, `hs:folder-icon`, `packages/ui/src/panel/fileIcons.tsx`,
`ChatSource.fileIcon`; `03-shell.md` §4.2).

Check with real sessions: a turn with eight calls shows one live row, then
"Read 3 files, ran 2 commands and changed 1 file" behind "Worked for 22s";
failed calls show red words; thinking sits in the group with the brain, memory calls show the
lightbulb; a running helper shows the composer banner with View and Stop;
`/compact` and `/fork` run from the `/` menu;
a generated picture is a media row outside the fold, opens in the lightbox,
zooms and steps; speech plays; image, music, speech and transcription
jobs show a percentage; a helper
turn shows a spawn row that opens the child; Fork from here opens a forked
session with its "Forked from" line, and its copied turns show no
duration; Regenerate keeps attachments; sent files show native icons;
compaction
shows its separator; the scroll stays put when a row opens; a restart
restores the open groups and the scroll position.

## R7 The composer and its drawers

`02-chat.md` §6-8, §13, §14 (L-A2 to L-A6, L-A10, L-A19, L-A20, L-B1 to L-B3); `04-platform.md` §13.

Check: the footer holds the level switch (it changes Ash's level), attach,
the ring, Stop in red and Send in gold, and no model picker; the ring's popover says "Compact", hides the
technical rows under Details; an approval docks on the composer with two
buttons and More, never over the transcript; an ask of another session
floats in the inner window; a suggestion is a drawer row; `/` lists skills,
`@` lists the project's files with native icons, both arrive as parts the
model uses, also on the empty chat before the first message; a folder
attached on the empty chat reaches the session at the first send; an ask
of a realm chat floats in the inner window; pictures show as tiles, files with native icons; drop and paste
attach; a draft survives a restart; the realm chat has the same composer.

## R8 The shell

`03-shell.md` §1-3, §8-10, §12.2, §12.4, §13.

Check: the sidebar files sessions into projects by drag, shows the line or
filled folder, insets members and helpers, springs a closed project open,
has "Move to", keeps projects after a restart, lists no session block for
Schedules; the header's model picker shows the Qwen logo from the Server in
the app font, in Ash, in Notebook's own page and in an app with no chat;
the header's panel toggle is last with its key chip, and every
bound key works, also from inside a browser tab or app page; Profile opens
the account page; the Server tip closes on the press; another app's
project list and hover state close on an app switch; a project's empty chat
names the project; app icons show everywhere; the onboarding's last page
offers no install; an empty install sends the person to the Marketplace;
the Server starts with the client and the picker says "Starting the Server…"
until it answers.

With a packaged build and the mock feed (`tools/release/mock-update-server.mjs`),
installed on this PC: the gold download mark appears only with an update; an
idle client downloads in the background; the tray's Quit and a logoff both
install it and the next start is the new version; a client killed after the
download shows Restart at its next start; Restart now drains with the count in the
sheet and restarts. The tray's Quit with a terminal open, a realm open and a
turn running closes within the bound, with no error dialog, and leaves no
process behind; with a daemon started by `hearthscale serve`, the tray's
Quit leaves that daemon running.

## R9 Settings

`03-shell.md` §2.7, §7, §12.3.

Check every page against the old client's screenshots
(`docs/issues/` and the old tree): one inset everywhere; the shared level
row and grant list with marks per right; Memory, Connectors (names, marks),
Skills (a page per skill), Permissions (every app's folder grants listed,
"Grant a folder" only for agent apps and apps with file roots, the
two-choice grant form, the "Left behind" section after a Remove); Archive with Restore; Disable and Enable on an app
page; the Plugins group; "Show onboarding". Change `--pad-row-x` in a
theme file and see every settings row follow. No `padding` literal on any
`hs-setrow`; the lint rules on for `apps/desktop/src/renderer`; the
settings blocks' stylelint regions removed.

## R10 The right panel

`03-shell.md` §4, §12.1; Ash's `corePanels` (`06-apps-and-docs.md` §4).

Check: native icons in the tree and the tabs; a tab opens at home;
a PDF opens in the Files tab and in the browser; Markdown, CSV and a Mermaid
file preview; "PowerPoint presentation, 3.2 MB" with its icon on Open; Google
search; a web page in the browser tab that requests an `hs-file:` URL gets
nothing, and a realm page cannot load one either; mouse buttons 4 and 5 go back and forward in the browser and the
Files tab; opening and resizing the panel is smooth over chat, browser and
app pages; tabs survive a restart and the first send of a new chat; Ash
shows four core panels, Schedules none; an app panel shows its icon; the
terminal caret is white.

## R11 Providers

`05-server-and-providers.md` §2-4.

Check: with LM Studio's server running on 1235, its row shows its models
with the LM Studio mark, and Ash runs on its Qwen3-VL-4B; with the server
stopped, the row says "Installed, not running" and its models are not
offered; the same for Ollama and its smollm2; "Settings in the Server" on a
row of This device opens the Server window at that model.

## R12 Schedules' look and the first-party apps

`06-apps-and-docs.md` §3.1, §4 (except `corePanels`, R10), §5 (what is
left).

Check: Schedules looks like the old app (list, filters, search, rows with
app icons and state dots, the row menu, the detail panel with Frequency and
Notifications), in dark and light, at a narrow width with the panel open; a
schedule made in the form and one made by Ash both run, with the chosen
notification and model; the test apps follow the contract.

## R13 Docs and the last sweep

`01-design-system.md` §5, §7, §9; `06-apps-and-docs.md` §6-8.

- The developer and user docs, the Help map, a local docs origin for dev
  builds, new figures from the real client.
- The " · " sweep of what is left: the Server dashboard, the installer, both
  CLIs, the api's store pages, the previews, the docs.
- The lint rules for the whole tree, and the last stylelint disable
  regions removed; the docs typography and the Marketplace hero on their
  own tokens.
- `THIRD-PARTY-NOTICES.md`.
- `docs/BACKLOG.md` changes (below).
- The leftover folders `packages/{agent,platform,app-sdk}` (only
  `node_modules`) are removed.
- `docs/rework/`, `docs/ISSUES.md` and `docs/issues/` are deleted;
  `CLAUDE.md` and `AGENTS.md` lose their exception note.

Check: the site builds; every docs link, image and Help target resolves;
`pnpm typecheck`, `pnpm lint` and `pnpm format:check` green; then the full
end-to-end tour of 2026-09-25 again, with screenshots, on Bonsai 27B, and every finding of `docs/ISSUES.md` closed or moved to the
backlog with its reason.

## The backlog

What this rework does to `docs/BACKLOG.md` **(report: backlog-review)**:

**Built by this rework, deleted from the backlog:** B24 (the cookie measure
goes), B28 (the ring is back; the line is also stale), B29 (fullscreen
views), B32 (the load deadline), B36 except the Linux thumbnail, B37 (`/`
and `@`), B38 (child sessions in the sidebar), the local half of B8 (Ollama
and LM Studio checked on this PC), B44 (the link check,
`06-apps-and-docs.md` §6, in R13), part of B47 (a
local docs origin for dev builds), part of B41 (release notes in the restart
sheet), part of B23 (durable fence approvals; the per-session level and the
level per turn stay).

**Stale lines, corrected:** B1 (the elevated sandbox step ships from
onboarding and Permissions; only the installer's step waits on signing), B4
(no seed row exists; a registered GitHub App and a connector entry are
needed), B27 (keeps "discarding idle browser tabs"; "the browser panel on
`WebContentsView`" goes, because every guest is a `<webview>`, D1), B49
(the previews of the 19 mapped components stay; the upload stays), B18 (the Job Object is built; the rest joins B55), B19 (a rule, not
work: it moves to the Server README), B55 (moves to the Server section), the
heading "After the merge, in this order".

**Added by this rework's defaults:** a virtual transcript (D3); the Server
running other apps' model files in place (LM Studio, Ollama, the Hugging
Face and llama.cpp caches, Jan, GPT4All, Msty), without their servers (D50);
and, if the cause is in the feed, the full download of #95.
Memory consolidation at idle and "always loaded" connectors (planned in the
rewrite, never built) are added too.
