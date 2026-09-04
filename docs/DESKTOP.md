# Hearthscale desktop — the client plan

Decided 2026-09-02. This document is canon for the desktop client: the shell
window, its settings surface, the sidebar, the transcript, and the platform
pieces those need (a log entry, an index column, a route, a manifest field).
[`PLATFORM.md`](PLATFORM.md) stays canon for the platform; where a decision
here changes one of its reference tables, that table carries a one-line
pointer to this document and nothing more. A decision that is in neither
document is not decided.

The rules of [`AGENTS.md`](../AGENTS.md) apply without exception: comments
describe the code only; no dead code; no backwards compatibility and no
graceful fallbacks; no programmatic tests — every slice is verified by hand in
the running app on this machine; the simplest implementation wins; every UI
element comes from `packages/ui`, and `.design-sync/` is the vocabulary's
source of truth.

---

## 1. Decisions

All dated 2026-09-02.

**D1. Settings is a mode of the shell window, not a modal.** The gear toggles
it; `Ctrl+,` opens it; Escape leaves it (after clearing the search field if it
has text). In the mode the sidebar becomes the settings nav — a search field on
top, then the sections **Settings**, **Apps** and **Plugins**, and a
left-aligned **← Back** in the foot slot — and the body becomes one centred
column under a breadcrumb. The breadcrumb's header carries the same hairline
the chat header does, and it is the only way back from a detail page: a
connector's own page is `Settings / Connectors / <id>`, its middle crumb
returns to the list, and the page itself carries no back link. A page shows a
title and nothing under it; a section shows a heading and nothing under it; a
row shows a second line only when that line is data (a schedule's last run),
never an explanation — an explanation goes behind a `HelpTip` or nowhere,
and the tip lays out to its own words (up to 340 px wide), not to the mark it
hangs from. Section headings carry no marks: icons belong to the nav alone.
Enumerations are joined with commas ("2 folders, 6 sites"), never with a
middle dot. The reason is structural as well as the UX: an app
realm is a native `WebContentsView` that paints above the DOM, so no DOM
overlay can cover it, while replacing the body subtree unmounts it.

**D2. Session filing is a log entry.** `filing { project: string | null,
pinned: boolean, archived: boolean, rank: number }` is out of tree, latest
wins, beside `title`, `leaf` and `settings`. The index caches it in columns and
its `FORMAT` goes from 1 to 2; the index is disposable and rebuilt from the
logs, so the log is the record. A fork does not copy the filing entry: a fork
is a new conversation and lands loose, unpinned and unarchived.

**D3. Sidebar order is manual.** Within an app: pinned rows first, then by
`rank` descending. `rank` defaults to the session's creation time in
milliseconds, so a list that was never dragged reads newest-first, and a new
session always enters at the top. A drag sets `rank` to the midpoint of its new
neighbours. Activity never moves a row; the unread mark says that a session
did something. Archived sessions are hidden from every list unless asked for;
archiving hides only — scheduled turns still run.

**D4. Projects.** A project is one level deep, belongs to exactly one app, and
is a platform record in `<data>/projects.json`: `{ id, app, name,
instructions, rank, createdAt }`. Membership is `filing.project`. Every
project has a folder (D5). `instructions` is text the app's agent reads in
every session of the project. Deleting a project un-files its sessions and
never deletes a session or a folder. Projects order by `rank` like sessions.
Nothing is nested and nothing is shared across apps.

**D5. Workspaces.** `~/Hearthscale/` is the user-facing workspace root. An app
whose manifest declares `sessions: 'many'` with `projects: true` gets
`~/Hearthscale/<App name>/`; a project's folder is
`~/Hearthscale/<App name>/<Project name>/`. A session's workspace is its
project's folder, or the app folder when it is loose. The platform mints the
folders, hands a session its workspace, roots the app's shell tool there, and
the persona text names it. The workspace folder is a disclosed path on the
enable card. Renaming a project renames its folder; the platform refuses a
name that is not a valid folder name.

**D6. Manifest flags for sessions and projects.** `sessions: 'many' | 'one'`
says whether an app has a session list or exactly one session; absent means
none. `projects: boolean` is allowed only with `'many'`. The shell draws the
list, the `+` menu and the projects from these fields, never from the presence
of an `agent`.

**D7. Generated titles.** A session shows **New session** until it has a
`title` entry. After every turn, while no title entry exists, the platform runs
one short completion on the resolved summary model over the first user text
(≤600 characters) and the first reply (≤300), asks for two to three words,
cleans the result, and appends a `title` entry. A manual rename appends a
`title` entry and therefore wins forever. There is no retry timer: the next
turn is the retry.

**D8. Per-session status.** `GET /hello` reports the running turn set. The
shell keeps `running` from `hello` plus `turn/started`/`turn/finished`, and
`unread` (a turn finished in a session that was not selected) in
`localStorage`, pruned on delete, archive and load. The status glyph in front
of every session row is neutral: an empty ring at rest, a rotating arc while
running, a filled dot when unread. Never the accent colour. A project row shows
its folder glyph and nothing else.

**D9. The status line.** One row: an activity phrase with a verb and a
subject ("Reading store.ts", "Running git") and an icon for the tool, a soft
white sweep over the phrase, and the elapsed time after it in tabular figures.
The sweep is a masked duplicate layer (the text never moves), base `--mut`,
highlight `--text`, so it is theme-correct in both colourways and a theme can
change it. Written by us; nothing is copied from another product. The
streaming caret is removed; the sweep is the liveness mark.

**D10. Message actions.** Regenerate and Edit live on the user prompt: both
rewind to the prompt's parent and post text again (canon defines regenerate as
rewind plus re-run, and an empty message body is refused). Fork lives on the
reply and forks from that entry. A branch pager (`‹ 1 / 2 ›`) sits above any
turn with more than one child on the log, so no reply is ever lost. A
confirmation appears only when a rewind would hide more than the reply being
regenerated, and it says "will no longer show", never "delete".

**D11. A connector attaches to an app; there are no slots.** A slot's only
payoff was name stability across a swap, which is not what the model is for.
The user attaches an installed connector to an app from the app's settings
page — that click is the consent, so there is no bind card — and each
attachment carries a `disabled` flag, absent while enabled, switchable from
the page and from the composer's `+` menu. An attachment contributes every
pinned tool of its connector, named `<connector>_<tool>`; a disabled one
contributes none. A manifest may name `recommends` — a hint the page offers,
carrying no behaviour. An app still never receives the connector list, and
revoking its permissions leaves its attachments alone: a connector the user
chose is a setting, not a grant.

**D12. The Permissions surface.** Grants group by app. `fs.read`/`fs.write`
subjects are **Local files**; `origin.read` subjects are **Websites**;
`reader` grants live in the readers section; `schedule` grants on the app's
own page; any capability without a minting path renders in an **Other** list
so a grant can never vanish from the surface. One line per grant. The global
skip toggle stays above the groups; each app's skip is in its group.

**D13. Keybindings.** `<shared>/keybindings.json`, a flat map of command id
to one canonical combination string built from `KeyboardEvent.code` with the
modifiers in the fixed order Control, Shift, Alt, Meta. A missing id uses the
code default; there is no migration. Single combinations only — no two-step
chords. A conflict blocks the save and offers one inline remedy.

