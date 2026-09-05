# 08 — Settings and UI polish

Category plan for the pre-launch master plan. Written 2026-09-05 against branch
`feat/greenfield`, HEAD `f7fbde2`. Repository:
`C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale`. Every path below is
repo-relative to that root unless it is written in full.

This is a plan. It contains no implementation code. Simon reads and amends it
before any build starts.

---

## The ask

> resort settings menu, break down into "general" settings, integrations (connectors, skills), apps, plugins

> small UI improvements to the chat/ composer in how files Attachements are displayed

> when switching between apps and plugins in the settings, you can see that the names and logos are not in the same space, they should always stay anchored in the same spot even when one has a longer description as they are at the very top, needs to be fixed.

---

## Where we stand

Drawn from `_research/codebase-desktop-shell.md` (§6, §8, §11, Findings 1, 6, 10,
11, 12, 19), `_research/codebase-design-system.md` (§2, §4.3, §10) and
`_research/codebase-canon-digest.md` (§8, §9), plus direct reads of the files
named below.

### The settings nav today

`apps/desktop/src/renderer/src/shell/settings/corePages.tsx:9-17` holds
`CORE_PAGES`, a **flat array with no group field**:

| id | name | `UiIcon` role |
| --- | --- | --- |
| `general` | General | `general` |
| `appearance` | Appearance | `appearance` |
| `keys` | Keybindings | `keybindings` |
| `providers` | Providers | `providers` |
| `connectors` | Connectors | `connectors` |
| `permissions` | Permissions | `permissions` |
| `schedules` | Schedules | `schedules` |

`settings/SettingsNav.tsx` builds three lists and draws three headers, each
hard-coded and each guarded by a length test:

- `coreRows = CORE_PAGES.filter(show)` → header `Settings` (line 145)
- `appRows` = catalog entries where `!isPlugin(manifest)` → header `Apps` (155)
- `pluginRows` = catalog entries where `isPlugin(manifest)` → header `Plugins` (165)

The collapsed rail (lines 37-113) draws `coreRows` and then
`[...appRows, ...pluginRows]` as 38×34 icon boxes with **no group boundary of
any kind**. The expanded column is `width: 236` (line 119) and the rail is
`width: 60` (line 61); `.hs-side` in `packages/ui/src/theme.css:415-421` already
sets both, so the two inline numbers restate their own parent and
`Sidebar.tsx:437,836` restates them again.

`settings/SettingsView.tsx:140-160` is the page ladder — a string chain
`general | appearance | keys | providers | connectors[/<id>] | permissions |
schedules`, falling through to `appOfPage(...)` → `<AppPage>`. The breadcrumb at
`:95-101` splits the page id on `/` and special-cases exactly one value:

```ts
const [root, connector] = props.page.split('/');
const trail = props.hits
  ? [{ name: 'Search' }]
  : connector
    ? [{ name: 'Connectors', page: 'connectors' }, { name: connector }]
    : [{ name: pageName(props.page, props.apps) }];
```

**`connectors/<id>` is the only two-level page id the breadcrumb understands.**

`settings/search.ts` hand-writes the General and Appearance hits in `FIXED` and
generates the rest from apps, connectors, grants, schedules and `COMMANDS`.
`Shell.tsx:404-407` turns the hits into `visiblePages`, which is what hides a
group whose rows all filtered out.

`packages/ui/src/ui-icons.tsx` holds a **closed 14-member union** `UiIconName`
(`general`, `appearance`, `keybindings`, `providers`, `connectors`,
`permissions`, `schedules`, `about`, `archive`, `sessions`, `publishes`, `app`,
`plugin`, `marketplace`). `publishes`, `connectors` and `plugin` all resolve to
`PlugGlyph`; `app` and `providers` both resolve to `PackageGlyph`.

Canon fixes the group names. `docs/DESKTOP.md` D1, verbatim:

> In the mode the sidebar becomes the settings nav — a search field on top, then
> the sections **Settings**, **Apps** and **Plugins**, and a left-aligned
> **← Back** in the foot slot — and the body becomes one centred column under a
> breadcrumb.

`DESKTOP.md` §3 slice 2 repeats the order: **Settings** (General, Appearance,
Keybindings, Providers, Connectors, Permissions, Schedules), then **Apps**, then
**Plugins**. Simon's regrouping therefore contradicts canon in two places and
needs a dated amendment, not a silent edit (`AGENTS.md:210-215`).

### Skills

Skills exist in the agent and in canon and **nowhere else**.
`packages/agent/src/skills.ts` discovers them and exports:

```ts
interface SkillIndexEntry { name: string; description: string; handle: string; path: string }
```

`packages/agent/src/prompt.ts:58-60` puts `name`, `description` and
`read file:<handle>` into the prompt index. `PLATFORM.md` §7.3 decides the
storage:

> Users may add their own skills under `<data>/skills/`; discovery scans that
> folder and every enabled app's `skills/`; a name collision warns and keeps the
> first found. Skills follow the published Agent Skills format.

There is **no `/skill` route in `packages/platform/src`**, no skills client in
`apps/desktop/src/renderer/src/api.ts`, and no settings page. Plan 04 introduces
them. Until it lands, an Integrations group can hold Connectors and nothing else.

### The app page header, and why it drifts

The exact cause is
`apps/desktop/src/renderer/src/shell/settings/pages/App.tsx:107`:

```tsx
<div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 6 }}>
```

Inside it, lines 108-126 draw a fixed 52×52 logo plate (`borderRadius: 14`,
`background: var(--hov)`, `flex: 'none'`), and lines 127-134 draw a column
holding the name at `fontSize: 18, fontWeight: 620` and, **only when the manifest
has one**, the description at `fontSize: 12.5, color: var(--mut)` with no width
clamp and no line clamp.

The desktop digest measured the result. `alignItems: 'center'` centres a
variable-height column against a fixed 52 px plate:

| case | column height | name top | plate top | row height |
| --- | ---: | ---: | ---: | ---: |
| no description | ~22 | ~15 | 0 | 52 |
| one-line description | ~41 | ~5.5 | 0 | 52 |
| two-line description | ~57 | 0 | ~2.5 | 57 |

The two bundled manifests reproduce it without any edit. Both lengths were
counted from the files:

- `bundled/chat/app.json` — description 78 characters, one line.
- `bundled/browser/app.json` — description 200 characters. The text column is
  the 720 px page minus `52 + 14`, about 654 px, so 12.5 px text wraps at
  roughly 110 characters. Browser wraps to two lines.

So stepping Settings ▸ Apps ▸ **Chat** → Plugins ▸ **Browser** moves the name up
about 5.5 px and the plate down about 2.5 px, and pushes every row below down by
5 px, because the header's height feeds `marginBottom: 6` and then
`SettingsSection`'s `margin: '40px 0 6px'` plus `paddingTop: 24`
(`packages/ui/src/settings.tsx:93`).

`SettingsView.tsx:159` passes `key={app.manifest.id}`, so the page fully
remounts on every switch: the drift is pure layout, not stale state.

Every other settings page opens with `SettingsTitle`
(`packages/ui/src/settings.tsx:63-69`), a bare 18 px span with
`marginBottom: 14`, so its first row is always at the same y. The App page is the
only page with a bespoke header, which is why only it drifts. The connector
detail page (`pages/Connectors.tsx:143-153`) has the same hand-built lockup —
mark, 18 px name, 12.5 px second line — but its second line (the connector state)
is always present, so it does not drift.

The two lockups do not agree on their numbers, which matters because one
component is to replace both:

| | App page (`App.tsx:107,127`) | Connector page (`Connectors.tsx:143,145`) |
| --- | --- | --- |
| mark | 52 px, radius 14 | `ConnectorMark` at its 40 px default, radius 12 |
| row gap | 14 | 12 |
| column gap | 3 | 1 |
| bottom margin | 6 | none |
| second line | only when the manifest has one, wraps freely | always, wraps freely |

### The composer, and how attachments are displayed

**In the composer** — `ChatView.tsx:1386-1430`. When
`attached.length > 0`, a `flexWrap` row of chips renders above the textarea at
`gap: 5, padding: '10px 12px 0'`. Each chip is `className="hs-mitem hs-ptab"`,
`height: 28`, `maxWidth: 240`, `borderRadius: 8`, `fontSize: 12`, ink `--mut`,
holding `<SystemIcon path isDir={false} size={14} fallback={<DocGlyph size={13}/>} />`,
the ellipsised `baseName(path)` and a 20×20 `hs-hovbox-ink` remove button with
`CloseGlyph size={9}`.

`hs-mitem` and `hs-ptab` give that chip almost nothing. `hs-mitem`'s only rule
is `.hs-mitem[data-sel='true']` (`theme.css:607-611`) and the chip hard-codes
`data-sel="false"`, so the class and the attribute are both inert. `hs-ptab`
carries **two** rules, and both matter:

- `theme.css:676-678` — `animation: hsPopX 0.15s ease-out`, the panel tab's
  pop-in.
- `theme.css:669-671` — `.hs-shell[data-vswitch='true'] .hs-rview,
  .hs-shell[data-vswitch='true'] .hs-ptab { animation: none; }`. `Shell.tsx:343-347`
  sets `data-vswitch` for 80 ms on every session switch, under the comment "The
  session switch is a clean cut for the panel too: suppress its width and mount
  animations for one frame around the change." Today the composer's chips inherit
  that suppression because they carry `hs-ptab`, so they do **not** re-pop when
  the user steps between two sessions that both hold attachments.

Everything else the chip looks like is inline style.

Three defects sit in that block:

1. **Every image looks the same.** `SystemIcon` calls `hs:file-icon`, which for a
   file runs `app.getFileIcon(path)` (`main/index.ts:265-269`) — the *association*
   icon read from the extension. Ten screenshots draw ten identical PNG marks.
   The same handler already calls `nativeImage.createThumbnailFromPath` for
   folders (`main/index.ts:256-261`).