**D14. Appearance.** Scheme is System, Light or Dark and always applies. A
**colourway** is a recolour: a folder `<shared>/themes/<name>/` with
`manifest.json { name }`, `light.css` and `dark.css`, each assigning tokens
only; the built-in look is the Hearthscale colourway and a few bundled
colourways ship read-only with the app. The pinned `base` of the earlier theme
format is gone. Full themes — the kind that changes radius, shadows, icons,
glass, everything — are undecided and stay in `SOMEDAY.md`; the page carries
no control for them. Glass opacity is one token and one slider. Typography is
the interface size and the chat text size. Contrast, accent picking and density
are not built.

**D15. Client preference storage.** Machine-wide client preferences live in
`<shared>/*.json` beside `appearance.json` and are read by the preload at
boot. `localStorage` holds only one window's view state (collapsed sidebar,
open projects, unread marks). There is one shell window, so no cross-window
push exists.

**D16. Selection and drag.** Shift-click extends a range; Ctrl-click toggles
one row; both stay inside one app. Drag is hand-rolled on pointer events —
every drag library sits on the HTML5 drag API, which loses events over Electron
views and never fires `dragend` for a row that unmounts under windowing. A drop
on a project files the selection; a drop between rows re-ranks it; a drop on
the app row un-files it.

**D17. The composer `+` menu.** Attach files (native dialog, silent — a named
file mints its own read grant), Attach external folder (native dialog, then
the existing `root` consent card offering read or read-and-write), and
Connectors (the app's slots with their switches, plus Manage connectors, which
opens the app's settings page).

**D18. Revoke is honest.** `POST /app/:id/revoke` drops connector bindings as
well as grants and roots, matching its own description; the implementation is
fixed rather than the text softened. Remove app is wired to it only then.

---

## 2. Build order

| #   | Slice                                                   | Items        | Size | Depends on |
| --- | ------------------------------------------------------- | ------------ | ---- | ---------- |
| 0   | This document and its pointers                          | —            | S    | —          |
| 1   | Paper cuts: the timer, missing tokens, one icon set     | C1 timer     | S/M  | —          |
| 2   | Settings as an in-window mode                           | A1, A3 label | L    | 1          |
| 3   | Permissions by app, Local files and Websites            | A2           | M    | 2          |
| 4   | Connectors page, bindings on the wire, the per-app page | A3           | L    | 3          |
| 5   | Editable keybindings                                    | A4           | M    | 2          |
| 6   | Appearance: scheme tiles, colourways, glass, typography | A5           | M/L  | 2          |
| 7   | The status line; the caret removed                      | C1           | M    | 1          |
| 8   | Regenerate, edit, fork, branch pager                    | C2           | M/L  | 1          |
| 9   | Filing: rename, pin, archive, rank; the Archive section | B5, B6, B7   | L    | 4          |
| 10  | The session status glyph                                | B3           | M    | 9          |
| 11  | Generated titles and the New session placeholder        | B4           | S/M  | 9          |
| 12  | Projects, workspaces, manifest flags                    | B1           | L    | 9, 10      |
| 13  | Multiselect, drag, manual order                         | B2           | L    | 8, 12      |
| 14  | The composer `+` menu                                   | C3           | M    | 4          |

Items are the dictated batch of 2026-09-02: A1–A5 the settings surface,
B1–B7 the sidebar, C1–C3 the transcript. Each slice is one coherent commit or
a few, verified in the running app before the next starts. Every slice that
adds or removes a `packages/ui` class or component updates
`packages/ui/CLASSES.md` and `.design-sync/config.json` in the same commit,
and rebuilds `packages/ui` — the desktop consumes `dist`, not `src`.

---

## 3. The slices

### Slice 1 — Paper cuts

**The frozen timer.** `ChatView.tsx:729` computes `elapsed` as a render-time
expression over `Date.now()`; nothing re-renders while the model thinks, so it
freezes at zero. Add a small `Elapsed` component that holds a
`useRef<HTMLSpanElement>` and one 1000 ms interval writing `textContent`
directly, so no React commit happens per second and the object-identity
memoisation at `ChatView.tsx:597` holds. The effect cleans up — `main.tsx:23`
wraps the app in `StrictMode`. Format: whole seconds under a minute, then
`Xm Ys`, then `Xh Ym`, `tabular-nums`. Delete the `elapsed` constant.

**Missing tokens.** `--bad` exists in the dark `.hs-shell` block
(`theme.css:186`) and not in the light block (from line 207), so Delete and
Remove app render untinted in light mode. `--ok` and `--warn` do not exist;
`SettingsModal.tsx:1452-1456` uses `var(--ok, #3fb950)` and
`var(--warn, #d29922)`. Add all three to both colourways and delete the hex
literals. The radial accent gradient is duplicated at `ChatView.tsx:1119`,
`1140`, `1678`, `1875` and `SettingsModal.tsx:637`, with a muted variant at
`ChatView.tsx:1158`: add `--accent-grad` and `--accent-grad-off` and replace
every call site.

**One icon set.** `CORE_PAGES` (`SettingsModal.tsx:58`) renders `ClockIcon`
from the stroked `.hs-app` set while every other page icon is a solid shell
mark. Add `ClockGlyph` to `shell-icons.tsx`, register it in
`.design-sync/config.json` with its `@category` tag, and use it.

**Verify.** Send a message and watch the seconds advance while text streams;
switch sessions mid-turn and back, and confirm the value resets. In light
mode, open a session menu and confirm Delete is red. Confirm the send and stop
buttons are unchanged after the gradient swap.

### Slice 2 — Settings as an in-window mode

**Delete `SettingsModal.tsx` whole**: the click-catcher (136-149), the
`hs-menu` card (150-170), the duplicate 46 px header and close button
(183-222). New files: `shell/settings/SettingsView.tsx` (the mode surface,
page switch, search index), `shell/settings/SettingsNav.tsx`, and
`shell/settings/pages/{General,Appearance,Permissions,Schedules,Keybindings,
Providers,Connectors,App}.tsx`. Page bodies move as they are in this slice;
slices 3 to 6 rebuild them. The `Providers` page stays read-only.

The local row vocabulary (`NavHeader`, `NavRow`, `PageTitle`, `ToggleRow`,
`ModeChip`, `InfoRow`, lines 1227-1361) moves into `packages/ui` as
`.hs-shell`-scoped inline-style components with `@category` tags and
`CLASSES.md` rows. Do not reach for the existing `SettingRow`, `Toggle` or
`SegmentedControl`: they are Tailwind, read the `.hs-app` palette and paint
gold. `ToggleRow` keeps one thing from `SettingRow` — the `comingSoon` prop
and its dim, non-responding treatment (`SettingRow.tsx:10-13`), the product's
way of showing a designed-but-unbuilt row.

**A row says what it is in its label.** A second line under a label is data
or nothing; anything else that needs saying goes behind `HelpTip`.
`SettingsSection` owns the separation between sections — a 1 px `--cardb`
rule with 40 px above and 24 px below — and takes an `action` on the heading;
it carries no mark. A
row's hairline is drawn between two rows (`.hs-setrow + .hs-setrow`), never
under the last one, so a section rule is never doubled. One `SettingsSearch`
on the shell's address-field recipe — placeholder centred, sliding left on
focus — and one `SettingsSelect` serve the whole surface; no native `<select>`
remains in settings. Every destructive action carries a mark as well as the
failure colour.

**One table of interface marks (`packages/ui/src/ui-icons.tsx`).** Every place
the interface names a topic — a nav row, an app or plugin kind — draws
`UiIcon` by role. The transcript's tool marks are not in it.

**The icons are Remix Icon.** The built-in set, shown as **Default**, is
Remix Icon — https://remixicon.com/ (Apache-2.0): fill variants by default,
line variants where a lighter mark reads better, and the four sidebar and
panel marks the shell's own rectangles. Each glyph in
`packages/ui/src/shell-icons.tsx` names its icon by its remixicon.com name,
and `scripts/remix-icons.mjs` writes the path table from the `remixicon`
package before every build. Every mark the product adds is picked on
remixicon.com and named there; nothing is drawn by hand.

**Icon sets and fonts are drop-in folders.** The only font stack in the code
is the shell's own, shown as **Default**. Every glyph in `shell-icons.tsx`
has a role name, and an icon set is a folder under
`<shared>/icons/<name>/` holding `manifest.json` (`{ "name" }`) and one
monochrome SVG per role it covers, named `<role>.svg`; each is drawn as a
mask in the text colour, and a role the folder leaves out keeps the built-in
mark. The roles: help, person, gear, dots, kebab, plus, pin, pencil, archive,
trash, chevron-right, chevron-down, laptop, cloud, check, side-wide,
side-narrow, panel-closed, panel-open, market, folder, doc, back, forward,
reload, expand, search, go, send, retry, edit, attach-plus, lock-closed,
lock-open, palette, keyboard, package, plug, clock, eye, terminal, brain, sun,
moon, chat, hammer, code, cursor, scroll, image, fork, tree-chevron,
project-open, project-closed, project-open-empty, project-closed-empty (a
project with no sessions is drawn in outline), tune, copy, close, globe. A
font is a folder
under `<shared>/fonts/<name>/` holding `manifest.json` — `name`, the `app`
stack, an optional `mono` stack, and `faces` naming font files beside it
with their family, weight and style — which the shell registers as
`@font-face` and applies through `--font-app` and `--font-mono`. The
Appearance page's **Interface** section lists Default plus whatever the two
folders hold — and, for fonts, the one folder that ships with the app:
**System**, the platform's own interface and monospace faces on every OS —
each picked on its own and applied live, written to
`appearance.json` as `icons` and `font` (folder names, or null); its
buttons open the folders. A theme brings its icons and fonts by dropping such
folders in on install. The wordmark is set in `--font-brand`, the product's
own face, and never follows the interface font; the window's caption glyphs,
the session status mark and the brand have no role in any set.

**Delete the inert toggle machinery.** `readTogs`, `TOG_DEFAULTS` and the
`shell:toggles` `localStorage` write (`SettingsModal.tsx:73-85`) are read by
nothing. The three General rows (launch at login, start minimized, automatic
updates) stay as `comingSoon` rows with no state and no write. Delete the
static `KEY_ROWS` array (64-71); slice 5 supplies the real table.

**Shell state.** Replace `settingsOpen` and `settingsPage` (`Shell.tsx:94-95`)
with one `settings: { page } | null` plus the last page remembered. The gear
toggles; `Ctrl+,` opens; Escape is two-step. The key effect at
`Shell.tsx:320-350` has no dependency array and no Escape branch; give it
both.

**Sidebar.** `SettingsNav` renders inside the same `.hs-side` wrapper so the
236 → 60 px transition survives (the widths are inline in `Sidebar.tsx` too and
must match). Top to bottom: the search field on the `hs-url` markup; a
**Settings** section (General, Appearance, Keybindings, Providers, Connectors,
Permissions, Schedules); an **Apps** section; a **Plugins** section; at the
foot, in the marketplace button's slot and style, a left-aligned **← Back**
with `BackGlyph`. The collapsed rail shows page icons and a glyph-only Back.

**Breadcrumb.** Reuse the inner-window 46 px header: the collapse toggle, a
gear glyph, "Settings" in `--mut` (opens General), the hand-rolled `/`
separator the session crumb uses, then the page name in `--text`. The model
chip and the panel toggle belong to chat and do not render here.

**Content.** One scrolling column, 30 px top, 40 px side and 36 px bottom
padding, an inner column of 720 px maximum width, centred. Hairlines change
from `var(--tipline)` to `var(--line)`; the page is no longer on a frosted
sheet.

**Search.** The input at `SettingsModal.tsx:267` has no value, handler or
state. Build one static index of `{ id, page, pageName, title, subtitle,
keywords }`: hand-written for the fixed rows, generated for apps, colourways,
connectors, schedules and grants from data already loaded. Lowercase
substring match. With text present the nav hides empty sections and the body
shows a result list instead of the page; clicking a hit opens the page and
flashes the row with a short `--hov` fade. The files filter in
`RightPanel.tsx:1684-1706` is the working reference for the field.

**The plugin label.** The Connectors page prints `published by the
<transport.app> app` (`SettingsModal.tsx:1509`). With the app catalog in hand
in the new page, print `published by the <display name> plugin` when
`isPlugin(manifest)` is true, `… app` otherwise.

The selected session, its draft and attachments, and the sidebar open state
are preserved: settings mode changes navigation only.

**Verify.** Open the right panel with a page loaded, then open settings — the
settings body is fully visible. Toggle with the gear both ways and with
`Ctrl+,`. Press Escape twice: the search clears, then settings close, and the
chat draft is intact. Collapse the sidebar inside the mode. Search "theme",
click the hit, see the page open and the row flash. Confirm the three General
rows are dim and that a fresh profile holds no `shell:toggles` key. Confirm
the browser card reads "published by the Browser plugin".

### Slice 3 — Permissions

No platform change: a `Grant` already carries `principal`, `capability`,
`subject`, `label` and `createdAt`, and `GET /grant` returns all of it.

**The split, stated exactly.** `GrantCapability`
(`packages/contract/src/platform.ts:27-35`) has eight values; five have a
minting path today — `fs.read` and `fs.write` (`server.ts:580-591` and
`mintDisclosureGrants`), `schedule` (`apps.ts:1179`), `reader`
(`apps.ts:1416`), `origin.read` (`apps.ts:1526`). `fs.*` render under **Local
files**, `origin.read` under **Websites**, `reader` only in `ReadersSection`,
`schedule` only on the app's page, and the three without a minting path
(`connector`, `sessions.spawn`, `panel.place`) in an **Other** sub-list inside
the app group — empty today; its presence is a bug signal, not a fallback.

**Delete** the flat per-app skip list (878-886) and the lumped "Folders and
files" list (888-942), which renders an origin grant as "read · chat" with a
URL in the path slot.

**Page.** Title; the sandbox's status sentence; the global skip toggle alone;
then **Access**, grouped by app: a header with the logo, the display name, a
count ("2 folders, 3 sites") and a collapse chevron; inside, the app's skip
toggle, then the sub-lists, which fold away (animated, the sidebar's grid
fold) while the skip is on and return when it is off — the app's own page
folds its lists and its revoke button the same way. A group is drawn only once
the skip state is known, so opening a page shows the fold settled rather than
playing the collapse. A sub-list's caption is plain sentence-case text with no
count. One 24 px line per grant: the site's own favicon (fetched from the site
once by the main process, kept under `<userData>/favicons`, the globe when a
site offers none) or the machine's own icon for the path (the folder glyph when
it has none), then subject, chip,
date, and a Revoke button on hover or focus. The subject is truncated in the
middle (drive root, ellipsis, last two segments; `~` for home; mono); an
origin drops its scheme. The grant label is the row's `title`, not a second
line. Each sub-list shows at most eight rows, then "Show all (N)". Groups past
the first six collapse by default. One filter field at the head of Access
matches app name, path and origin, hides empty groups and expands groups with
hits. The React key stays the composite of principal, capability and
subject.