2. **The row grows without a bound.** `flexWrap: 'wrap'` with no height cap: 20
   attachments push the textarea and the action row down the window.
3. **The chip never names the file it holds.** The attachment is an absolute
   path; the chip shows only the base name and no tooltip.

**How the renderer caches an icon, which decides how defect 1 can be fixed.**
`apps/desktop/src/renderer/src/fileIcons.tsx:31-35` is `iconKey`:

```ts
function iconKey(path: string, isDir: boolean): string {
  if (isDir) return `dir:${path}`;
  const name = baseName(path);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot).toLowerCase() : 'file';
}
```

**A file is keyed by its extension.** `cache`, `inFlight` and `watchers`
(lines 11-13) all key on that string, `useFileIcon` (line 111) returns
`cache.get(key)`, and `primeIcons` (lines 80-86) skips a path whose key is
already cached. So the first `.png` answered fills the `.png` key for the window,
and a per-path answer added to `hs:file-icon` alone would draw that one picture on
every PNG chip in the app. The file's doc comment (lines 4-7) states the rule
plainly — "one lookup serves every `.pdf`" — and `primeIcons`'s comment (73-79)
states its cost: a listing "asks once per extension", and per-path answers are
"the system's slowest".

**What `hs:file-icon` may see, against what the platform will open.**
`GET /fs/list` (`packages/platform/src/server.ts:1311-1338`) gates only on
`denyRead`. `GET /fs/read` (`:1344-1360`) gates on `readInRootSet` — a granted
folder or a file the user approved this session — and refuses anything else with
a `root` ask, which `RightPanel.tsx:1581` reports as "Approve the card in the
chat to open it". `hs:file-icon` runs in the main process and consults neither.
Today that is harmless: an association mark is read from the extension and shows
no content. A thumbnail is content, so where it is drawn is a consent question,
not a display question.

**In the sent prompt** — the display is prose, not chips.
`ChatView.tsx:553-556` (`turnsFromEntries`) folds a user entry into `ShellMsg`:

```ts
const lines: string[] = [];
for (const p of e.parts) if (p.kind === 'file') lines.push(`Attached: ${p.name}`);
for (const p of e.parts) if (p.kind === 'text') lines.push(p.text);
```

so `ShellMsg.text` begins with one `Attached: <name>` line per file and
`UserBubble` renders them as ordinary bubble text inside `maxWidth: '62%'`.
`ChatView.tsx:827-829` (`post`) builds the same prose for the optimistic pending
bubble, held in `pendingUsers: string[]` (line 612).

That prose causes two further defects:

4. **Copy copies the wrong thing.** `UserBubble`'s Copy action
   (`ChatView.tsx:1720`) writes `text` to the clipboard, which now begins with
   `Attached: …` lines the user never typed.
5. **Edit and Regenerate silently drop the attachments.** `onEdit` seeds the
   editor with `turn.text` — the prose lines included — and `rewindTo`
   (`ChatView.tsx:862-886`) ends with `await post(id, text, [], parent)`. The
   attachment list is empty, so the new prompt carries no file parts, and the
   words `Attached: report.pdf` are re-sent as a sentence.

**Everything that reads `ShellMsg.text`, because deleting the prose changes all
of them.** Four consumers, not two:

| consumer | line | what it does with the text |
| --- | --- | --- |
| the bubble | `ChatView.tsx:1662-1675` | renders it as `pre-wrap` inside `maxWidth: '62%'` |
| Copy | `:1720` | `navigator.clipboard.writeText(text)` |
| the turn rail | `:968` | `prompt: previewText(turn.text)` — the mark's hover preview |
| Edit | `:1102` | `setEditing({ id, text: turn.text })` seeds the editor |

And the editor's submit guard is `if (editing?.text.trim())` (`:1099`), so an
empty editor cannot be resubmitted at all.