"Grant a folder" sits on the filter's line, at its end, as a plain button
rather than the page's primary; the picker opens above the groups. Both require an explicit app — the route defaults the app to
`chat` (`server.ts:584`) and the picker to the first app, and both invented
defaults go. The Websites list gets an honest empty line on a fresh install.

Extract `GrantGroups({ appId? })`: with no id it renders every group; with an
id it renders one app's sub-lists bare. Slice 4 reuses it.

**Verify.** Grant two folders to chat and one to another app; sign in to a
site through the browser plugin. Each grant sits under the right app in the
right sub-list, on one line, with the full path in the tooltip. Grant nine
folders to one app and see "Show all (9)". Revoke one and confirm the tool is
refused afterwards. Filter by app name and by a path fragment. Check the empty
Websites state on a fresh profile and light mode.

### Slice 4 — Connectors and the per-app page

**Attachments on the wire.** They live in `<data>/connector-grants.json` as
`{ app, connector, disabled? }` and ride `ConnectorSupervisor.info()` as
`bindings`. `PUT /connector/attach/:app/:connector` attaches,
`DELETE` detaches and `PATCH { disabled }` switches. `setAttached` is the one
writer. A disabled attachment yields no tools when the app's tool set is
composed. Lift the 2 s connectors poll so the per-app page shares it.

**Honest revoke (D18).** `apps.revoke` (`apps.ts:435-444`) loops
`grants.list()` and drops only Grant records. `AppSupervisorOptions` already
holds `connectors` (`apps.ts:143`): add `unbindApp(app)` to the supervisor —
drop every binding whose `app` matches, persist, emit `connector/status` —
and call it from `revoke` before the authority append. Then wire **Remove app**
at `Shell.tsx:759`.

**The Connectors page** stays the home of MCP and first-party connectors that
every app can use. It lists one row per connector — a mark, the name, the tool
count, which apps have it attached, and its state — grouped by origin:
installed by you, or published by one of your apps. A row opens its own page,
`connectors/<id>`, which the breadcrumb names and walks back from, holding
an information table (transport, where it runs, tools and token cost, the
apps using it), the tools it offers with their descriptions, and install,
login, reconnect, disconnect and remove gathered under Manage. A connector
ships no image, so its initial stands for it and one an app publishes takes the
plug; no category taxonomy is invented, because no field carries one.

**The per-app page** replaces the body at `SettingsModal.tsx:487-557`.
Sections: (1) header — logo, name, version, state chip, description; (2)
About — the `disclosureLines`, and for a disabled app an Enable button at the
foot, which lets the separate enable overlay (563-647) be deleted with its
inline gold gradient; (3) Permissions — the app's skip toggle,
`GrantGroups({ appId })`, and "Revoke every permission of this app"; (4)
Connectors — one row per attached connector with its pinned tool count, an
**enabled switch** and a Detach action, and an **Attach a connector** picker on
the section heading listing what is installed and not yet attached; not
rendered for plugins, which cannot consume; (5)
Publishes — for a plugin, the connector it provides, its state and the apps
bound to it; (6) Schedules — the app's rows, read-only; (7) Archive — arrives
in slice 9; (8) Sessions and Danger — count and bytes, "Delete every session
of this app" over `DELETE /session?app=` (`server.ts:333`), and Disable.
`api.ts` gains `deleteSessionsOfApp(app)`.

`contributes.settings` (`PLATFORM.md` §7.2; `app.ts:65`) has no producer and
no renderer; the page ships without it and its slot is between About and
Permissions when the first app declares it.

**Verify.** Chat's page lists the browser as attached. Switch it off and
confirm the next turn has no browser tools; switch it on and
they return without a new bind card. Unbind and confirm the bind card appears
again on the next start. The browser's page shows its published connector and
that chat binds it. Remove a test app and confirm both its grants and its
bindings are gone.

### Slice 5 — Keybindings

**One canonical form.** `shell/keybindings.ts` exports a function that turns
a keyboard event into a canonical string from `event.code` (the physical key,
layout-independent) and the modifiers in the fixed order Control, Shift, Alt,
Meta. The dispatcher and the recorder call the same function.

**Dispatch.** `Shell.tsx:320-350` becomes a lookup in one merged table of
code defaults and user overrides, with a dependency array.

**Persistence.** `<shared>/keybindings.json`, a flat map of command id to
canonical string, or `null` for explicitly unbound. The preload reads it at
boot beside `appearance.json` (`preload/index.ts:20`) and exposes a read/write
pair. The settings page writes the file and updates its own in-process table
at once. A change made by hand while the app runs applies at the next launch,
and the page says so in one line. A command id missing from the file uses its
code default — that is the whole migration story.

**Recorder.** Clicking a row's chip swaps it for a recording pill filled with
`--barbg` and outlined 1 px in `--mut` (the shell's own focus vocabulary,
`theme.css:575-578`; there is no gold focus ring in the shell). Every keydown
calls `preventDefault`. A modifier-only press updates the pill text and does
not save; the first non-modifier key commits on keydown. Escape with no
modifier cancels, and Escape can never be bound.

**Conflict.** Look the combination up before saving; on a clash keep the row
pending and show one inline line, "Already used by <Command>", with one
action, "Use here instead", which finishes the rebind and sets the other
command to Not set. Never a toast, never a modal.

**Reset and unbind.** A per-row Reset appears only when the row differs from
its default and deletes that id from the file. A page-level "Reset all to
defaults" clears the file. A hover cross on the chip sets an explicit null,
rendered as a dashed "Not set" chip.

**Page.** The real table replaces the deleted `KEY_ROWS`. Fix the wrong "Open
file / Ctrl+P" label — the handler opens a Files panel tab. Chip text uses the
mono caption treatment. A search field matches label and rendered key.

**Verify.** Rebind the sidebar toggle and confirm the new combination works at
once and the old does not. Bind a combination already in use, see the inline
conflict, take it, and confirm the other row reads Not set. Unbind a row and
confirm the action is unreachable. Reset one row and reset all. Restart and
confirm the overrides survive. Switch Windows to a non-US layout and confirm a
bound combination still fires on the same physical key.

### Slice 6 — Appearance

**Scheme.** Three tiles — System, Light, Dark — each a small drawing of the
shell (title strip, sidebar block, content block, two text bars, one accent
dot) painted from that palette's tokens. System already works end to end
(`Scheme` includes it, the file reader defaults to it, the main process maps
it to the native theme source, `ThemeRoot` resolves the media query); only
`applyAppearance`'s type (`'dark' | 'light'`) and the third tile are missing.

**Colourways (D14).** Replace the theme format in
`apps/desktop/src/shared/appearance.ts`: `loadTheme` returns `{ name, light:
css, dark: css }` from `manifest.json { name }`, `light.css` and `dark.css`;
the `base` field and `LoadedTheme.base` are deleted. `ThemeRoot` drops
`themeBase` and injects the stylesheet for the resolved scheme. The main
process's frame colour resolver (`themeColor`) reads the stylesheet for the
resolved scheme. `listThemes` merges `<shared>/themes` with the bundled
folder `apps/desktop/resources/themes/`, which ships three read-only
colourways beside the built-in Hearthscale look — a warm, a cool and a green
one, each a token-only pair. **Light and dark are chosen independently**: the
preference holds one colourway folder per scheme (`light`, `dark`), the theme
root takes either sheet on its own, the window frame follows the scheme's own
colourway, and hearthd resolves the same two folders. A colourway tile shows
two orbs, each fading from the palette's accent through its window into its
background, with a sun or a moon at the corner naming the scheme; each orb is
picked on its own, so Ember's dark may sit beside Moss's light. Only the orb
carries the selection ring — a selection, which is what the accent is for —
never the tile; the ring stands 5 px off the orb. An orb grows a little under
the pointer and a little more once picked; a tile deepens under the pointer.
The built-in look is the first tile with both folders null.

**Making one (D14).** The last tile in the grid is a maker: two empty orbs, each
with its scheme's mark and a plus. Picking one opens the picker — hue,
saturation and lightness strips — on that scheme alone, starting from the
built-in accent; the other orb is picked after, and the picker moves between
the two by clicking them, the orb being edited wearing the ring. Only the
schemes picked so far preview on the shell, so a light pick leaves the dark
scheme on its saved colourway, and the scheme tiles keep the draft alive so it
can be seen in both. No other orb carries a ring while a draft is open. Save
needs a name and both colours; Cancel, a pick on another colourway, or a press
anywhere else abandons the draft and puts the saved look back. Save writes a
real colourway folder to
`<shared>/themes/<name>/`:
`manifest.json`, `light.css` and `dark.css`, on the same selector and token
set a hand-authored one uses, so the loader cannot tell them apart. The
generator is `apps/desktop/src/shared/colourway.ts`: the three bundled
colourways are one palette with the hue rotated, so every token sits at a
fixed lightness with a saturation that is a fixed share of the accent's, and a
seed plus that ladder reproduces one to within about two lightness points. A
colourway the user made carries a remove control; a bundled one does not.
Hand-authoring still works and the section's "Themes folder" button opens the
folder. A
colourway only recolours: no radius, no spacing, no layout. A full theme
editor over the whole palette is part of the undecided theme system.

**Glass opacity.** One slider (40–100 %) writes `glass` into
`appearance.json`, and every glass surface follows the factor it becomes: the
sheet (`--glass`), menus and cards (`--tipbg`), the inner window (`--wino`
over `--win`, opaque at the designed look and thinning below it) and the film
the composer and the panel float on (`--pane`, thinning below and thickening
above).

**Typography.** Interface size and chat text size, each a small stepper with a
preview line, written into `appearance.json` as `uiSize` and `chatSize` and
applied as two tokens on the shell root.

**Not on the page.** Contrast (needs colour math over every token; nothing to
hang it on until themes are decided), density (row heights are inline numbers
across three files and are a separate cleanup), window materials.

**Verify.** Set System and change the Windows theme; the frame and the shell
follow live. Pick a bundled colourway, then switch scheme, and confirm both
palettes render and the frame colour follows. Drop a colourway folder into
`<shared>/themes` while the app runs and confirm a tile appears. Move the
glass slider and watch menus and the composer change. Change both sizes and
confirm chat text and the sidebar scale independently. Restart and confirm all
of it persists.

### Slice 7 — The status line

**The sweep, in `theme.css`.** Three classes: `hs-shimmer` (the wrapper,
`position: relative; overflow: hidden; width: fit-content`), `hs-shimmer-text`
(the base copy in `var(--mut)`), and `hs-shimmer-hi` (an absolutely positioned
duplicate in `var(--text)` carrying a moving soft-edged `mask-image` band of
about 72 px with symmetric stops, on an outer span translating +100 % and an
inner span translating −100 % over the same 2.2 s linear loop, so the text
stays still and only the band sweeps). A `prefers-reduced-motion` rule hides
the highlight layer. Delete the orphan `@keyframes hs-think-dot`
(`theme.css:663`) and its `CLASSES.md:53` row; add the three new rows.

**`packages/ui/src/LiveStatus.tsx`, new.** Inline-style, `.hs-shell` tokens,
props `label`, `icon`, `failed`, `role="status"`. Not `WorkingStatus`: it
wraps `HearthPulse`, whose bars are hard-coded gold; it stays for the
surfaces that want the mark.

**Icons.** The transcript's marks come from Lucide (ISC) through `ChatIcon`
in `packages/ui/src/chat-icons.tsx`, 16 px at a 1.8 stroke, in a 24 px well —
the set T3 Code's transcript uses: eye (read, show, the page's state),
square-pen (write, edit), terminal (run), image, globe (navigate, web search),
mouse-pointer-click, keyboard, move-vertical (scroll), search (find),
chevron-down, check, code, clock, camera and x for the browser family; wrench
for an unknown tool, hammer for a summary of mixed work, circle-alert for a
failed call, brain for thinking. A connector's tools arrive as
`<connector>_<tool>` and resolve on the part after the connector's name. These
tool marks are the transcript's own vocabulary; the interface's marks are a
separate table.

**The turn's time.** Every assistant turn opens with a time line under a
hairline: "Working for 38s" ticking while it runs, "Worked for 9m 51s" once it
has settled — the span from the prompt to the last entry before the next
prompt, carried by the first reply after it. Step rows and the summary row are
24 px tall with 13.5 px words; the summary row wears the one kind's mark (or
the hammer), toggles the steps, and carries no chevron; a step row's chevron
opens its arguments and result.

**The transcript.** Delete the indicator block at `ChatView.tsx:825-842` (a
6 px `var(--accent)` dot on `hsWork`) and the running tool-line dot at
1415-1425. Render one `LiveStatus` line with the `Elapsed` component from
slice 1 as a separate non-shimmering span. Replace `toolLabel`
(`ChatView.tsx:224-237`), which emits log-line text, with a verb table keyed
by lifecycle: read → Reading/Read, write → Writing/Wrote, edit →
Editing/Edited, bash → Running/Ran, create_image → Creating/Created, anything
else → the tool's own name; the subject is the basename from the existing
`pathOf` for file tools and the first token of `command` for shell. No
platform change: `server.ts:1431-1443` emits the assistant entry with
`toolCalls[].arguments` before `loop.ts:158` gates and `loop.ts:170` executes,
and `ChatView.tsx:506-521` already builds `liveTools` from it. The gate at
`ChatView.tsx:825` excludes `streamText` and `ask` but not `liveTools.length`,
so two marks can pulse at once; exclude it.