**`rewindTo` has three call sites, not two.** `:1099` (edit submit), `:1103`
(regenerate) and `:1218` (the confirmation's `onConfirm`). The third re-enters
`rewindTo` from the `confirm` state, declared at `:606` as
`{ userId: string; text: string; hidden: number } | null` and written at `:872`.
The confirmation is raised exactly when the rewind would hide a later exchange —
`hidden > 0 && !force` — which is the common case on any conversation longer than
one exchange.

**The action bar is a sibling of the bubble, not a child.** `ChatView.tsx:1677-1725`
renders the `hs-abar` row — the pager, Copy, Edit, Regenerate — outside the
`editing !== null ? … : …` ternary that draws the bubble. `theme.css:493-499`
fades it in on `.hs-turn:hover`. So a turn with no bubble still draws all three
actions.

**What the platform stores.** `packages/platform/src/server.ts:1478-1520`
(`appendUserEntry`) resolves each attached path, mints an `fs.read` grant for the
app that owns the session — so attaching never asks, per `PLATFORM.md` §4.3 — and
appends one part per file:

```ts
{ kind: 'file', handle: shortId(), name: basename(path), path }
```

`packages/contract/src/platform.ts:157-169` is the `EntryPart` union. The
model-facing fold lives in `packages/agent/src/session/store.ts:586-596` and
emits `Attached files, to open with the read tool:` followed by
`- <name> (file:<handle>)`. The renderer's `entriesToMessages`
(`ChatView.tsx:477-497`) is a **separate** fold that feeds only the
`ContextRing` character estimate (`ChatView.tsx:803, 1485`).

**Attachment lifetime.** `Shell.tsx:108-114` holds
`SessionMemory { draft?, attached?: string[], model?, panel? }`, keyed by
`selSession ?? \`new:${selAppId}\`` (line 410). It is in memory only, never
written, never pruned. D15 confines `localStorage` to "one window's view state
(collapsed sidebar, open projects, unread marks)".

### The General page

`pages/General.tsx` is 14 lines: a title and three `ToggleRow`s — Launch at
startup, Start minimized, Automatic updates — all `on={false} comingSoon`,
writing nothing. `DESKTOP.md` slice 2 keeps them that way:

> The three General rows (launch at login, start minimized, automatic updates)
> stay as `comingSoon` rows with no state and no write.

### Rules this plan must obey, quoted

From `CLAUDE.md` and `AGENTS.md`:

1. **Comments describe the code, and nothing else.** "Never refer to the
   conversation, the request, a review, or the change history… A reader who sees
   only the file, with no knowledge of any chat, must fully understand the
   comment."
2. **No dead code.** "If a change makes something pointless, delete it in the
   same change."
3. **No backwards compatibility, no graceful fallbacks.** "Anything that no
   longer matches the main idea gets deleted and replaced."
4. **No programmatic tests.** "Verification is by hand, on the real machine,
   through the real UI."
5. **Simplest wins.** "Choose the simplest implementation that fully meets the
   current requirement."

And the surface rules: the product is **Hearthscale** everywhere a user or a
developer sees it; **every UI element comes from `packages/ui`**; **every icon
comes from Remix Icon (https://remixicon.com/), named in
`packages/ui/src/shell-icons.tsx`, never drawn by hand**; pricing and legal are
open and must not be assumed; **a decision in neither canon plan is not decided**.

And the build-order coda from `DESKTOP.md` §2:

> Every slice that adds or removes a `packages/ui` class or component updates
> `packages/ui/CLASSES.md` and `.design-sync/config.json` in the same commit, and
> rebuilds `packages/ui` — the desktop consumes `dist`, not `src`.

---

## What we copy, and from whom

### Remix Icon — the new marks (verified)

https://remixicon.com/, Apache-2.0, vendored as `remixicon@4.9.1` at
`packages/ui/node_modules/remixicon/icons`.
`packages/ui/scripts/remix-icons.mjs` scans `shell-icons.tsx` for
`remix('role', 'name'` and throws if a name does not exist in the package, so a
wrong name fails the build rather than shipping.

Two marks this plan needs. Both were **verified present** in the vendored
package:

| purpose | Remix name | file in the package |
| --- | --- | --- |
| the Integrations group | `plug-2-fill` | `Others/plug-2-fill.svg` |
| the Skills row, once plan 04 lands it | `graduation-cap-fill` | `Others/graduation-cap-fill.svg` |
| a plugin, if `plugin` stops sharing `PlugGlyph` | `puzzle-fill` | `Development/puzzle-fill.svg` |

`apps-2-fill`, `sparkling-fill`, `sparkling-2-fill`, `magic-fill`,
`lightbulb-flash-fill`, `flask-fill`, `stack-fill`, `layout-grid-fill` and
`links-fill` were also checked and all exist, if Simon prefers one of them.
Nothing is drawn by hand.

### T3 Code — the attachment chip (source read, design adapted)

Source at `C:\Users\Bebob\AppData\Local\t3code-src`. Files read in full:

- `apps/web/src/components/composerInlineChip.ts` — the chip's class recipe.
- `apps/web/src/components/chat/FileTagChip.tsx` — the chip's content.
- `apps/mobile/src/components/ComposerAttachmentStrip.tsx` — the thumbnail strip.

What T3 does, verified from those files:

- One chip recipe serves the composer and the transcript. The geometry is
  `inline-flex … items-center gap-[0.33em] rounded-[0.5em] px-[0.5em]
  font-medium leading-none align-middle`, a bordered pill on a tinted plate.
- **Chip metrics are expressed in `em`**, with a comment that says why: "the
  pills scale with the text they sit in (the composer honors the prompt
  font-size preference)". The transcript variant pins 12 px.
- The chip's content is an icon inferred from the path's extension
  (`inferEntryKindFromPath`) plus a truncated label
  (`block self-center truncate leading-tight select-none`).
- The dismiss control is a separate class, `size-[1.17em]`, muted at rest,
  `hover:bg-foreground/6 hover:text-foreground`.
- On mobile, an image attachment **draws its own picture** at 72 pt with a
  16 pt radius, and a non-image draws a doc symbol over a one-line truncated
  name. The remove control is a 22 pt round button in the corner.

**What we copy:** the composition — a mark taken from the file itself, an
ellipsised base name, and a quiet dismiss control that only appears where removal
is possible; and the rule that an image attachment shows its own picture while
everything else shows its type mark.

**What we adapt:** the chip is re-expressed against Hearthscale's shell tokens
(`--mut`, `--pane`, `--tipline`) under its own `hs-filechip` name, and keeps the
geometry the shell already ships — height 28, radius 8, 12 px text.
`conventions.md` fixes the
radius scale ("8px for rows") and the shell's type scale is literal today, so an
`em`-based chip would be the only element in the shell that scales with a text
preference. That is a token change, not a chip change; it belongs to the type-scale
work the design-system digest describes in its §12 D, and it is deferred here.

**What we do not copy, and why:** Lexical, `composerTrigger.ts`,
`composerInlineTokens.ts`, the `\uFFFC` sentinel, the two cursor spaces, and the
`@ff-labs/fff-node` fuzzy index. Those serve `@file` tagging *inside the prompt
text*, which is a composer trigger menu, not an attachment display. If a trigger
menu ships it belongs to plan 04 with skills and commands, and the files above
are the right thing to copy whole at that point.

**Licence note, inferred not verified:** T3 Code's source sits on this machine as
a reference checkout. No file from it is copied verbatim into Hearthscale by this
plan. The chip design is re-implemented against our own tokens. If any later
plan copies a T3 file byte-for-byte, its licence must be checked first; that
check is not part of this plan.

### Electron — the image thumbnail (verified in our own code and in the typings)

`nativeImage.createThumbnailFromPath(path, { width, height })` is already used at
`apps/desktop/src/main/index.ts:256-261` for folder icons, and the comment above
it already explains the split between `getFileIcon` (association, no disk read)
and the shell thumbnail (a real picture, reads the disk). This plan reuses the
call that is already there. Nothing new is added to `package.json`.

**That existing use guards the call twice, and this plan keeps both guards.**
`main/index.ts:257-262` is `.createThumbnailFromPath(...).catch(() => null)`
followed by `image && !image.isEmpty()`. Two guards, written by whoever made
folder icons work on Windows and macOS. A locked, offline or unreadable picture
is a real case on both, so the file path gets the same two guards and answers
both the same way — decision 11 states the answer.

Two facts from `electron@43.4.0`'s own typings
(`node_modules/.pnpm/electron@43.4.0_supports-color@7.2.0/node_modules/electron/electron.d.ts:9884-9891`),
both of which the design has to answer:

- **`@platform darwin,win32`.** There is no Linux implementation. Linux is not a
  shipping platform: plan 10 says "Linux is deferred" and lists AppImage
  packaging as deferred behind "a user who asks". So every platform this product
  ships on answers the call, and this plan writes no platform branch — a branch
  for a platform that does not ship is speculative abstraction under rule 5.
  The Deferred table carries the row that fires when Linux packaging does.
- **"Windows implementation will ignore `size.height` and scale the height
  according to `size.width`."** The answer keeps the picture's own proportions.
  A landscape screenshot comes back wider than it is tall, so how it is drawn
  inside a square mark is a decision this plan must make, not an accident.

---

## Design

Fifteen decisions. Each is a decision, not an option.

### The settings nav

**1. The nav has four groups: General, Integrations, Apps, Plugins.** This is
Simon's ask taken literally. The rule, and today's membership under it:

| group | what belongs in it | rows today |
| --- | --- | --- |
| **General** | the client's own pages | General, Appearance, Keybindings, Providers, Permissions, Schedules |
| **Integrations** | what the user connects | Connectors — and, when plan 04 lands, Skills |
| **Apps** | the catalog where `!isPlugin(manifest)` | Chat |
| **Plugins** | the catalog where `isPlugin(manifest)` | Browser |

The membership is stated as a rule with today's rows under it, so a later page
is an addition rather than an amendment. Plan 07 adds a **Marketplace** page
"after Schedules" (`07-plugins-connectors-marketplace.md:632`): it is a client
page, so it joins **General**, at the position plan 07 names, by carrying
`group: 'General'` — no canon amendment, no new group.

Providers stays in General, and the reason is the ask, not the page's powers.
`DESKTOP.md` slice 2's "The `Providers` page stays read-only" no longer holds:
plan 02's D-numbered Providers decision
(`02-cloud-subscriptions-model-picker.md:1293`) makes the page read-write — add a
provider, edit a base URL, enter a key, remove one, re-check one — which is
plainly something the user connects. What keeps it in General is that Simon's ask
names Integrations as "(connectors, skills)" and nothing else, and that a provider
is the client's own engine setting, sat beside Appearance and Keybindings, rather
than a capability an app reaches through. Open question 2 puts the choice to
Simon with plan 02's page as the thing being sorted.

**2. The group is one field on the page record, and the header is a run of equal
values.** `corePages.tsx` gains one field and nothing else:

```ts
export const CORE_PAGES: { id: string; name: string; icon: ReactNode; group: string }[] = [
  { id: 'general',     name: 'General',     icon: …, group: 'General' },
  { id: 'appearance',  name: 'Appearance',  icon: …, group: 'General' },
  { id: 'keys',        name: 'Keybindings', icon: …, group: 'General' },
  { id: 'providers',   name: 'Providers',   icon: …, group: 'General' },
  { id: 'permissions', name: 'Permissions', icon: …, group: 'General' },
  { id: 'schedules',   name: 'Schedules',   icon: …, group: 'General' },
  { id: 'connectors',  name: 'Connectors',  icon: …, group: 'Integrations' },
];
```

`group` holds the header's own words. `SettingsNav.tsx` walks the visible core
rows in array order and draws a `NavHeader` whenever a row's `group` differs from
the previous visible row's:

```
last = null
for row in CORE_PAGES.filter(show):
    if row.group != last: emit NavHeader(row.group); last = row.group
    emit NavRow(row)
```

Group order is row order. A group whose rows all filter out draws no header, for
free and with nothing to keep in step. There is **no `NAV_GROUPS` table and no
`NavGroup` union**: two structures holding one fact must be kept in step by hand,
a `group` value missing from the table would drop a page out of the nav with no
error, and the only reason to build the table is a fifth group nobody has asked
for — which rule 5 names as speculative abstraction.

**The two catalog headers stay two named constants**, because they are not page
records: `appRows` and `pluginRows` are the catalog split by `isPlugin`
(`SettingsNav.tsx:155-174`), and the split, not a field, is what names them.
`SettingsNav.tsx` draws the core runs, then `Apps`, then `Plugins`.

**Deleted in the same change:** the literal `Settings` header at
`SettingsNav.tsx:145` and the single `coreRows` list it labelled. The `Apps` and
`Plugins` headers at `:155` and `:165` stay, and the canon sentence is worded to
say so.

**3. The collapsed rail draws hairlines, not labels.** Between two adjacent
groups that both have rows, the rail draws a 24 px wide, 1 px
`var(--cardb)` rule with `margin: 4px 0`. Four groups give at most three rules.
A 60 px rail cannot carry a word, and the marks alone do not say where a group
ends today. This is the smallest thing that makes the grouping visible in the
rail, and it uses a token that already exists.

**4. Integrations holds exactly one row until plan 04 lands.** Before: the group
header **Integrations** and the row **Connectors**. After plan 04: the same
header, then **Connectors** and **Skills**, with page id `skills` and detail id
`skills/<name>`. There is no placeholder row, no "coming soon" Skills entry and
no empty group — rule 2 forbids a stub for a capability nothing calls, and rule 3
forbids an invented default. A group with no rows draws no header, which is
already how `visiblePages` hides a filtered group.

**5. The breadcrumb learns two-level pages by rule.** `SettingsView.tsx:95-101`
is replaced by:

```
[root, detail] = page.split('/')
trail = hits   ? [{ name: 'Search' }]
      : detail ? [{ name: pageName(root, apps), page: root }, { name: detail }]
      :          [{ name: pageName(page, apps) }]
```

**Deleted:** the literal `'Connectors'` crumb and the `connector` special case.
The result is smaller than what it replaces, it renders `Settings / Connectors /
<id>` exactly as today, and `Settings / Skills / <name>` needs no further change
when plan 04 arrives. `pageName` already answers for any id in `CORE_PAGES`.

**6. The search index does not change for the regrouping.** `search.ts` is
untouched, and it is in no slice's change list until slice 7: a hit names a
*page*, and `visiblePages` is a set of page ids, so a group hides when none of
its pages hold a hit, and the run rule of decision 2 draws no header for it.
Plan 04's page brings its own generated skill hits, added in slice 7.

### The app page header

**7. A settings page header is a fixed-height lockup, and it lives in
`packages/ui`.** `packages/ui/src/settings.tsx` gains one component beside
`SettingsTitle`:

```ts
SettingsHeader({ plate, name, sub }: {
  plate: ReactNode;   // the mark the page supplies
  name: string;       // one line, nowrap, ellipsised
  sub?: ReactNode;    // one line, nowrap, ellipsised
})
```

It draws a flex row, `alignItems: 'center'`, `gap: 14`, `marginBottom: 6`, with
`plate` at `flex: 'none'`, and a column at `minWidth: 0` and **column gap 3**
holding the name at `fontSize: 18, fontWeight: 620, lineHeight: '22px'` and
`sub`, when present, at `fontSize: 12.5, lineHeight: '16px'`. Both text lines
carry `whiteSpace: 'nowrap'; overflow: 'hidden'; textOverflow: 'ellipsis'`.

**The invariant, stated correctly.** A header's height is
`max(plate, 22)` with no `sub` and `max(plate, 41)` with one — 22 + 3 + 16 —
and **it never varies with the length of either string**, because both are
clamped to one line. That, not "shorter than the plate", is the property the
anchoring needs: every page in a list starts its first row at the same height.
"A header can never be taller than its plate" would be false — a 24 px plate
beside a name and a sub is 41 px tall — so it is not the rule this plan writes.

A caller whose plate is shorter than its text column gets a taller header, which
is correct and still constant. Both callers today are taller: 52 px against 22
(App) and 40 px against 41 (Connectors, one pixel under, so that header becomes
41 px tall — a one-pixel change, listed with the others in decision 9).

**8. The app description leaves the header.** The App page passes no `sub`. Its
column is always one 22 px line, the row is always 52 px, and the name's top is
always 15 px — for every app, with or without a description, for any description
length. The description becomes the first row of the Information section:

```
<SettingsSection>Information</SettingsSection>
<FactRow label="Description" value={app.manifest.description} />   // when the manifest has one
<FactRow label="Kind" … />
```

That is where it belongs. The file's own doc comment says "The About list is the
enable card: the exact facts the user consents to", and a manifest description is
exactly such a fact. It also keeps D1's rule — "a row shows a second line only
when that line is data" — because a `FactRow`'s value is data. Browser's
200-character sentence is shown in full for the first time.

**`FactRow` needs one declaration changed to hold a sentence, and no new prop.**
Its value span sets `wordBreak: 'break-all'` and nothing else
(`settings/Facts.tsx:14`). That is wrong for prose: `break-all` breaks in the
middle of ordinary words at the end of every line. **`Facts.tsx:14`'s
`wordBreak: 'break-all'` is deleted and replaced by `overflowWrap: 'anywhere'`;
no `FactRow` caller changes and `FactRow`'s signature does not change.**

`overflow-wrap: anywhere` breaks a token only when it cannot fit any other way,
and — unlike `break-word` — it counts in the span's min-content width, so the
flex column can never be pushed wide by one long value. So the connector page's
`URL` and `Runs` (`pages/Connectors.tsx:159`), paths and command lines all still
stay inside their column, and prose now breaks between words. A prop that chose
between the two would be configuration for a case that does not exist: rule 5,
"the simplest implementation that fully meets the current requirement".

Clamping the description to one line inside the header was rejected: it would
hide half of the only long description we ship, and show it nowhere else.

**9. The connector detail page adopts the same header in the same change, and
moves slightly.** `pages/Connectors.tsx:143-153` builds the same lockup by hand —
a `ConnectorMark`, an 18 px name, a 12.5 px coloured state line. It passes
`plate={<ConnectorMark connector={c} />}`, `name={c.config.id}` and `sub={the
coloured state span}`. **Deleted:** both hand-built lockups. This is the second
consumer that makes `SettingsHeader` a component rather than an abstraction, and
it satisfies "Add reusable product UI there, never as a one-off in an app".

One lockup has to give up its numbers, and it is the connector page's, because
the App page is the one Simon asked about and the one whose 52 px plate sets the
scale. The connector page therefore changes by exactly this much, and it is an
intended change, not a regression:

| | before | after |
| --- | --- | --- |
| row gap | 12 | 14 |
| column gap | 1 | 3 |
| bottom margin | none | 6 |
| header height | 40 (the mark) | 41 (22 + 3 + 16) |
| a long connector id | wrapped | one line, ellipsised |

Total downward shift of everything under the header: **7 px**, and the two terms
are the only vertical ones — header height `41 − 40 = +1`, bottom margin
`6 − 0 = +6`. The row gap is horizontal and adds nothing; the column gap is
already inside the 41 (22 + 3 + 16). Nothing else on the page moves relative to
anything else. The by-hand check in slice 1 is worded for that, not for "exactly
as before".

### The composer and the transcript

**10. One chip component serves both surfaces.**
`packages/ui/src/settings.tsx` is the settings vocabulary, so the chip goes to a
file of its own, `packages/ui/src/FileChip.tsx`:

```ts
FileChip({ mark, name, title, onRemove }: {
  mark: ReactNode;         // the file's own icon; the caller supplies it
  name: string;            // the base name, ellipsised at maxWidth 240
  title?: string;          // the native tooltip: the absolute path
  onRemove?: () => void;   // absent in the transcript, present in the composer
})
```

Geometry is exactly what ships today, lifted out of `ChatView.tsx:1389-1425`:
`height: 28`, `padding: '0 5px 0 9px'` with `onRemove` and `'0 9px'` without,
`borderRadius: 8`, `fontSize: 12`, `color: 'var(--mut)'`, `gap: 7`,
`maxWidth: 240`, and the 20×20 `hs-hovbox-ink` dismiss holding
`<CloseGlyph size={9} />`.

`mark` is a prop, not built in, because the desktop's `SystemIcon`
(`apps/desktop/src/renderer/src/fileIcons.tsx:116`) reaches the OS through the
preload, and `packages/ui` may never import Electron (`PLATFORM.md` §12).

**The chip gets its own class, `hs-filechip`, with a row in
`packages/ui/CLASSES.md`.** It does not keep `hs-mitem hs-ptab`:

- `CLASSES.md:29` documents `hs-ptab` as **the panel tab** and `:32` documents
  `hs-mitem` as **one item of a floating menu**. Those names are versioned API
  that themes select on; a theme restyling panel tabs would restyle attachment
  chips, which is a defect the moment a theme exists. `CLASSES.md`'s own rule is
  "New UI lands with an `hs-*` name when a theme could reasonably want it", and a
  theme would reasonably want the attachment chip.
- Nothing is lost, and that takes **two** rules, not one. `hs-mitem`'s only rule
  is `[data-sel='true']` (`theme.css:607-611`) and the chip sets
  `data-sel="false"`, so the class and the attribute are both inert —
  **`data-sel="false"` is deleted with them** under rule 2. `hs-ptab` carries
  `animation: hsPopX 0.15s ease-out` (`theme.css:676-678`), which `.hs-filechip`
  carries verbatim; and it is named in the view-switch suppression at
  `theme.css:669-671`, so **`.hs-filechip` is added to that selector list in the
  same edit**:

  ```css
  .hs-shell[data-vswitch='true'] .hs-rview,
  .hs-shell[data-vswitch='true'] .hs-ptab,
  .hs-shell[data-vswitch='true'] .hs-filechip { animation: none; }
  ```

  Without that second line every attachment chip would pop again on every session
  switch — a regression the transcript chips of decision 13 would then repeat on
  every branch step. With it, a chip pops in exactly as it does today and stays
  still exactly when it does today.

**Every slice that touches `packages/ui` therefore also touches `CLASSES.md`.**
The `DESKTOP.md` §2 coda binds "adds or removes a `packages/ui` class **or
component**", and slice 2 of `DESKTOP.md:247-250` set the precedent — the moved
row vocabulary landed with "`@category` tags and `CLASSES.md` rows". So
`SettingsHeader` (slice 1), `FileChip` plus the `.hs-filechip` rule (slice 2) and
the Integrations glyph (slice 6) each land with a `CLASSES.md` edit, a
`.design-sync/config.json` edit and a `packages/ui` rebuild in the same commit.
`FileChip` is added to `componentSrcMap` with a `.design-sync/previews/FileChip.tsx`
carrying the stories `WithRemove`, `ReadOnly`, `LongName`, `Image` and
`WideImage`.

**11. A picture is drawn only where the user chose the file, and it is asked for
by name.** A thumbnail is the file's content, so three things have to be decided
together: who may ask, how the answer is cached, and how a non-square picture is
drawn.

**The ask is explicit.** `SystemIcon` gains a `thumbnail?: boolean` prop and
`hs:file-icon` a third argument; both default to off. **Only `FileChip`'s callers
pass it** — the composer row and the sent prompt, where the user themselves named
the file through the `+` menu or the files panel. Every other caller of
`SystemIcon` — the files panel's listings, the sidebar — is unchanged and keeps
the association mark. That is deliberate, not an omission:

- `GET /fs/list` gates only on `denyRead`; `GET /fs/read` refuses any path
  outside the root set with a `root` ask. A listing that drew thumbnails would
  render the *content* of pictures in a folder the platform would refuse to open,
  and `RightPanel.tsx:1581` would still say "Approve the card in the chat to open
  it" for the same file. A listing mark must stay a mark.
- It is also what makes the cache correct and the priming free, below.

Whether a listing may ever show a thumbnail is a permissions question, not a
display one. It belongs to plan 05, and the Deferred table hands it over by name.

**The image set lives in one module both processes read.** The main process needs
it to decide what to thumbnail; the renderer needs it to key the answer. Written
twice it would drift, so it is written once, as
`apps/desktop/src/shared/imageKinds.ts` exporting the set of lower-cased
extensions. `apps/desktop/src/shared/` is already the folder main, preload and
renderer share (`appearance.ts`, `colourway.ts`, `palette.ts`, `interface.ts`,
`keybindings.ts`), so the precedent and the wiring both exist.

**The key follows the answer.** `apps/desktop/src/renderer/src/fileIcons.tsx`
changes in the same slice, because a per-path answer under an extension key would
be worse than the defect it fixes: `iconKey` returns `.png` for every PNG, so the
first picture answered would be drawn on every PNG chip in the window. The rule
becomes three keys, not two:

```
iconKey(path, isDir, thumbnail)
  isDir                                    -> `dir:${path}`
  thumbnail && ext(path) in IMAGE_KINDS    -> `thumb:${path}`
  otherwise                                -> the lower-cased extension, or 'file'
```

The set is in the second arm because a per-path key is only correct where the
answer is per path. Without it a `.pdf`, a `.docx` and a `.zip` attached to a
prompt would each key by their own path, cost one lookup each and fill one cache
entry each — the opposite of the rule the file's own doc comment states. With it,
a picture is keyed by its path, and every other attachment is still keyed by its
extension and still served by the one lookup its type already paid for.

The file's doc comment (lines 1-8) is rewritten to state all three cases: a
file's association is keyed by its extension because one lookup serves every
`.pdf`; a folder and a thumbnail are keyed by their own path because the answer
is that one item's.

**`primeIcons` is untouched and costs nothing new.** It asks with `thumbnail`
off, so a folder of five hundred pictures still asks once per extension and the
listing still paints in one await, exactly as its comment (lines 73-79) says. A
thumbnail is asked for one chip at a time, by the chip, after the user attached
that file. `primeIcons`'s comment needs no edit.

**The image set is what the shells thumbnail.** `IMAGE_KINDS` is `png jpg jpeg
gif bmp tif tiff webp heic`. `svg`, `avif` and `ico` are **left out**, and the
reason is cost, not correctness: Windows has no built-in thumbnail provider for
SVG, AVIF needs a separately installed extension, and an `.ico` *is* an icon
already. For all three the shell would be asked and would answer nothing, so the
call is spent for nothing on every file of those types.

`heic` stays in the set and its Windows case is stated, not glossed: without the
HEIF Image Extensions the shell has no HEIF provider and answers empty, which the
rule below already turns into the association mark. macOS answers for HEIC
natively, and HEIC is the shape an iPhone photo arrives in, so the set carries it
and pays one empty call on a Windows machine that lacks the extension.

**An empty answer and a rejected one both fall to the association mark, and that
is one decision, not a fallback.** The decision is "the chip shows the machine's
mark for the file, and for a picture the machine's mark is the picture". When the
shell has no image for a particular file — a zero-byte JPEG, a picture on a
network share, a HEIC with no provider installed — `hs:file-icon` returns
`app.getFileIcon` for it. Rule 3 forbids a branch that keeps an old design alive;
this is one design answered from the best available source, and it is the
difference between a correct mark and no mark.

**The `.catch(() => null)` the folder path uses is copied here, and a rejection
takes the same answer as an empty image.** `main/index.ts:257-262` already guards
`createThumbnailFromPath` twice on the platforms this product ships, and a locked,
offline or unreadable picture is an ordinary case. Without the catch, `hs:file-icon`
would reject, `fetchIcon`'s own `.catch(() => null)` (`fileIcons.tsx:37-38`) would
swallow it, and the chip would silently draw `DocGlyph` — the one outcome this
decision rules out. Catching it in the handler is not a fallback branch keeping an
old design alive: it is the same design, answered from the same source, on one more
input.

**A wide picture is cropped, not squashed.** `SystemIcon` renders
`<img width={size} height={size}>` (`fileIcons.tsx:128-129`) with no `objectFit`,
and Windows returns the thumbnail at the picture's own proportions, so a landscape
screenshot would be squeezed into a 14 px square. `SystemIcon` gains
`objectFit: 'cover'` and `borderRadius: 3` on the `img`. Every answer other than a
thumbnail is already square, so `cover` changes nothing for them and no caller has
to opt in. The call asks for `{ width: 64, height: 64 }` — 64 because a 14 px mark
on a 2× display needs 28 and the same answer serves the transcript chip.

**12. The chip area is bounded.** The composer's chip row gains
`className="hs-scroll"`, `maxHeight: 104` and `overflow: 'hidden auto'`. The
number is arithmetic, not a guess: the row carries `padding: '10px 12px 0'`
(`ChatView.tsx:1387`) and `theme.css:9` imports Tailwind, whose preflight sets
`box-sizing: border-box`, so the cap must hold the padding too —
`10 + 3×28 + 2×5 = 104` is exactly three rows of chips. A fourth row scrolls. The
textarea and the action row never move down the window. `hs-scroll` is the
shell's own scrollbar recipe (`theme.css:393-414`); nothing new is styled.

**13. A sent prompt shows chips, not the words "Attached:".** `ShellMsg` gains
one field:

```ts
interface ShellMsg {
  …
  /** The file parts of a user entry, in log order. */
  files: { handle: string; name: string; path?: string }[];
}
```

`turnsFromEntries` fills `files` from the entry's `file` parts and `text` from
its `text` parts only. **Deleted:** the `Attached: ${p.name}` line building at
`ChatView.tsx:554`.

`UserBubble` takes `files` and draws, above the bubble, a right-aligned
`flexWrap` row of `FileChip` with no `onRemove`, `gap: 5`, `maxWidth: '62%'` to
line up with the bubble's own width. The bubble itself renders only when `text`
is non-empty, so a prompt that is one picture and no words is one chip and
nothing else.

**A prompt with files and no words is a real prompt, so all four consumers of
`ShellMsg.text` get an answer, not three.** `sendText`'s guard is already
`if (!text.trim() && !props.attached.length) return` (`ChatView.tsx:846`) and
the platform's is already `if (!body.text && attach.length === 0)`
(`server.ts:408`), so pressing Enter with attachments and an empty draft sends
today. Once the prose fold is deleted that turn's `text` is `''`, and each
consumer is decided here:

| consumer | line | decision |
| --- | --- | --- |
| the bubble | `:1662-1675` | renders only when `text` is non-empty |
| Copy | `:1720` | the action renders only when `text` is non-empty — the clipboard is for the words the user typed, and an action that writes an empty string reads as broken |
| the turn rail | `:968` | `prompt` is `previewText(turn.text)` when there are words, and the first file's base name when there are none, so the mark always says what the exchange was |
| Edit | `:1102` | seeds the editor with `turn.text`, which no longer holds the prose |

**The edit submit guard becomes the one the composer already uses.**
`:1099`'s `if (editing?.text.trim())` becomes
`if (editing && (editing.text.trim() || turn.files.length))` — word for word the
rule of `sendText:846`, so one prompt shape is valid in one place in the file.
Without it, editing a picture-only prompt opens an editor that can never be
submitted, and clearing the words of a prompt that has files would refuse a
prompt the composer would have accepted.

**The branch pager and Regenerate are unchanged.** Regenerate re-posts
`turn.text` and `turn.files`, so a file-only turn re-posts as a file-only prompt,
which the platform accepts. The `hs-abar` row is a sibling of the bubble
(`:1677-1725`), so it draws for a turn with chips and no bubble, which is right:
the pager, Edit and Regenerate all mean something for such a turn. Only Copy
drops out, and only because it would write nothing.

`pendingUsers` changes from `string[]` to
`{ text: string; files: { name: string; path: string }[] }[]` so the optimistic
bubble draws the same chips the moment Send is pressed. **Deleted:** the `shown`
prose at `ChatView.tsx:827-829`.

`entriesToMessages` (`ChatView.tsx:477-497`) is **not** touched. It feeds only
the `ContextRing` character estimate and stands in for what the wire carries, not
for what the view shows. The two folds answer different questions and the plan
keeps them separate rather than sharing a string with the platform.

**14. Edit and Regenerate keep the attachments — down all three paths.**
`rewindTo` takes the files along:

```
rewindTo(userId, text, files: string[], force)
  …
  if (hidden > 0 && !force) { setConfirm({ userId, text, files, hidden }); return }
  …
  await post(id, text, files, parent)
```

**The `confirm` state carries the files with the text.** It is declared at
`ChatView.tsx:606` as `{ userId: string; text: string; hidden: number } | null`
and becomes `{ userId: string; text: string; files: string[]; hidden: number } |
null`. `rewindTo` writes `files` into it at the `hidden > 0 && !force` return
(`:872`), and the confirmation reads it back.

**All three call sites pass the files**, not two:

| call site | line | what it passes |
| --- | --- | --- |
| edit submit | `:1099` | `editing.text`, `turn.files.map(f => f.path).filter(Boolean)` |
| Regenerate | `:1103` | `turn.text`, the same file list |
| the confirmation's `onConfirm` | `:1218` | `confirm.text`, `confirm.files`, `force: true` |

The third is not an extra: the confirmation is raised whenever the rewind would
hide a later exchange, which is every conversation past its first exchange. Miss
it and the attachments are dropped in the common case — exactly the defect this
decision exists to fix.

`UserBubble`'s `onEdit` seeds the editor with `turn.text`, which no longer holds
the prose. A part with no `path` is a session artifact, whose handle is its base
name and which lives in the session's `files/` (`PLATFORM.md` §5.6); the shell
cannot re-attach it by path and does not try. Nothing today produces such a part
in a user entry.

Re-posting mints the `fs.read` grant again, which `grants.add` already treats as
idempotent (`server.ts:1493-1506`), so no card appears.

**15. The chip names its file.** `title` is the absolute path. The composer chip
passes it; the transcript chip passes it when the part carries `path`. This is
the smallest way to answer "which `report.pdf` is that", and it uses the same
native tooltip the composer's `+` button already uses.

### Boundaries

Everything in this plan is **shell-side**. No route changes, no contract change,
no `hearthd` change. One main-process handler changes (`hs:file-icon`), with the
preload signature and its `Window` typing; one new shared module
(`apps/desktop/src/shared/imageKinds.ts`). Three `packages/ui` additions
(`SettingsHeader`, `FileChip`, one `UiIconName` member), each with its
`.design-sync` entry, its `CLASSES.md` row and a `packages/ui` rebuild.

### What this plan assumes from others

- **Plan 04 (skills)** provides the `/skill` route group in
  `packages/platform/src`, a client function in
  `apps/desktop/src/renderer/src/api.ts`, and a `SkillsPage`. This plan provides
  the group it lands in, the nav row, the two-level breadcrumb and the page-id
  convention `skills` / `skills/<name>`. **The shape plan 04 ships today does not
  answer for a settings page**, and slice 7 states the requirement being sent
  back to plan 04 by name.
- **Plan 02 (providers)** makes the Providers page read-write
  (`02-cloud-subscriptions-model-picker.md:1293`). That is the page open
  question 2 is sorting into a group, and it is why the read-only argument for
  keeping Providers in General is not used.
- **Plan 10 (distribution and updates)** replaces the General page's automatic-updates
  row with a real Updates section
  (`10-distribution-updates-performance.md:1024-1029` amends the same
  `DESKTOP.md` slice 2 sentence). This plan touches none of the three General
  rows and does not contest that amendment; the Updates section is a page's
  contents, and this plan only decides which group the page sits in.
- **Plan 06 (workspace surfaces)** makes the session's `PanelState` durable
  (`06-coding-and-workspace-surfaces.md:535`), and **plan 10** decides when a
  `SessionMemory` entry is dropped (its D-numbered "what the shell keeps per
  session"). Both act on the object this plan's `SOMEDAY.md` entry describes, so
  that entry is cut to the half neither of them owns.
- **No plan is assumed to rename the chat app.** If the app-rename question is
  answered elsewhere, the App page draws whatever name the manifest carries.

### What this plan provides to others

- `group` on `CORE_PAGES`, and the run rule that draws its headers: the seam
  every new settings page joins, including a marketplace row and an account row.
  A new page joins a group by carrying its words; there is no table to keep in
  step.
- `SettingsHeader`: the fixed lockup every detail page uses, so no page can drift
  again.
- `FileChip`: the chip every surface showing an attached file uses.
- The two-level breadcrumb rule, which `skills/<name>`, `grant/<id>` or
  `schedule/<id>` all need.
- `SystemIcon`'s `thumbnail` prop and the `thumb:<path>` cache key. **Only
  `FileChip`'s callers pass the prop**; a listing still draws association marks.
  Whether a listing may ever draw content is a permissions question and belongs
  to plan 05, which the Deferred table hands over by name.

---

## Build order

Seven slices. **Three need Simon's judgement before they can start** — slices 1,
4 and 6 — and each names the question that gates it. **Slice 7 is blocked twice
over**: on plan 04's route and on Simon's mark choice. Slices 2, 3 and 5 need
nobody, and are the ones an agent can start today.

### 1. Anchor the app page header — [needs Simon: open question 3]

**Goal.** The app name and its logo sit in the same place for every app and every
plugin.

Needs Simon first: whether the app description leaves the header or is clamped
inside it (open question 3). The change list below builds the recommended answer
— it leaves. The alternative changes `SettingsHeader`'s geometry and the App
page's Information section, so it cannot be built on spec.

**Changes.**
- `packages/ui/src/settings.tsx`: add `SettingsHeader`.
- `packages/ui/src/index.ts`: export it.
- `packages/ui/CLASSES.md`: the `SettingsHeader` row, per the `DESKTOP.md` §2
  coda.
- `.design-sync/config.json`: add `SettingsHeader` to `componentSrcMap`;
  `.design-sync/previews/SettingsHeader.tsx`: stories `NameOnly`, `WithSub`,
  `LongName`.
- `apps/desktop/.../settings/Facts.tsx:14`: **delete** `wordBreak: 'break-all'`;
  add `overflowWrap: 'anywhere'`. No signature change, no caller change.
- `apps/desktop/.../settings/pages/App.tsx`: **delete** the inline header block
  at lines 106-134; use `SettingsHeader` with the existing 52×52 plate as
  `plate`; add the Description `FactRow` as the first row of the Information
  section.
- `apps/desktop/.../settings/pages/Connectors.tsx`: **delete** the inline lockup
  at lines 141-152; use `SettingsHeader`.
- Rebuild `packages/ui`.

**Verified on Simon's machine.** Open Settings ▸ Apps ▸ **Chat**, then Plugins ▸
**Browser**, then back, several times. The logo plate and the name must not move
by a pixel, and the "Information" rule must stay at the same height. Browser's
full 200-character description must read as a wrapped Description row under
Information, breaking between words and never inside one. Then open Settings ▸
**Connectors** ▸ any connector: the mark, the id and the state line must read as
before, and everything under the header must sit exactly 7 px lower — the one
intended shift of decision 9. The connector page's `URL` and `Runs` values must
still stay inside their column.

### 2. One chip, in `packages/ui` — [agent]

**Goal.** The composer's attachment chips come from the design system and are
bounded.

**Changes.**
- `packages/ui/src/FileChip.tsx`: new; `packages/ui/src/index.ts`: export it.
- `packages/ui/src/theme.css`: the `.hs-filechip` rule carrying
  `animation: hsPopX 0.15s ease-out`; and `.hs-filechip` added to the
  `.hs-shell[data-vswitch='true']` selector list at `:669-671`.
- `packages/ui/CLASSES.md`: the `hs-filechip` row, beside the existing `hs-ptab`
  (`:29`) and `hs-mitem` (`:32`) rows.
- `.design-sync/config.json` + `.design-sync/previews/FileChip.tsx`.
- `apps/desktop/.../shell/ChatView.tsx`: **delete** the inline chip at 1389-1425
  and its `data-sel="false"`; render `FileChip` with `mark={<SystemIcon …/>}`,
  `title={path}` and `onRemove`. Add `className="hs-scroll"`, `maxHeight: 104`,
  `overflow: 'hidden auto'` to the chip row.
- Rebuild `packages/ui`.

**Verified.** In a chat session, attach nine files through the `+` menu. Three
full rows of chips must be visible, the fourth must scroll with the shell's own
scrollbar, and no chip must be clipped part-way. The textarea must not move down.
Hovering a chip must show the full path. Removing a chip must still remove it.
Then open a second session that also holds attachments and step between the two:
no chip may re-animate on the switch.

### 3. An image attachment shows its picture — [agent]

**Goal.** A screenshot in the composer looks like the screenshot.

**Changes.**
- `apps/desktop/src/shared/imageKinds.ts`: new; the lower-cased extension set
  `png jpg jpeg gif bmp tif tiff webp heic`.
- `apps/desktop/src/main/index.ts:265-269`: `hs:file-icon` takes a third
  argument; when it is set and the extension is in `IMAGE_KINDS`, it calls
  `createThumbnailFromPath(path, { width: 64, height: 64 })` guarded exactly as
  the folder path is — `.catch(() => null)` then `!image.isEmpty()` — and answers
  `app.getFileIcon` for an empty or rejected result. Rewrite the existing comment
  to state all three cases.
- `apps/desktop/src/preload/index.ts:85-87`: `fileIcon(path, isDir, thumbnail)`.
- `apps/desktop/src/renderer/src/env.d.ts:61`: the same third argument on the
  `Window` typing.
- `apps/desktop/src/renderer/src/fileIcons.tsx`: `iconKey` takes `thumbnail` and
  gains the `thumb:<path>` arm, gated on `IMAGE_KINDS`; `fetchIcon` and
  `useFileIcon` pass it through; `SystemIcon` gains `thumbnail?: boolean` and
  `objectFit: 'cover'` with `borderRadius: 3` on the `img` at lines 128-129;
  rewrite the file's doc comment (lines 1-8) to state all three keys.
  `primeIcons` is untouched.
- `apps/desktop/.../shell/ChatView.tsx`: the composer's and the transcript's
  `FileChip` marks pass `thumbnail`. **No other `SystemIcon` caller changes.**

**Verified.** Attach three different PNGs and one PDF from
`~/Hearthscale/Chat/`. Each PNG must draw its own picture, and a landscape
screenshot must be cropped square, not squashed. The PDF must keep the system's
PDF mark. Attach a second PDF: it must draw the same mark with no new lookup.
Attach a zero-byte JPEG: it must draw the system's JPEG mark, never a blank or a
`DocGlyph`. Then open the right panel's files tab on a folder of pictures: its
rows must still draw association marks, **not** the pictures.

### 4. The sent prompt shows chips — [needs Simon: open question 4]

**Goal.** An attachment reads as an attachment after it is sent, and survives an
edit.

Needs Simon first: whether a transcript chip does anything when clicked (open
question 4). The change list builds the recommended answer — inert, with the path
in the tooltip. The alternative adds an `onOpen` to `FileChip` and changes the
attachment decision's canon wording.

**Changes.**
- `apps/desktop/.../shell/ChatView.tsx`: `ShellMsg.files`; `turnsFromEntries`
  fills it and **deletes** the `Attached:` prose at `:554`; `pendingUsers`
  becomes an object list and `post` **deletes** its `shown` prose at `:827-829`;
  `UserBubble` takes `files` and draws a read-only `FileChip` row; the bubble
  renders only with text; Copy renders only with text; the turn rail's `prompt`
  falls to the first file's base name when there are no words; the edit submit
  guard at `:1099` becomes `editing.text.trim() || turn.files.length`; the
  `confirm` state at `:606` gains `files: string[]`; `rewindTo` takes and
  re-posts the file paths and writes them into `confirm`; **all three call sites
  pass them** — `:1099` edit submit, `:1103` Regenerate, `:1218` the
  confirmation's `onConfirm`.

**Verified.** Send "summarise this" with two files attached. The prompt must show
two chips above a one-line bubble. Press Copy: the clipboard must hold only
"summarise this". Press Edit, change a word, submit: the new turn must show the
same two chips, and the model's reply must show it read the files (the tool rows
name them). Then, **in a conversation with two later exchanges**, press Regenerate
on that same prompt and accept the confirmation: the chips must come back and the
tool rows must name the files again — this is the path the confirmation takes and
the one that used to drop them. Send a prompt with one picture and no words: one
chip, no bubble, no Copy action. Hover its rail mark: the preview must read the
picture's file name. Press Edit on it, type a word, submit: it must send. Press
Regenerate on it: it must re-send with the picture.

### 5. The breadcrumb learns two-level pages — [agent]

**Goal.** A detail page under any list page draws the right trail, so plan 04
needs no breadcrumb work.

**Changes.**
- `apps/desktop/.../settings/SettingsView.tsx:95-101`: **delete** the
  `connectors` special case; derive the trail from the split.
- `docs/DESKTOP.md`: the breadcrumb decision named in Canon changes, in this
  commit. It is its own entry, not part of the settings-groups decision, because
  this slice ships before slice 6 and no shipped behaviour may sit outside canon
  (`AGENTS.md:210-215`).

**Verified.** Settings ▸ **Connectors** ▸ any connector must read
`Settings / Connectors / <id>`, and the middle crumb must return to the list.
Every single-level page must read `Settings / <page>`. A search must still read
`Settings / Search`.

### 6. Four groups in the nav — [needs Simon: open questions 1, 2, 5, 6]

**Goal.** The settings menu is General, Integrations, Apps, Plugins, in the
expanded column and in the rail.

Needs Simon first: the group names (open question 1), where Providers sits (open
question 2), the Integrations mark (open question 5), and whether the collapsed
rail gets hairlines (open question 6).

**Changes.**
- `apps/desktop/.../settings/corePages.tsx`: one `group` field on every
  `CORE_PAGES` entry, holding the header's own words. **No `NavGroup` union and
  no `NAV_GROUPS` table** — decision 2.
- `apps/desktop/.../settings/SettingsNav.tsx`: walk the visible core rows in
  array order and emit a `NavHeader` whenever a row's `group` differs from the
  previous visible row's, then draw `Apps` and `Plugins`; **delete** the three
  literal headers and the shared `coreRows`; add the rail hairline between
  adjacent non-empty groups.
- `packages/ui/src/ui-icons.tsx`: add the `integrations` member to `UiIconName`
  and its glyph; `packages/ui/src/shell-icons.tsx`: the new `remix()` role;
  `packages/ui/CLASSES.md` and `.design-sync/config.json` for the new glyph, plus
  its preview; rebuild `packages/ui`.
- `docs/DESKTOP.md`: the canon changes below, in this commit — including the
  role-list amendment, because a new role is a new SVG an icon-set author must
  supply.

**Verified.** Open settings. The column must read **General** (General,
Appearance, Keybindings, Providers, Permissions, Schedules), **Integrations**
(Connectors), **Apps** (Chat), **Plugins** (Browser) — four headers, no more, and
no header repeated. Collapse the sidebar with `Ctrl+B`: the rail must show three
hairlines and no labels, and every mark must still select its page. Type "colour"
in the search field: only Appearance must survive, and only the General header
must draw. Press Escape once to clear the search, once more to leave settings.

### 7. Skills joins Integrations — [blocked: plan 04's session-less `/skill` listing; needs Simon: open question 5]

**Goal.** Skills is the second row of Integrations.

**What plan 04 must ship for this slice, sent to plan 04 by name.** Plan 04's
route today is `GET /skill?session=<id>`
(`04-ash-agent-harness.md:405`), returning
`{ name, description, source: 'user' | 'app', app? }[]`. **A settings page has no
session.** This slice needs a session-less listing over the same index — the data
root's skills and each enabled app's — carrying the same `source` and `app`
fields, and **reporting a name collision**, because `PLATFORM.md` §7.3 says
discovery "warns and keeps the first found" and a settings page is where a user
would find out which copy won. Handles stay unserved, as plan 04 decides.

**Changes.**
- `apps/desktop/.../settings/corePages.tsx`: one entry,
  `{ id: 'skills', name: 'Skills', icon: <UiIcon name="skills" />, group: 'Integrations' }`
  — the same string as the Connectors row, or the run rule of decision 2 draws a
  second header.
- `apps/desktop/.../settings/SettingsView.tsx`: one arm in the page ladder,
  `root === 'skills' ? <SkillsPage openName={detail} … /> : …`.
- `apps/desktop/.../settings/search.ts`: generated hits from the skills list.
- `packages/ui/src/ui-icons.tsx`: the `skills` member;
  `packages/ui/src/shell-icons.tsx`: its `remix()` role; `packages/ui/CLASSES.md`
  and `.design-sync/config.json`; rebuild `packages/ui`.
- `docs/DESKTOP.md`: the role list gains `skills`, in this commit.

**Verified.** Settings ▸ Integrations ▸ Skills must list the skills under
`<data>/skills/` and each enabled app's `skills/`, each naming its source, with
one header **Integrations** over both rows. Opening one must read
`Settings / Skills / <name>`, and the middle crumb must return to the list.
Searching a skill's name must land on its row. Put a second `SKILL.md` with a
name already taken under `<data>/skills/`: the page must say which copy is in use.

---

## Open questions for Simon

**1. The nav group is called "General" and so is the first page in it. Is that
acceptable?**
Blocks: slice 6.
Why it matters: the column would read "General ▸ General, Appearance, …". It is
one repeated word at the top of the settings menu, which is the first thing a new
user reads.
Recommended default: keep both. It is what the ask says literally, the header is
12 px semibold with no mark and the row has a mark, and every alternative renames
something canon already names.
If Simon decides otherwise: the cheapest change is renaming the *group* to
**Client**, which reads well against Integrations, Apps and Plugins and touches
one string; renaming the *page* touches `CORE_PAGES`, `search.ts`'s `FIXED`
entries and `DESKTOP.md` slice 2.

**2. Does Providers belong in General or in Integrations?**
Blocks: slice 6.
Why it matters: **the page is read-write.** Plan 02's Providers decision
(`02-cloud-subscriptions-model-picker.md:1293`) lets the user add a provider,
edit a base URL, enter a key, remove one and re-check one. Entering a key for a
cloud provider is connecting something, which is the definition Integrations
carries in decision 1. `DESKTOP.md` slice 2's "stays read-only" is the sentence
plan 02 amends, so it cannot decide this.
Recommended default: General, on two arguments that survive plan 02. Simon's ask
names Integrations as "(connectors, skills)" and nothing else; and a provider is
the client's own engine setting — what answers a prompt — which belongs beside
Appearance and Keybindings, while Integrations holds what an *app* reaches
through.
If Simon decides otherwise: one `group` field changes in `CORE_PAGES`, the
settings-groups decision's membership sentence changes with it, and slice 6's
by-hand check moves Providers under Integrations — including the "colour" search
check, which is unaffected, and the four-header count, which is not.

**3. Should the app description leave the header, or be clamped inside it?**
Blocks: slice 1.
Why it matters: it decides whether the App page keeps its app-store lockup with a
truncated sentence, or a clean 52 px lockup with the full sentence one section
lower.
Recommended default: it leaves the header and becomes the first Information fact.
The anchoring is then structural rather than arithmetic, Browser's full
description becomes readable for the first time, and the change deletes code
rather than adding geometry.
If Simon decides otherwise: `SettingsHeader` gains a `sub` on the App page and
the header is fixed at 62 px with a two-line clamp — which leaves 32 px of air
under the name of an app that has no description, on top of the 64 px the first
`SettingsSection` already adds.

**4. Should the transcript's attachment chips do anything when clicked?**
Blocks: slice 4.
Why it matters: a chip that opens the file in the right panel's files tab is one
line of wiring and a real convenience; a chip that looks clickable and is not is
worse than one that plainly is not.
Recommended default: inert, with the path in the tooltip. The panel does not
render for an app whose main view is its own (`Shell.tsx:1117`), so a click would
work in chat and do nothing elsewhere.
If Simon decides otherwise: the chip takes an `onOpen` and `ChatView` opens a
`files` panel tab at the file's folder — and the behaviour must then be described
in the attachment decision below.

**5. Which Remix mark is Integrations, and which is Skills?**
Blocks: slices 6 and 7.
Why it matters: `UiIconName` is the one place the interface names a topic, and
`plug`, `package` and `apps` are already spoken for. Each new mark is also a new
role an icon-set author must supply, which is why the role list is amended in the
same commit.
Recommended default: Integrations wears `plug-2-fill` (a second plug, so the
group and the Connectors row read as a family) and Skills wears
`graduation-cap-fill`. Both were verified present in `remixicon@4.9.1`.
If Simon decides otherwise: `sparkling-fill`, `magic-fill`,
`lightbulb-flash-fill`, `puzzle-fill`, `stack-fill`, `links-fill` and
`apps-2-fill` are all present and are a one-word change in `shell-icons.tsx`. If
Simon would rather add no role at all, `UiIconName` already aliases `publishes`,
`connectors` and `plugin` onto `PlugGlyph`, so `integrations` could alias the same
glyph — no new SVG, no role-list amendment, and the group and its row wear the
identical mark.

**6. Does the collapsed rail get hairlines, or is the regrouping expanded-only?**
Blocks: slice 6.
Why it matters: today the rail is one flat icon column with no boundary at all,
and four groups make that worse than three.
Recommended default: three hairlines, no labels. It is one element and one
existing token.
If Simon decides otherwise: the rail stays flat and slice 6 loses one block; the
settings-groups decision then says the grouping is expanded-only, so nobody adds
it later by accident.

---

## Canon changes

Every change below lands in the same commit as the slice that builds it, per
`AGENTS.md:210-215` and the note in `MEMORY.md`. All new decisions are dated
**2026-09-05**. `PLATFORM.md` needs no change; `SOMEDAY.md` gets the two
additions at the end.

**The new decisions are named, not numbered.** Nine of the eleven launch plans
add decisions to `docs/DESKTOP.md` §1 and every one of them starts at D19: plans
02, 03, 07 claim D19-D20, plans 04 and 06 claim D19-D22, plan 10 claims D19-D21,
and plans 05, 09 and 11 claim D19. A number written into a category plan is a
number two plans will land on. So this plan's four additions are called by name —
**the settings groups**, **the settings breadcrumb**, **a settings page header is
a fixed block** and **an attachment is a chip** — every internal reference uses
the name, and the number is taken from the master plan's allocation on the day the
slice lands.

### `docs/DESKTOP.md` §1 — amend D1 (lands with slice 6)

Replace, in D1:

> then the sections **Settings**, **Apps** and **Plugins**, and a left-aligned
> **← Back** in the foot slot

with:

> then the sections **General**, **Integrations**, **Apps** and **Plugins**, and
> a left-aligned **← Back** in the foot slot

The rest of D1 stands unchanged, including the structural reason, the breadcrumb
rule, the `HelpTip` rule and the comma rule.

### `docs/DESKTOP.md` §1 — add **the settings breadcrumb** (lands with slice 5)

> **The settings breadcrumb. (2026-09-05)** The breadcrumb derives a detail
> page's trail from the page id by splitting on `/`: a page id with a detail
> reads `Settings / <list> / <detail>`, and one without reads `Settings /
> <page>`. `connectors/<id>` and `skills/<name>` are the same rule, and no page
> gets a special case.

It is its own entry, landing with slice 5, because slice 5 ships before slice 6.
A shipped behaviour with no canon entry, even for one commit, is what
`AGENTS.md:210-215` forbids.

### `docs/DESKTOP.md` §1 — add **the settings groups** (lands with slice 6)

> **The settings groups. (2026-09-05)** The settings nav has four groups.
> **General** holds the client's own pages; today those are General, Appearance,
> Keybindings, Providers, Permissions and Schedules. **Integrations** holds what
> the user connects; today that is Connectors, and Skills once the platform
> serves them. **Apps** and **Plugins** hold the catalog, split by `isPlugin`.
> A group is one field on the page record holding the header's own words, never
> a hard-coded header and never a second table; the nav walks the visible rows in
> order and draws a header wherever the field changes, so a group with no rows
> draws no header, which is how the search filter hides one. The collapsed rail
> draws a one-pixel `--cardb` rule between two adjacent groups that both have
> rows, and no labels: a 60 px rail cannot carry a word.

The membership is written as a rule with today's rows named under it, so a new
client page — plan 07's Marketplace, an account surface — is an addition that
carries `group: 'General'`, not an amendment to a closed list. Plan 10's Updates
section and plan 02's read-write Providers change what those pages *do*, which
this decision does not speak about.

### `docs/DESKTOP.md` §3 slice 2 — amend the nav-order sentence (lands with slice 6)

Replace the sentence naming the nav order —
"**Settings** (General, Appearance, Keybindings, Providers, Connectors,
Permissions, Schedules), then **Apps**, then **Plugins**" — with the settings-groups
membership. Without this edit the build order contradicts D1 and the new decision
in the same document.

### `docs/DESKTOP.md` §3 slice 2 — amend the icon-set role list (lands with slices 6 and 7)

`DESKTOP.md:287-295` enumerates the role vocabulary in full — "The roles: help,
person, gear, dots, kebab, plus, pin, pencil, archive, trash, chevron-right,
chevron-down, … tune, copy, close, globe" — because an icon set supplies one SVG
per role. A new `remix()` role is therefore a new SVG every icon-set author must
draw, and that is a canon change, not an implementation detail.

Add **`integrations`** to that list with slice 6, and **`skills`** with slice 7.

If Simon takes open question 5's third option — `integrations` aliases the
existing `PlugGlyph`, as `publishes`, `connectors` and `plugin` already do — then
no role is added, this amendment is not made, and slice 6 loses the
`shell-icons.tsx` line.

### `docs/DESKTOP.md` §1 — add **a settings page header is a fixed block** (lands with slice 1)

> **A settings page header is a fixed block. (2026-09-05)** A page that opens
> with a mark beside a name uses `SettingsHeader` from `packages/ui`: the mark at
> its own size, the name on one line and an optional second line, both clamped to
> one line with an ellipsis. A header's height never varies with the length of
> either string, because both are clamped to one line, so the rows under it start
> at the same height on every page in a list. An app's description is not a
> header line; it is the first fact of the page's Information section, where it
> wraps.

"A header can never be taller than its mark" is **not** written, because it is
false on the day it lands: a 24 px mark beside a name and a second line is 41 px
tall, and the connector page ships a 40 px `ConnectorMark` under a 41 px header.
The invariant that carries the anchoring is constancy, not shortness — decision 7
states it and this is the sentence for it.

### `docs/DESKTOP.md` §1 — add **an attachment is a chip** (lands with slice 4)

> **An attachment is a chip, in the composer and in the prompt. (2026-09-05)** An
> attached file draws as `FileChip`: the file's own mark, its base name
> ellipsised, its absolute path as the tooltip, and a dismiss control only where
> removal is possible. The mark is the machine's icon for the file, and for a
> picture it is the picture; where the machine has no picture, the association
> mark answers. The composer's chip area is bounded and scrolls; the composer
> never grows past it. A sent prompt carries its file parts as chips above the
> bubble and never as the words "Attached:". A prompt of files and no words is
> valid, and draws chips, no bubble and no Copy action; its rail preview is the
> first file's name. Edit and Regenerate re-post the prompt's own attachments,
> down every path including the confirmation, so a rewind never turns a file into
> prose.

### `docs/SOMEDAY.md` — two additions

> **A draft that survives a restart.** The composer's draft and its attachment
> list live in `Shell.memory`, in memory only, keyed by session. D15 confines
> `localStorage` to one window's view state, so a draft that outlives the process
> needs either an amendment to D15 or a platform-side draft record. _Trigger:_
> the first time a lost draft costs real work.

The panel half of `SessionMemory` is **not** in that entry: plan 06 makes the
session's `PanelState` durable
(`06-coding-and-workspace-surfaces.md:535`), and plan 10's per-session decision
fixes when a `SessionMemory` entry is dropped. Deferring what two sibling plans
build in the same release would describe a state that will not exist.

> **Drop a file on the composer.** Attaching is the `+` menu and the files
> panel today. A drop target on the composer would use
> `webUtils.getPathForFile` in the preload and the existing `attachFile` path.
> _Trigger:_ Simon asks, or the files panel gains a drag source.

### What this plan fires or retires in `SOMEDAY.md`

Nothing. The **Themes** entry stays deferred and untouched: this plan adds no
token, changes no radius, no shadow and no type size, and `D14`'s rule that "the
page carries no control for them" is unaffected.

---

## Deferred

| Left out | Trigger that brings it back |
| --- | --- |
| Chip metrics expressed in `em` so a chip scales with a text-size preference, as T3 does | The shell's type scale becomes tokens (the design-system digest's §12 D). Today `--chat-size` is read at exactly one place, `ChatView.tsx:1869`, and 147 other font sizes in the renderer are literals; a chip that scaled alone would be the only element that did. |
| `@file` tagging inside the prompt text — T3's `composerTrigger.ts`, `composerInlineTokens.ts`, the `\uFFFC` sentinel, the fuzzy index | Plan 04 decides a composer trigger menu. Those files are then copied whole, as the coding-surfaces digest recommends. |
| Drag a file onto the composer | See the `SOMEDAY.md` entry above. |
| Pasting a picture into the composer | The first time an image lands in the clipboard and the composer ignores it. It needs a temporary file under the data root and a decision about who deletes it, which is platform work, not display work. |
| A draft and its attachment list surviving a restart | See the `SOMEDAY.md` entry above. The panel half of `SessionMemory` belongs to plan 06, and when an entry is dropped belongs to plan 10. |
| Whether a **listing** may draw thumbnails — the right panel's files tab, the sidebar | **Plan 05.** It is a permissions question, not a display one: `GET /fs/list` gates only on `denyRead` while `GET /fs/read` refuses anything outside the root set, so a listing that drew content would render pictures the platform would refuse to open. This plan gives `SystemIcon` the `thumbnail` prop and passes it from `FileChip`'s callers only. |
| Removing the duplicated `236`/`60` widths from `SettingsNav.tsx:61,119` and `Sidebar.tsx:437,836` | The sidebar width changes. `.hs-side` already sets both, but the inner element's fixed width is what makes the 130 ms collapse animation clip rather than reflow; deleting it is a visual change Simon did not ask for. |
| Lifting the 2 s connector poll out of `pages/App.tsx:82` so the per-app page shares one | `DESKTOP.md` slice 4 already asked for this and it was not done. It is a performance item, not a settings-layout item, and belongs to whichever plan owns the client's memory and idle budget. |
| Making the General page's rows do something | **Plan 10 already does, for one of them:** it replaces the automatic-updates row with an Updates section and amends the same `DESKTOP.md` slice 2 sentence (`10-distribution-updates-performance.md:1024-1029`). Launch at startup and Start minimized stay `comingSoon` until a plan claims them. This plan touches none of the three; it only decides which group the page sits in. |
| Group labels in the collapsed rail | Nothing. A 60 px rail cannot carry a word, and the hairline answers the same question. |
| A "Marketplace" row in the nav | Plan 07 adds it, after Schedules (`07-plugins-connectors-marketplace.md:740-747`). It joins by carrying `group: 'General'` — the `group` field this plan adds is the whole seam — and the dead `Plugin Marketplace` row at `Sidebar.tsx:507,1001` is a separate item for whichever plan owns the sidebar foot. |
| Splitting `plugin` and `connectors` off `PlugGlyph`, and `app` off `PackageGlyph` | A second mark reads wrong beside the first in the four-group nav. `puzzle-fill` and `apps-2-fill` are verified present when it does. |
| Anything that touches pricing, legal or an account surface | Those are open areas. This plan assumes nothing about them. |