**The caret.** Delete `.hs-caret` and its comment block (`theme.css:685-703`)
and the caret span in the transcript.

**The settled turn** says what it did, counted by kind: "Read 3 files",
"Changed 2 files and ran a command", "Browsed 4 times". Files count once
however many calls touched them. Two parts join with "and", three or more with
commas and a final "and".

**Verify.** Send a prompt that reads a file: "Reading store.ts" with the eye
mark, the sweep runs without the text moving, the seconds tick, and exactly
one live mark is on screen. Run a shell command; the phrase names the program
with the terminal mark. Write a file; the pencil mark. Dark and light: the
highlight is `var(--text)`. Turn off Windows animations and confirm the
highlight layer disappears. No gold in the transcript status, no caret. Grep
`CLASSES.md` for `hs-think-dot` and get nothing.

### Slice 8 — Regenerate, edit, fork, branch pager

The platform half exists and is unreachable: `POST /session/:id/leaf`
(`server.ts:434-457`, 409 on `turn-running` and `stale-leaf`), `POST
/session/:id/fork` (459-466), `PATCH /session/:id` (491-505). `api.ts` has a
client for none; `sendMessage` (`api.ts:109`) does not send `expectedLeaf`.

**`api.ts`** gains `setLeaf(id, { leaf, expectedLeaf })`, `forkSession(id,
{ leaf })`, `patchSession(id, body)`; `sendMessage` sends `expectedLeaf`.

**Fork takes a target.** `store.fork(id)`
(`packages/agent/src/session/store.ts:445`) always forks `pathTo(state,
state.leaf)`; widen it and the route to an optional entry id validated like
the leaf route.

**The user bubble.** `ShellMsg` (266-274) and `turnsFromEntries` (336-377)
must carry `parentId`; the raw `entries` state (380) holds it. `UserBubble`
(1200) gains Regenerate and Edit. Regenerate: rewind to the prompt's parent,
post the same text. Edit: an inline auto-sizing textarea with the composer's
key rules (Enter submits, Shift+Enter newline, Escape cancels), then rewind
plus a new user entry.

**The reply.** Delete the inert `RetryGlyph` span (`ChatView.tsx:1377-1389`);
put a new `ForkGlyph` there. On success refresh the list and select the new
session — nothing navigates on `session/created` today. Render
`SessionSummary.forkedFrom` as a "Forked from <title>" line at the top.

**The branch pager.** `GET /session/:id/entries` returns the whole log
(`server.ts:353-371`), so the renderer can find every child of a user entry.
Above a turn whose prompt has more than one assistant child, render `‹ n / N
›`; choosing another child sets the leaf to that branch's tip (walk down the
latest child at each step). Nothing is copied or moved; it is one `leaf` call.

**The confirmation.** `ShellConfirm` in `packages/ui`, `.hs-shell`-scoped,
inline-style, title, body, cancel and one destructive action painted from
`--bad` (the `.hs-app` `Modal` reads tokens that do not exist in the shell,
`Modal.tsx:35-37`). Shown only when entries after the target on the leaf path
exceed the reply being regenerated: "Regenerating from here starts a new
reply. The N messages after it will no longer show in this conversation; the
pager above brings them back." Fork never confirms.

**Guards.** Hide the actions while `running` and on synthetic turn ids (`p0`,
`p1`, `live`). A 409 from a turn started elsewhere shows an inline line.
Delete the dead props `refreshSessions` (`ChatView.tsx:320`) and
`ctxMenuOpen` (325).

**Verify.** Regenerate the last prompt: no confirmation, a new reply, and a
`‹ 1 / 2 ›` pager above it that flips between the two. Regenerate three
prompts back: the confirmation names the count; accept, and the transcript
truncates while the log grows; flip back with the pager and the old branch
returns whole. Edit an old prompt. Fork a mid-conversation reply: a new
session appears, is selected, shows "Forked from", and the source is
unchanged. Start a turn and confirm the actions hide. Light mode: the
destructive button is red.

### Slice 9 — Filing

The smallest probe of the projects data model: log entry → `applyEntry` →
`row()` → index column → route → event → sidebar, with simple fields, before
slice 12 builds folders on the same rails.

**Rename.** `Shell.tsx:778` Rename is `onClick={closeMenus}`. Shell holds
`renaming: string | null`; the row's title span swaps for a borderless input
at the same metrics, autofocused and selected. Enter commits, Escape cancels,
blur commits when non-empty and cancels when empty.

**The entry.** `packages/contract/src/platform.ts` gains `FilingEntry
{ type: 'filing'; project: string | null; pinned: boolean; archived: boolean;
rank: number }` in the `SessionEntry` union; `SessionSummary` gains the four
fields. `store.ts` folds it in `applyEntry` (540) and projects it in `row()`
(172-189); the fork filter (449) keeps copying only `title` and `settings`.
`index-db.ts` gains four columns, `FORMAT` goes 1 → 2 (line 12), `list()`
orders `pinned DESC, rank DESC` (157) and excludes archived unless asked. A
session without a filing entry reports `rank` as its `createdAt` in
milliseconds, so the order is newest-first until someone drags.

**Routes.** `PATCH /session/:id` widens from `{ title }` to `{ title?,
project?, pinned?, archived?, rank? }`; the non-empty-title guard is replaced.
`title` keeps appending a `title` entry; the others read the summary,
overwrite the named keys and append one complete `filing` entry. Both keep
`emitEntry` and `session/updated` (`Shell.tsx:118-127` already refetches one
summary on it). `GET /session` gains `archived`.

**Sidebar and Shell.** The hover `PinGlyph` (`Sidebar.tsx:343-355`), whose
only handler is `stopPropagation`, becomes the one-click pin and stays visible
in `--dim` when set. The menu items at `Shell.tsx:779-780` become real. One
shared comparator replaces both `sessionsOf` (`Sidebar.tsx:73`) and the
reducer at `Shell.tsx:121-124`: drop archived, pinned first, then rank
descending.

**Archive.** `ArchiveSection`, its own component, mounts on the per-app page
from slice 4: `GET /session?app=&archived=true`, Restore and Delete per row.
Without it archive is a one-way door.

**Verify.** Rename inline; cancel with Escape; commit with Enter; the crumb
updates and the title survives a restart. Pin two sessions and confirm they
hold the top through a new turn in a third. Archive one: it leaves the sidebar
and appears under the app's Archive section; restore it and it returns to its
place. Then delete `index.db` (and `-wal`, `-shm`) by hand and relaunch: every
pin, rename and archive must come back — the only test that proves the log,
not the index, is the record.

### Slice 10 — The session status glyph

**Platform.** `GET /hello` gains `running: string[]` from the `active` map
(`server.ts:181`); `PlatformHello` (`platform.ts:480-499`) gains the field.

**Shell.** `running: Set<string>` fed by `turn/started` and `turn/finished`
on the existing fan-out (114-169), seeded from `hello` and re-seeded on
reconnect (164-167). `unread: Set<string>` filled when `turn/finished` names a
session that is not selected, cleared in `openSession`, persisted to
`localStorage['shell:unread']`, pruned on `session/deleted`, on a
`session/updated` summary that is archived, and on load by intersecting with
the listed ids.

**Glyph.** `SessionStatusGlyph` in `shell-icons.tsx`, 14 px, three states:
rest — an empty ring, radius 2.6, stroke 1.1, `var(--capt)`; working — the
ring plus a 90-degree arc in `var(--mut)` rotating with a new `hs-spin`
keyframe, 0.9 s linear; unread — a filled dot, radius 2.6, `var(--text)`,
cross-fading over about 140 ms. `StatusDot` and `PinnedIcon` are gold and are
not reused.

**Sidebar.** Delete the guide line — the absolutely positioned span at
`Sidebar.tsx:280-291` (`left: 10`, `width: 2`, `var(--sline)`); leave the
marketplace foot (405-430) alone. Every session row gets a 20 px leading glyph
well centred on the 28 px row, its left edge on the app row's logo box so the
mark, the folder and the app logo share one column (`Sidebar.tsx:307`; the windowing pitch `ROW =
29` at line 76 is 28 plus the 1 px gap at 276, and neither changes). Title
padding drops from 8 to 4. The well always renders.

**Verify.** Open two sessions; start a turn in the unselected one and watch
ring → arc → dot; open it and the dot clears. Restart mid-turn and confirm
the arc is correct at once. Leave a session unread, delete it from another
surface, and confirm `shell:unread` drops its id after a reload. Both
colourways: the dot must not read as disabled.

### Slice 11 — Generated titles and the placeholder

**The placeholder.** `SessionSummary.title` is empty until a `title` entry
exists; `store.ts:561` stops deriving it from the first message (`preview`
keeps the clip). The sidebar, the crumb and the Archive section render an
empty title as **New session** in `--mut`.

**The titler.** `maybeTitle`, modelled on `compaction.ts:71-83` (the one-shot
non-streaming precedent), invoked from `runSessionTurn`'s `finally` after
`turn/finished` and `session/updated` are emitted, as a detached promise with
its own `AbortController` and a short total deadline (`LoopbackProvider` has a
60 s idle deadline and no total one). Runs only when the session has no
`title` entry, and checks again immediately before the append. Model:
`models.summaryModel`, resolved by `options.inference.ensure()` at
`server.ts:1292` and read at 1341 and 479. Input: the first user text up to
600 characters plus the first reply up to 300 (a content-free opener such as
"hi" gets its topic from the reply). Output: plain text; always post-process —
trim, strip wrapping quotes, strip a leading `Title:`, strip trailing
punctuation, collapse whitespace, cut to three words and then to 32
characters at a word boundary. An empty result writes nothing. Write path: the
three calls the PATCH route makes. Runs after the reply, not in parallel — the
inference plane is one engine and a second completion competes with the
user's turn.

**Verify.** Start a chat: the row reads New session, then a two- or
three-word title lands a moment after the first reply. Start one with "hi";
the title names what the reply was about. Rename by hand during the first
turn; the titler never overwrites it. Stop hearthd, start a chat; the row stays
New session, no error card, `turn/finished` arrives promptly; restart hearthd,
send a second message, and the title lands.

### Slice 12 — Projects

**The row model first.** `Sidebar.tsx:75-103` windows one app's sessions as a
contiguous block of 29 px rows from one ref; project headers and nested groups
break that arithmetic silently. Build one flattened row array per app block —
kinds `app`, `project`, `session` — with a prefix-sum offset table, and window
over that.

**Manifest (D6).** `packages/contract/src/app.ts` gains `sessions?: 'many' |
'one'` and `projects?: boolean`; the validator refuses `projects` without
`'many'`, and `agent` without `sessions`. `bundled/chat/app.json` declares
`sessions: 'many'`, `projects: true`, and discloses `~/Hearthscale/Chat`.
`Shell.tsx:245` stops deriving `hasSessions` from `agent`; a `'one'` app
navigates straight into its single session, with no list and no `+`.

**Workspaces (D5).** The platform mints `~/Hearthscale/<App name>/` on enable
for an app with `projects: true` (the disclosed path), and `~/Hearthscale/<App
name>/<Project name>/` on project creation. A session's workspace is resolved
by the platform from `filing.project`; `ctx.tools.shell('workspace')` roots at
it per session, and `ctx.session(...)` exposes `{ workspace, project:
{ name, instructions } | null }` to the app. The chat backend replaces the
`roots.find(... 'Hearthscale')` lookup with the workspace, and its persona
names the folder dynamically. The sandbox stamps the session's workspace
folder (small; the home-root timeout does not recur). The existing `project`
prompt-layer example in `PLATFORM.md` §7.3 is renamed `workspace`; the chat
app adds a `project` layer that carries the instructions when present.

**The store.** `packages/platform/src/projects.ts`, one class over
`<data>/projects.json` modelled on `trust.ts`, wired in `boot.ts`. Routes
`GET /project`, `POST /project`, `PATCH /project/:id` (name, instructions,
rank), `DELETE /project/:id` (un-files members, leaves the folder). A transient
`project/changed` event. Rename renames the folder; a name that is not a valid
folder name is refused with a 400 the row shows inline.

**The folder glyph.** `ProjectGlyph` in `shell-icons.tsx`, 20 × 20, solid,
`data-open` on the root: a static back plate reusing the `FolderGlyph` path
plus a front flap that, on open, takes a small upward translate, an 11-degree
skew and a slight vertical scale, `transform-box: fill-box`, origin bottom
left, over 0.16 s with the same cubic-bezier the `.hs-sess` grid expansion
uses, so flap and list open as one motion. A reduced-motion rule. No chevron.

**Sidebar and Shell.** Project rows are 30 px, above the app's loose sessions,
ordered by rank. A click anywhere toggles and never navigates. Inside a
project: pinned first, then rank. The app row's `+` opens a `MenuSurface` with
"New session" and "New project"; a project row carries its own `+` that
creates a session inside it. "New project" inserts a row already in the
slice 9 inline editor; Escape discards without writing. A project row's menu
has Rename, Instructions (a small sheet with one textarea), Open folder, and
Delete. Expansion state goes in `localStorage['shell:openProjects']`.

**Verify.** Create a project; the folder appears under `~/Hearthscale/Chat/`.
Rename it and watch the folder rename. Give it instructions, start a session
inside it, and confirm the agent follows them and its shell runs in the
project folder (`pwd`). Drop a file into the folder and ask about it. Delete
the project: the members return to the loose list, none is deleted, the
folder stays. Scroll a list past 60 sessions with a project present and
confirm the window lands on the row under the cursor. Restart and force an
index rebuild; membership survives.

### Slice 13 — Multiselect, drag, manual order

**Probe first.** An app realm is a native `WebContentsView`
(`apps/desktop/src/main/realms.ts`); the right panel is a real `<webview>`
(`RightPanel.tsx:1069`, `1588`). Confirm whether the renderer keeps receiving
pointer events over each during a drag before building on it. Every drop
target lives inside the sidebar column; a `data-sdrag` attribute on the shell
root sets `pointer-events: none` on `webview` for the duration, mirroring the
existing `data-rdrag` rule; a drag whose pointer leaves the DOM cancels
cleanly.

**The drag.** Hand-rolled on pointer events, mirroring `startResize`
(`RightPanel.tsx:270-291`). `mousedown` records position and ids; a move over
4 px arms it, so an unarmed mouseup is an ordinary click. On arm: grabbing
cursor, no text selection, the shell attribute set, a fixed-position ghost at
cursor + 12 px with `pointer-events: none` showing the title or "3 sessions".
Hit-test per move with `document.elementFromPoint(...).closest('[data-drop]')`.
Targets: `project:<id>` (file into it; highlight the whole row with the
selection fill and a 1 px inset outline in `--mut`), `app:<id>` (un-file), and
`between:<id>` (a 2 px insertion line between two rows in the same list, which
sets `rank` to the midpoint; when the midpoint equals a neighbour, re-rank the
visible list with integer spacing). Spring-load a collapsed project held for
600 ms. Auto-scroll within 24 px of an edge. Union the dragged indices into
the visible window so a source row cannot unmount.

**Selection.** One `Set<string>` plus an anchor in Shell. Plain click selects
one and opens it. Shift-click extends from the anchor across the visible
flattened order; Ctrl-click toggles one row. Both stay inside one app. With
more than one row selected, a 28 px bar at the foot of the app's block shows
"N selected", Move to, Archive, Delete (the slice 8 `ShellConfirm`). Escape, a
plain click, or switching apps clears it. Dragging a selected row carries the
selection; dragging an unselected row drops the selection and carries that
row.

A drop applies one `PATCH` per session.

**Verify.** Drag one session into a project and back onto the app row. Drag a
session above another and confirm the order survives a restart and an index
rebuild. Shift-select four, Ctrl-toggle one off, drag the rest together. Delete
a selection through the shared confirm. Hold over a collapsed project and
watch it spring open. Drag while scrolled past 60 rows. Open the right panel
with a page loaded and drag across it; the gesture completes or cancels and
never sticks.

### Slice 14 — The composer `+` menu

Replace the inert `AttachPlusGlyph` span (`ChatView.tsx:1080-1093`) with a
button that opens a `MenuSurface` through the shell's `anchorFrom` and
mouse-leave dismissal. Items, in order:

**Attach files.** A main-process IPC around the open dialog (files,
multi-select); no dialog bridge exists in the preload today. Each path goes
through the existing `attachFile` path and becomes the same removable chip;
the user-entry writer mints the per-file read grant it already mints. Silent.

**Attach external folder.** The same dialog with the directory property; the
path goes to the platform, which re-resolves it and raises the `root` card
offering read or read-and-write (`PLATFORM.md` §4.3). A folder is a larger
authority than one named file, so it asks.

**Connectors.** A submenu with one row per attached connector of the app — its
name, its tool count and the same enabled switch the per-app page has — and a
last row, **Manage connectors**, that opens the app's settings page. This is
the app's attachment set, reachable from any of its sessions; nothing is per
session.

**Verify.** Pick two files: both chips appear, both reach the model, the
grant list shows two labelled read grants. Pick a folder: the root card
appears; denying grants nothing. Open the connectors submenu, switch the
browser off, send a prompt that needs it, and confirm the agent has no browser
tools; switch it on and they return. Manage connectors lands on the chat page
at the Connectors section.

---

## 4. Not built, with the trigger that changes it

| Item                                                                       | Trigger                                                                                                                                                                                                      |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| App-declared settings fields (`contributes.settings`)                      | The first app declares it. The contract field exists (`app.ts:65`) and canon decides it (`PLATFORM.md` §7.2); nothing produces or renders it. Its slot is between About and Permissions on the per-app page. |
| Running or unread roll-up on a collapsed project row                       | D8 says a project shows its folder only. Revisit if a running session inside a closed folder gets lost. The data is already in Shell.                                                                        |
| Full themes (radius, shadows, icons, glass, everything) and a theme editor | The theme system in `SOMEDAY.md` is decided. The Appearance page then gains its section.                                                                                                                     |
| Contrast, density, window materials                                        | The theme system is decided; row heights are tokenised.                                                                                                                                                      |
| Cross-surface unread state                                                 | A second paired surface ships; it needs a read cursor per surface and session.                                                                                                                               |
| Bulk session `PATCH`                                                       | Moving more than about twenty sessions at once feels slow.                                                                                                                                                   |
| Project memory                                                             | The account-wide memory app (`PLATFORM.md` §11).                                                                                                                                                             |

Rejected, not deferred: nested projects, cross-app projects, two-step chord
keybindings, a per-session connector picker, gold on default status marks.

---

## 5. Research digest

The load-bearing findings behind the designs, so they are not re-argued.

- A working shimmer is a masked duplicate layer, not a `background-clip`
  gradient: it keeps a real resting colour, survives reduced motion cleanly,
  and lets an icon shimmer with the words. An elapsed timer writes
  `textContent` from a ref on a one-second interval so it never forces a React
  commit while a reply streams. Status phrases are a present participle plus a
  subject, keyed by lifecycle, falling back to naming the program. Shipping
  chat products keep their status dots at the foreground token, never the
  brand colour.
- Atlassian documents that a draggable which unmounts mid-drag never raises
  `dragend` under the HTML5 drag API; Electron issues 18226 and 8667 record
  drag events stopping over a webview. Every drag library sits on that API.
- ChatGPT and Claude keep projects one level deep on purpose; both give a
  project instructions and knowledge; both keep project memory separate.
  Finder's spring-loaded folders make a drop into a collapsed folder possible
  without a second gesture; Finder and Explorer highlight the whole destination
  row for a move and show an insertion line only where the user controls
  order.
- Slack and Discord keep two unread levels visually distinct, and users
  complain when both are painted red. One neutral dot.
- Jan's v0.8.3 changelog and LibreChat both record auto-titling overwriting a
  manual rename; hence the double check before the append. Open WebUI titles
  after the reply on a separate task model; LibreChat titles in parallel to
  cut wait time. The single-engine inference plane decides for after.
- VS Code's recorder shows the combination live and confirms with Enter;
  Raycast saves on the first complete combination; Discord needs a manual stop
  because push-to-talk has no end. For single combinations the first
  non-modifier keydown is the end. Obsidian ships without conflict warnings and
  macOS silently shadows the older shortcut; both are anti-patterns the inline
  conflict line avoids. `KeyboardEvent.code` names the physical key;
  `keyCode` is deprecated and breaks non-US layouts.
- Warp shows themes as preview tiles with a separate OS-sync toggle; T3 Code
  shows a colourway as a light and a dark swatch. Discord's settings can lose
  their close control at the minimum window size, which is why the settings
  mode carries a permanent Back control.
- Android shows permissions in both directions — app-first and
  permission-first — with one row per permission and the detail behind a tap;
  one `GrantGroups` component renders both directions here.
