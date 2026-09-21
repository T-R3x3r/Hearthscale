# 08 — Settings and UI polish

## State against the code — 2026-09-21

Built: nine slices (the build order's "eight" predates slice 9). Slice 6's
group-header marks (decision 16) were removed in the 2026-09-10 card pass and
`integrations` is no longer an interface role; the thumbnail is asked at
512 px, not 64; the onboarding row reads "Show onboarding" and "Show";
decision 2's page list has no Schedules and no Marketplace rows (an app and a
window mode). The `236`/`60` widths are in `shell.css` alone and the 2 s
connector poll is gone, so both Deferred rows are done. In full in [`NOT-BUILT.md`](NOT-BUILT.md), "The register against the tree — 2026-09-21".

Category plan for the pre-launch master plan. Written 2026-09-05 against branch
`feat/greenfield`, HEAD `f7fbde2`. Repository:
`C:\Users\Bebob\Dropbox\Coding_Projects\Hearthscale`. Every path below is
repo-relative to that root unless it is written in full.

This is a plan. It contains no implementation code. Simon's answers of
2026-09-05 and of 2026-09-06 are folded in: everything in it is decided, and the
section near the end that held the open questions records that none are left.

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
- `appRows` = catalogue entries where `!isPlugin(manifest)` → header `Apps` (155)
- `pluginRows` = catalogue entries where `isPlugin(manifest)` → header `Plugins` (165)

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
`Shell.tsx:404-407` turns the hits into `settingsPages`, which is what hides a
group whose rows all filtered out.

`packages/ui/src/ui-icons.tsx` holds a **closed 14-member union** `UiIconName`
(`general`, `appearance`, `keybindings`, `providers`, `connectors`,
`permissions`, `schedules`, `about`, `archive`, `sessions`, `publishes`, `app`,
`plugin`, `marketplace`). `publishes`, `connectors` and `plugin` all resolve to
`PlugGlyph`; `app` and `providers` both resolve to `PackageGlyph`.

The older desktop plan names three sections. `docs/archive/DESKTOP.md:24-28`:

> In the mode the sidebar becomes the settings nav — a search field on top, then
> the sections **Settings**, **Apps** and **Plugins**, and a left-aligned
> **← Back** in the foot slot — and the body becomes one centred column under a
> breadcrumb.

and `docs/archive/DESKTOP.md:325` repeats the order: **Settings** (General, Appearance,
Keybindings, Providers, Connectors, Permissions, Schedules), then **Apps**, then
**Plugins**. This plan stands on its own and takes nothing from that document;
the sentences of it that stop being true are listed in the last section but one.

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

The two app manifests in the tree reproduce it without any edit. Both lengths
were counted from the files:

- Ash's released `app.json` — description 78 characters, one line. Ash installs
  from the marketplace rather than shipping inside the client, so the header
  draws whatever the installed manifest holds.
- `bundled/browser/app.json` — description 200 characters. The text column is
  the 720 px page minus `52 + 14`, about 654 px, so 12.5 px text wraps at
  roughly 110 characters. Browser wraps to two lines.

So stepping Settings ▸ Apps ▸ **Ash** → Plugins ▸ **Browser** moves the name up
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

### The client draws one app by name

Three places in the settings surface test an app's id against the literal
`chat` and draw the Hearthscale wordmark for it, and a role glyph for every
other app:

| place | line | what it draws |
| --- | --- | --- |
| the nav row | `SettingsNav.tsx:22-29` | `<Mark>` for `chat`, else the `plugin` or `app` glyph |
| the App page's plate | `pages/App.tsx:121-125` | the same test, at 38×29 inside the 52 px plate |
| a grant group's head | `settings/GrantGroups.tsx:256` | the same test, at 16×12 |

Ash installs from the marketplace like any other app, so an id the client knows
by heart is a false idea: the app the wordmark stands for is one entry in a
registry anyone can publish to. An app's manifest already declares an icon
(`packages/contract/src/app.ts:139`) and an app folder may hold `icon.svg`,
which the platform serves with the rest of the client half
(`packages/platform/src/server.ts:1121-1128`). Nothing in the desktop reads
either.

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
written, never pruned. The shell's `localStorage` holds one window's view state
— the collapsed sidebar, the open projects, the unread marks — and nothing a
session would want back after a restart.

### The General page

`pages/General.tsx` is 14 lines: a title and three `ToggleRow`s — Launch at
startup, Start minimized, Automatic updates — all `on={false} comingSoon`,
writing nothing (`docs/archive/DESKTOP.md:312` describes the same three rows). Plan 10
replaces the updates row with an Updates section and owns the title bar's update
marks with it, and plan 12 adds a fourth row that re-opens onboarding, whose
place and words are decision 19. This plan touches none of the three rows; it
decides which group the page sits in and where that one new row goes.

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

And the surface rules (`AGENTS.md:186-196`): the product is **Hearthscale**
everywhere a user or a developer sees it; **every UI element comes from
`packages/ui`**; **every icon comes from Remix Icon (https://remixicon.com/),
named in `packages/ui/src/shell-icons.tsx`, never drawn by hand**.

And the rule every slice below obeys: a slice that adds or removes a
`packages/ui` class or component updates `packages/ui/CLASSES.md` and
`.design-sync/config.json` in the same commit and rebuilds `packages/ui` — the
desktop consumes `dist`, not `src`.

Slices 2 and 3 land in phase 1 and write the literals the shell uses today; 09-6a
moves them onto the house roles with the other reconciliations. Slices 1, 6, 7 and
8 land after 09-6, so every number quoted in decisions 7, 9, 16 and 17 is the
value its token carries and the code writes the token: `--fs-title` for the 18 px
name, `--fs-body` for the 12.5 px second line, `--fs-sm` for the chip's 12 px,
`--r-card` for the plate, `--r-row` for the chip.

The client ships on **Windows, macOS and Linux** at launch. Everything in this
plan draws the same on all three; the one place a platform decides anything is
the thumbnail, in decision 11.

---

## What we copy, and from whom

### Remix Icon — the new marks (verified)

https://remixicon.com/, Apache-2.0, vendored as `remixicon@4.9.1` at
`packages/ui/node_modules/remixicon/icons`.
`packages/ui/scripts/remix-icons.mjs` scans `shell-icons.tsx` for
`remix('role', 'name'` and throws if a name does not exist in the package, so a
wrong name fails the build rather than shipping.

The two marks this plan needs are Simon's picks, and both were **verified
present** in the vendored package:

| purpose | Remix name | file in the package |
| --- | --- | --- |
| Integrations | `puzzle-fill` | `Development/puzzle-fill.svg` |
| the Skills row, once plan 04 lands it | `receipt-fill` | `Document/receipt-fill.svg` |

`plug-2-fill`, `apps-2-fill`, `sparkling-fill`, `magic-fill`,
`lightbulb-flash-fill`, `stack-fill`, `layout-grid-fill` and `links-fill` were
also checked and all exist, which is what a later mark is picked from. Nothing
is drawn by hand.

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

T3 Code's source sits on this machine as a reference checkout. No file from it
is copied verbatim by this plan: the chip design is re-implemented against our
own tokens.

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
both the same way — decision 11 states the answer. On Linux the folder path
answers nothing, and `SystemIcon` draws the mark its caller passes as
`fallback` (`fileIcons.tsx:110`); that is the state today and this plan does not
change it.

Two facts from `electron@43.4.0`'s own typings
(`node_modules/.pnpm/electron@43.4.0_supports-color@7.2.0/node_modules/electron/electron.d.ts:9884-9891`),
both of which the design has to answer:

- **`@platform darwin,win32`.** There is no Linux implementation, and the client
  ships on Linux. So the call is made where the platform makes it —
  `process.platform` is `darwin` or `win32` — and on Linux the association mark
  answers, which `app.getFileIcon` draws there from the file's MIME type
  (`electron.d.ts:1180-1183`, "On _Linux_ and _macOS_, icons depend on the
  application associated with file mime type"). Decision 11 states it as one
  rule for all three platforms.
- **"Windows implementation will ignore `size.height` and scale the height
  according to `size.width`."** The answer keeps the picture's own proportions.
  A landscape screenshot comes back wider than it is tall, so how it is drawn
  inside a square mark is a decision this plan must make, not an accident.

---

## Design

Nineteen decisions. Each is a decision, not an option.

### The settings nav

**1. The nav has four groups: General, Integrations, Apps, Plugins.** This is
Simon's ask taken literally. The rule, and today's membership under it:

| group | what belongs in it | rows today |
| --- | --- | --- |
| **General** | the client's own pages | General, Appearance, Keybindings, Providers, Permissions, Schedules |
| **Integrations** | what the user connects | Connectors — and, when plan 04 lands, Skills |
| **Apps** | the catalogue where `!isPlugin(manifest)` | whatever the user installed; Ash after onboarding |
| **Plugins** | the catalogue where `isPlugin(manifest)` | Browser |

The membership is stated as a rule with today's rows under it, so a later page
is an addition rather than an amendment. Plan 07 adds a **Marketplace** page
after Schedules: it is a client page, so it joins **General**, at the position
plan 07 names, by carrying `group: 'General'` — no new group, and nothing to
keep in step. 07-7 is the slice that does it
(`07-plugins-connectors-marketplace.md`, "The Marketplace surface"), and the same slice makes the
sidebar's dormant `Plugin Marketplace` row (`Sidebar.tsx:507,1001`) open the
page and drops its "(coming soon)" title. The `group` field this plan adds is
the whole seam that page needs.

**Providers stays in General**, and the reason is the ask, not the page's
powers. The page is named **Providers**, plan 02 owns its shape, and it is
read-write **for cloud and subscription providers only** — add one, edit a base
URL, enter a key, remove one, re-check one, set a role default. Every `hearthd`
row on it is read-only: it says what the client is connected to and carries no
model, engine or load control, because those live in `hearthd`'s own dashboard.
Plan 03 adds one row, for which computer runs inference, after both. So the page
is half a connection surface, and it still sits in General: Simon's ask names
Integrations as "(connectors, skills)" and nothing else, and a provider is the
client's own engine setting, beside Appearance and Keybindings, rather than a
capability an app reaches through.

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
  { id: 'marketplace', name: 'Marketplace', icon: …, group: 'General' },
  { id: 'connectors',  name: 'Connectors',  icon: …, group: 'Integrations' },
];
```

07-7 adds the Marketplace row in phase 8, before the field exists; slice 6 gives
it the group's words with the rest.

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

**The two catalogue headers stay two named constants**, because they are not page
records: `appRows` and `pluginRows` are the catalogue split by `isPlugin`
(`SettingsNav.tsx:155-174`), and the split, not a field, is what names them.
`SettingsNav.tsx` draws the core runs, then `Apps`, then `Plugins`.

**Deleted in the same change:** the literal `Settings` header at
`SettingsNav.tsx:145` and the single `coreRows` list it labelled. The `Apps` and
`Plugins` headers at `:155` and `:165` stay as they are.

**3. The collapsed rail draws hairlines, not labels.** Between two adjacent
groups that both have rows, the rail draws a 24 px wide, 1 px
`var(--cardb)` rule with `margin: 4px 0`. Four groups give at most three rules.
A 60 px rail cannot carry a word, and the marks alone do not say where a group
ends today. This is the smallest thing that makes the grouping visible in the
rail, and it uses a token that already exists.

**4. A group with no rows draws nothing, and that is the first-run reading.**
Integrations holds exactly one row, **Connectors**, until plan 04 lands
**Skills** beside it with page id `skills` and detail id `skills/<name>`. There
is no placeholder row, no "coming soon" Skills entry and no empty group — rule 2
forbids a stub for a capability nothing calls, and rule 3 forbids an invented
default.

The same rule answers a first run. Ash installs from the marketplace, so on a
machine where nobody has installed an app yet the catalogue holds the browser and
the schedules plugin and no app at all: the nav reads **General**,
**Integrations**, **Plugins**, and the **Apps** header simply does not draw.
`SettingsNav.tsx:155` already guards each catalogue header with a length test, so
this is the behaviour the nav has today rather than a case to add. The route to
an app is plan 07's Marketplace page, which sits in General and is reachable on
that same first run; the settings nav offers no second one.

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
*page*, and `settingsPages` is a set of page ids, so a group hides when none of
its pages hold a hit, and the run rule of decision 2 draws no header for it.
Plan 04's page brings its own generated skill hits, added in slice 7.

### The app page header

*Corrected 2026-09-11.* The header carries the app's switch, on for enabled
and off otherwise, and the red Disable button goes; the Schedules row under
General and the Schedules section of an app's page are deleted (plan 07,
**Schedules as the default app**, S9 and the deletions).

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
exactly such a fact. It also keeps the shell's own rule that a row shows a
second line only when that line is data, because a `FactRow`'s value is data.
Browser's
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

**No mark in the client stands for one app by name.** Ash arrives
from the marketplace like every other app, so `id === 'chat'` stops being a
thing the client may know. **Deleted** in the slices that touch them: the
wordmark test in `SettingsNav.tsx:22-29` and the one in `pages/App.tsx:121-125`.
Every app and plugin wears the icon its own manifest names, and the `app` or
`plugin` role mark stands where a manifest names none — decision 17 states how
the icon is fetched and drawn. The same test
sits a third time on the Permissions page (`settings/GrantGroups.tsx:256`), and
slice 1 deletes it with the other two.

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
| the App page's plate | 52 px, radius 14 | 52 px, `--r-card` |
| a long connector id | wrapped | one line, ellipsised |

09-6a has already taken the plate from 14 px to 12 px; that change is plan 09's
and is not counted in the shift below.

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
The rule covers a class **and** a component, and the settings row vocabulary set
the precedent when it moved into the package with its `@category` tags and its
`CLASSES.md` rows. So `SettingsHeader` (slice 1), `FileChip` plus the
`.hs-filechip` rule (slice 2), `NavHeader`'s mark and the Integrations glyph
(slice 6) and the Skills glyph (slice 7) each land with a `CLASSES.md` edit, a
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

**An empty answer, a rejected one and a platform with no thumbnail service all
give the association mark, and that is one decision, not a fallback.** The
decision is "the chip shows the machine's mark for the file, and for a picture
the machine's mark is the picture, where the machine has one". When the shell
has no image for a particular file — a zero-byte JPEG, a picture on a network
share, a HEIC with no provider installed — `hs:file-icon` returns
`app.getFileIcon` for it. Rule 3 forbids a branch that keeps an old design
alive; this is one design answered from the best available source, and it is the
difference between a correct mark and no mark.

**Linux is that same sentence, decided once in the handler.**
`createThumbnailFromPath` is implemented on macOS and Windows only
(`electron.d.ts:9889`), so the thumbnail arm runs where `process.platform` is
`darwin` or `win32` and every Linux answer is the association mark, which
`app.getFileIcon` draws there from the file's MIME type. It is one test in
`hs:file-icon`, beside the two guards the folder path already carries, and it is
not a platform branch keeping a second design alive: the picture is the
machine's mark for the file wherever the machine draws one. A Linux user
therefore sees the same chip as a Windows user, with a type mark where a
Windows user gets a preview; the Deferred table names what would change that.

**The `.catch(() => null)` the folder path uses is copied here, and a rejection
takes the same answer as an empty image.** `main/index.ts:257-262` already guards
`createThumbnailFromPath` twice on the two platforms that implement it, and a
locked, offline or unreadable picture is an ordinary case there. Without the
catch, `hs:file-icon`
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

**15. The chip names its file, and a sent chip does nothing else.** `title` is
the absolute path. The composer chip passes it; the transcript chip passes it
when the part carries `path`. This is the smallest way to answer "which
`report.pdf` is that", and it uses the same native tooltip the composer's `+`
button already uses. **A transcript chip is inert**: it carries no click, no
pointer cursor and no hover plate, because the right panel does not render for
an app whose main view is its own (`Shell.tsx:1117`), so a chip that opened a
file would work inside Ash and do nothing in the next app. `FileChip` therefore
takes no `onOpen`, and the only control it ever draws is the composer's dismiss.

Plan 06's review-comment chip sits in the same row and is 28 px tall for the same
reason, so the cap stays exactly three rows.

### The marks a group and an app wear

**16. Every nav group header carries its mark.** `NavHeader`
(`packages/ui/src/settings.tsx:12-21`) draws 12 px semibold words and nothing
else. It gains one required `icon` prop and draws it before the words, at 14 px
in the header's own ink. Every call site passes one, so the prop is required
rather than optional: a header with no mark is a state the nav does not have. All
four groups carry one: General wears `general`,
Integrations wears `puzzle-fill` under a new `integrations` role, Apps wears
`app` and Plugins wears `plugin`. A header is the only surface a group has — the
collapsed rail draws hairlines, not labels — so this is what makes `puzzle-fill`
a rendered mark rather than an unused role, and it tells the four groups apart
at a glance. `UiIconName` gains `integrations`, and an icon set that draws its
own marks supplies one more SVG, named `integrations.svg`.

The two catalogue headers pass their marks the same way, so **Apps** and
**Plugins** stay two `NavHeader` calls with one more prop and nothing bespoke.

**17. An app draws its own icon; a role mark stands only where a manifest names
none.** An app or a plugin ships `icon.svg` or `icon.png` in its folder and
names it in its manifest's `icon` field (`packages/contract/src/app.ts:139`),
and the client draws it everywhere the app appears — the nav row, the settings
header's plate, the grant list, the marketplace card and the enable card. Where
a manifest names no icon, the `app` or `plugin` role mark stands, exactly as
decision 8 leaves it.

**The route already serves the file, and gains one name.** `GET /app/:id/ui/*`
(`packages/platform/src/server.ts:1121-1128`) resolves the name under the app
folder, refuses a symlink that leaves it, and allows `ui.js`, `ui.css`,
`icon.svg` and `assets/**`. **`icon.png` joins that allow-list** — one string —
because a raster icon is what most publishers will have to hand. Nothing else
about the route changes, and the client asks for the name the manifest holds.

**One helper answers for every surface.**
`apps/desktop/src/renderer/src/appIcons.ts` is new, beside `fileIcons.tsx` and
keyed the way that file is keyed: one entry per app id, one fetch per id per
window, so the nav row, the plate and a grant head share one answer.

```ts
useAppIcon(app: AppCatalogEntry): string | null   // a data URL, or null
```

The fetch goes through `request()` (`apps/desktop/src/renderer/src/api.ts:29-36`)
so it carries the bearer token every other call carries — an `<img src>` cannot
carry a header — and the body is held as a data URL, which is how a site's
favicon is already drawn on a grant line. A manifest with no `icon`, a 404 and a
failed fetch all answer `null`, and the caller draws its role mark. That is one
design answered from the best available source, as decision 11 is for a file's
mark, not a fallback branch.

**The icon is drawn as the app supplies it.** It is not masked into the text
colour: an app's icon is its own identity, while a role mark is the shell's. The
settings plate keeps its `var(--hov)` ground and its radius and holds the icon
at 34 px; a nav row draws it at 14 px expanded and 16 px in the rail; a grant
group's head draws it at 16 px. Every one of them uses `objectFit: 'contain'`,
so a non-square icon keeps its proportions.

**20. The title bar carries a Server button** (2026-09-06). A fourth
`hs-utilbtn` sits left of Help in `TitleBar.tsx`, wearing a `server` role drawn
from Remix `cpu-line`, at 18.5 px between Help 20 and Profile 18.5. Pressing it
launches the Server executable with `--show`; Tauri's single-instance plugin
forwards the argument to the running copy, which shows and focuses its window, so
nothing starts a second one. Plan 10 owns the launch-and-forward mechanism and
plan 09 owns the role and its `.design-sync` preview; this plan owns the button's
place, its size and its order — the update mark of plan 10 sits left of it when
it is visible.

### The app's model, and one more row on General

**18. An app's settings page carries one Model row.** An app declares what it
**needs** — a kind, the capabilities it must have (tools, vision) and,
optionally, the models it is known to run well on — in its manifest's
`agent.model` block, which plan 02 makes required. The platform picks the best
model on this machine that meets the requirement. The app's own settings page is
where the user sees that choice and takes another.

The page gains a **Model** section above Information holding one `InfoRow`
titled **Model**:

- its second line states the requirement in plain words, built from the block —
  "A text model that can use tools and read images";
- its value is a `SettingsSelect` (`packages/ui/src/settings.tsx:178`) whose
  first option is **Automatic**, carrying the resolved model's name as the
  option's `sub`, and whose other options are the compatible models on this
  machine — the same list plan 02's picker filters by the same block, through the
  one predicate plan 02 slice 3 exports and this page imports rather than
  restating;
- a model that does not meet the requirement is not listed at all, disabled or
  otherwise, because the app cannot run on it.

**Where nothing on this machine meets the requirement, the row says so and
offers what would fix it** (2026-09-06). The value is the one line **No model on
this machine meets this**, no select draws, and under it stands one `InfoRow`
per model the matching offers — the model's name as its title, the words the
answer carries as its `sub`, and a `SettingsButton` labelled **Download** as its
value. **The offer list is data.** It is whatever rows the answer carries, never a list of downloads this
client holds, so a curated row added in a later release is offered here with no
client change — and so, the day a Hearthscale cloud offering exists, a hosted row
is offered in the same place and the same shape. Accepting an offer is never
required: the app is enabled without one, and the first turn that needs the
capability is refused by name, which plan 02 owns.

**The Download button calls one route, and plan 01 owns it** (2026-09-06). The
platform serves **`POST /inference/models/pull`**, which starts the pull by
relaying to `hearthd`'s `POST /local/models/pull` and reports progress the way
the pull job already does. Plan 12's onboarding model step presses the same
route, so a download starts one way in the client. Today's inference relay maps
three names to `GET` and nothing else
(`packages/platform/src/server.ts:301-310`), so plan 01 owns it and 08-8 lands
after 01-5, adding the one client call for it in
`apps/desktop/src/renderer/src/api.ts`, through the `request()` every other page
already calls (`:29-36`), because an app's settings page is the first surface to
press **Download**.

**That block is the enable card's too, and it is drawn once.** The Model section
sits above Information, which is the enable card — "the exact facts the user
consents to" (`pages/App.tsx:4`, `:167-193`) — so an app that is `found` and not
yet enabled draws the same section above its **Enable** button, and a person
reads the gap and the offers before consenting rather than after. A model that
does not meet the requirement is listed in neither place: offering a model the
app cannot use would be an invented default.

**The row belongs only to an app that runs sessions.** `AppManifest.agent` is
present only then (`packages/contract/src/app.ts:142-143`), so a plugin's page
draws no Model section.

**This plan draws the row and stores nothing.** The compatible list, the
resolution, the offered rows and where a per-app choice is written are plan 02's,
over plan 01's catalogue and its pull; this plan adds no route and no state of
its own.

**19. One General row re-opens onboarding, and plan 12 lands it.** The General
page's last row is **Onboarding**: the title, a second line naming what the flow
covers, and a `SettingsButton` labelled **Re-open** at its end. It re-opens plan
12's first-run flow, every step of which reads live state, so a completed step
shows as done and a skipped one is offered again.

**Plan 12 writes the row, in the commit that builds the flow.** A row that opens
a flow which does not exist is a stub for a capability nothing calls, which rule
2 forbids, and plan 12 is the later plan. This plan decides where the row sits
and what it says, and it still touches none of the three `comingSoon` toggles.

### Boundaries

Everything in this plan is **shell-side**: no route changes, no contract change,
no `hearthd` change. One main-process handler changes (`hs:file-icon`), with the
preload signature and its `Window` typing, and one new renderer-side module
(`apps/desktop/src/shared/imageKinds.ts`). Four `packages/ui` additions —
`SettingsHeader`, `FileChip`, the `skills` role and the `integrations` role —
plus `NavHeader`'s optional mark, each with its `.design-sync` entry, its
`CLASSES.md` row and a `packages/ui` rebuild.

**Nothing in this plan touches pricing.** Pricing is an open area; no surface
here states a price, a plan or a limit, and none of its rows is shaped so that
one would have to. Decision 18's offers name the rows the answer carries and
nothing about their cost, which is what leaves room for a hosted row later
without a price appearing in this surface's design.

### What this plan assumes from others

- **Plan 04 (skills)** provides the `/skill` route group in
  `packages/platform/src` and the client function in
  `apps/desktop/src/renderer/src/api.ts`. The page itself is this plan's, built
  in slice 7. This plan provides
  the group it lands in, the nav row, the two-level breadcrumb and the page-id
  convention `skills` / `skills/<name>`. **The shape plan 04 ships today does not
  answer for a settings page**, and slice 7 states the requirement being sent
  back to plan 04 by name.
- **Plan 04 and plan 09 (the transcript's marks)** move the tool marks to Remix
  line variants in a vocabulary of their own, separately authorable and
  overridable by the app that draws the transcript. `FileChip` takes its mark as
  a prop, so an attachment's mark is the machine's picture of a file rather than
  a role in that vocabulary, and nothing in this plan moves when it changes.
- **Plan 02 (providers and the picker)** owns the Providers page's shape:
  read-write for cloud and subscription providers, read-only for every `hearthd`
  row. This plan sorts that page into General and decides nothing about its
  contents. Plan 02 also owns everything behind decision 18's Model row: the
  required `agent.model` block, the requirement matching that names the
  compatible models on this machine, the resolved model the **Automatic** option
  reports, and where a per-app choice is written. Its matching also answers the
  case where nothing on this machine qualifies, and carries the rows that would
  fix it. Slice 8 draws the row against those and adds nothing of its own.
- **Plan 01 (the catalogue and the pull)** owns the rows those offers name and
  the client-facing download route the **Download** button presses, which relays
  to `hearthd`'s `POST /local/models/pull` and reports progress the way the pull
  job does. Plan 12's model step presses the same route. This plan draws the
  offer and adds no route of its own.
- **Plan 04 (the app contract)** keeps `AppManifest.icon`
  (`packages/contract/src/app.ts:139`), adds `icon.png` to
  `GET /app/:id/ui/*`'s allow-list (`packages/platform/src/server.ts:1128`) and,
  because 04-1's rail draws an app's own mark in phase 1, creates
  `apps/desktop/src/renderer/src/appIcons.ts` with `useAppIcon` — one fetch per
  app id per window through `request()`, held as a data URL, `null` where the
  manifest names none or the fetch fails. This plan calls it from the settings
  plate, the nav row and the grant head, and writes no second fetch. Its slice 1
  deletes `contributes.toolViews` and `contributes.commands` and leaves `icon`
  alone.
- **Plan 10 (distribution and updates)** replaces the General page's
  automatic-updates row with an Updates section, owns the title bar's update
  marks — the accent-coloured `download-2-fill` left of Help, the progress ring
  it becomes, the restart mark and its confirmation — and owns the
  launch-and-forward mechanism behind decision 20's Server button. This plan
  places that button and touches none of the three General rows.
- **Plan 07 (marketplace)** puts a Marketplace page in the nav and is where an
  app comes from, Ash included. This plan's `group` field is how that page joins.
- **Plan 12 (onboarding)** installs Ash from the marketplace and holds the
  account step. It also writes decision 19's **Onboarding** row on the General
  page, in the commit that builds the flow the row opens. If the client ever
  grows an account page, it joins General by carrying the group's words, like
  any other client page.
- **Plan 06 (workspace surfaces)** puts a review-comment chip in the same
  composer row in its turn-link slice. The row is the bounded one of decision 12,
  so that chip is 28 px tall like a `FileChip` and scrolls with the rest; a taller
  chip would make the 104 px cap stop being exactly three rows. Plan 06 also
  makes the session's `PanelState` durable, and
  **plan 10** decides when a `SessionMemory` entry is dropped. Both act on the
  object the Deferred row for a surviving draft describes, so that row is cut to
  the half neither of them owns.

### What this plan provides to others

- `group` on `CORE_PAGES`, and the run rule that draws its headers: the seam
  every new settings page joins, including a marketplace row and an account row.
  A new page joins a group by carrying its words; there is no table to keep in
  step.
- `SettingsHeader`: the fixed lockup every detail page uses, so no page can drift
  again.
- `FileChip`: the chip every surface showing an attached file uses.
- `useAppIcon` and the `icon.png` allow-list entry: the one way any surface
  draws an app's own icon. Plan 05's Permissions page and plan 07's marketplace
  and enable cards call it rather than fetching an icon themselves, and each
  falls to the `app` or `plugin` role mark where a manifest names none.
- The words **No model on this machine meets this** and the offer rows under
  them, drawn from whatever the matching answers. Plan 07's browse and enable
  cards draw the same rows from the same answer rather than a list of their own,
  so all three surfaces offer the same thing on the same machine. The one client
  call for plan 01's download route lands in `api.ts` beside them, and plan 12's
  model step presses that function rather than adding a second.
- `NavHeader`'s optional mark, which every group header carries.
- The two-level breadcrumb rule, which `skills/<name>`, `grant/<id>` or
  `schedule/<id>` all need.
- `SystemIcon`'s `thumbnail` prop and the `thumb:<path>` cache key. **Only
  `FileChip`'s callers pass the prop**; a listing still draws association marks.
  Whether a listing may ever draw content is a permissions question, and plan 05
  carries it in its own Deferred table with the trigger that would bring it
  back.

---

## Build order

Eight slices, **all eight an agent's**. Two are sequenced behind another plan
rather than blocked by it: slice 7 reads the session-less skills listing plan 04
slice 5 builds, and slice 8 draws the row that plan 02's picker slice resolves,
with a **Download** that presses the route plan 01's downloads slice builds.
Nothing waits on Simon.

*Found while building phase 5, 2026-09-06:* the app page's "Delete every session
of this app" and "Revoke every permission of this app" buttons act at once with
no confirm, unlike the sidebar's multi-select delete, which raises
`ShellConfirm`; one press deleted an app's 65 sessions. The slice that reshapes
this page gives both a confirm dialog before anything else.

*Found while building phase 10, 2026-09-08:* the sidebar's row menu deleted a
session on one press with no confirm, while the multi-select delete raised
`ShellConfirm`; an agent's verification pass deleted two of the user's sessions
that way. The row's Delete opens the same confirm as the selection, worded for
one session.

### 1. Anchor the app page header, and draw the app's own icon — [agent]

**Goal.** The app name and its logo sit in the same place for every app and every
plugin, and the logo is the app's own where it ships one.

**Changes.**
- `packages/ui/src/settings.tsx`: add `SettingsHeader`.
- `packages/ui/src/index.ts`: export it.
- `packages/ui/CLASSES.md`: the `SettingsHeader` row.
- `.design-sync/config.json`: add `SettingsHeader` to `componentSrcMap`;
  `.design-sync/previews/SettingsHeader.tsx`: stories `NameOnly`, `WithSub`,
  `LongName`.
- `apps/desktop/.../settings/Facts.tsx:14`: **delete** `wordBreak: 'break-all'`;
  add `overflowWrap: 'anywhere'`. No signature change, no caller change.
- `apps/desktop/.../settings/pages/App.tsx`: **delete** the hand-built header
  lockup — the flex row holding the 52 px plate and the name-and-description
  column, today lines 107-135 — and, inside it, the `id === 'chat'` wordmark
  test; use `SettingsHeader` with the 52×52 plate as `plate`, holding the app's
  own icon at 34 px with `objectFit: 'contain'` and the `app` or `plugin` role
  mark where `useAppIcon` answers `null`; add the Description `FactRow` as the
  first row of the Information section.
- `apps/desktop/.../settings/pages/Connectors.tsx`: **delete** the hand-built
  lockup — the flex row holding `ConnectorMark`, the id and the state line, today
  lines 143-153; use `SettingsHeader`.
- `apps/desktop/.../settings/GrantGroups.tsx:256`: **delete** the `g.id ===
  'chat'` wordmark test; the group head draws the app's own icon at 16 px from
  `useAppIcon` with `objectFit: 'contain'`, and the `app` or `plugin` role mark
  where that answers `null`.
- Rebuild `packages/ui`.

Both pages are edited by 07-7 and 09-6a before this slice, so the blocks are
found by their shape rather than by their line numbers.

*Found while building phase 10, 2026-09-08:* the helper is
`apps/desktop/src/renderer/src/appIcons.tsx`, and it exports an `AppIcon`
component rather than a `useAppIcon` hook; the three wordmark tests were already
deleted with it, and the Permissions group head already draws the icon, so this
slice's work there is the `app`/`plugin` role mark in place of the one
`PackageGlyph`. The reset's `img { height: auto }` beats a `height` attribute, so
`objectFit: 'contain'` letterboxes inside the size a surface asks for only when
that size is set in the style — a non-square icon otherwise draws taller than the
34 px, 16 px or 14 px its surface asked for.

**Verified on Simon's machine.** Open Settings ▸ Apps ▸ the installed app, then
Plugins ▸ **Browser**, then back, several times. The logo plate and the name must
not move by a pixel, and the "Information" rule must stay at the same height.
An app whose manifest names an icon must draw that icon, upright and in its own
colours; an app whose manifest names none must draw its role mark; no wordmark
may appear anywhere in the page. Rename an app's `icon.svg` on disk and re-open
its page: the role mark must stand and nothing may draw a broken image. Drop an
`icon.png` beside a manifest that names it: it must draw the same way. Open
Settings ▸ Permissions: every app group's head must wear its own icon, or its
role mark where its manifest names none, and no wordmark may appear.
Browser's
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
  argument; when it is set, the platform is `darwin` or `win32` and the
  extension is in `IMAGE_KINDS`, it calls
  `createThumbnailFromPath(path, { width: 64, height: 64 })` guarded exactly as
  the folder path is — `.catch(() => null)` then `!image.isEmpty()` — and answers
  `app.getFileIcon` for an empty or rejected result and for every Linux ask.
  Rewrite the existing comment to state the cases.
- `apps/desktop/src/preload/index.ts:85-87`: `fileIcon(path, isDir, thumbnail)`.
- `apps/desktop/src/renderer/src/env.d.ts:61`: the same third argument on the
  `Window` typing.
- `apps/desktop/src/renderer/src/fileIcons.tsx`: `iconKey` takes `thumbnail` and
  gains the `thumb:<path>` arm, gated on `IMAGE_KINDS`; `fetchIcon` and
  `useFileIcon` pass it through; `SystemIcon` gains `thumbnail?: boolean` and
  `objectFit: 'cover'` with `borderRadius: 3` on the `img` at lines 128-129;
  rewrite the file's doc comment (lines 1-8) to state all three keys.
  `primeIcons` is untouched.
- `apps/desktop/.../shell/ChatView.tsx`: the composer's `FileChip` mark passes
  `thumbnail`. **No other `SystemIcon` caller changes.**

**Verified.** Attach three different PNGs and one PDF from
`~/Hearthscale/Chat/`. Each PNG must draw its own picture, and a landscape
screenshot must be cropped square, not squashed. The PDF must keep the system's
PDF mark. Attach a second PDF: it must draw the same mark with no new lookup.
Attach a zero-byte JPEG: it must draw the system's JPEG mark, never a blank or a
`DocGlyph`. Then open the right panel's files tab on a folder of pictures: its
rows must still draw association marks, **not** the pictures. The Linux arm is
checked now, under WSL2 with a GUI session: every chip must draw a type mark and
none may draw a blank. Simon repeats the PNG and PDF steps on his Mac later,
where the pictures must appear as they do on Windows.

### 4. The sent prompt shows chips — [agent]

**Goal.** An attachment reads as an attachment after it is sent, and survives an
edit.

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
  confirmation's `onConfirm`; the transcript's `FileChip` mark passes
  `thumbnail`, so a sent picture reads as the picture.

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
Regenerate on it: it must re-send with the picture. Send a picture and confirm
the sent chip draws the same thumbnail the composer drew.

*Found while building phase 10, 2026-09-08:* the picture sentences of this
paragraph are about a picture the engine's own decoder does **not** read.
`vision.ts`'s `IMAGE_TYPES` — `png jpg jpeg gif bmp` — decides which attachment
becomes an `image` part, and an `image` part is drawn by `PromptPicture` as the
picture itself, never as a chip. A `tif`, `tiff`, `webp` or `heic` picture is a
`file` part, so it is the one that draws a chip with the shell's thumbnail, falls
to its base name on the rail, and satisfies the edit guard; the pass used
`wide.tif`. The tool rows name each attachment by its handle (`Read
file:83d65eb9`), which is what the read tool is given; the reply names the files
themselves.

### 5. The breadcrumb learns two-level pages — [agent]

**Goal.** A detail page under any list page draws the right trail, so plan 04
needs no breadcrumb work.

**Changes.**
- `apps/desktop/.../settings/SettingsView.tsx:95-101`: **delete** the
  `connectors` special case; derive the trail from the split.

**Verified.** Settings ▸ **Connectors** ▸ any connector must read
`Settings / Connectors / <id>`, and the middle crumb must return to the list.
Every single-level page must read `Settings / <page>`. A search must still read
`Settings / Search`.

### 6. Four groups in the nav — [agent]

**Goal.** The settings menu is General, Integrations, Apps, Plugins, in the
expanded column and in the rail.

*Found while building phase 10, 2026-09-08:* the Marketplace page's id is
`market`, and 07-7's row keeps it. The `integrations` and `skills` roles, their
`puzzle-fill` and `receipt-fill` glyphs and the `appIcon` helper were already
built, so this slice's only `packages/ui` change was `NavHeader`'s mark;
`NavHeader` has no `.design-sync/previews` entry to keep in step. A group's
words lowercased name its mark's role, which is how the run rule reaches one.

**Changes.**
- `apps/desktop/.../settings/corePages.tsx`: one `group` field on every
  `CORE_PAGES` entry, holding the header's own words. **No `NavGroup` union and
  no `NAV_GROUPS` table** — decision 2.
- `apps/desktop/.../settings/SettingsNav.tsx`: walk the visible core rows in
  array order and emit a `NavHeader` whenever a row's `group` differs from the
  previous visible row's, then draw `Apps` and `Plugins`, each header carrying
  its mark; **delete** the three literal headers, the shared `coreRows` and the
  `id === 'chat'` wordmark test at `:22-29`; `appIcon` draws the app's own icon
  from `useAppIcon` — 14 px in a row, 16 px in the rail — and its role mark
  where that answers `null`; add the rail hairline between adjacent non-empty
  groups.
- `packages/ui/src/settings.tsx`: `NavHeader` gains its required 14 px mark.
- `packages/ui/src/ui-icons.tsx`: the `integrations` member;
  `packages/ui/src/shell-icons.tsx`: its `remix()` role, `puzzle-fill`;
  `packages/ui/CLASSES.md` and `.design-sync/config.json`; rebuild
  `packages/ui`. An icon set that draws its own marks supplies one more SVG,
  named `integrations.svg`.

**Verified.** Open settings. The column must read **General** (General,
Appearance, Keybindings, Providers, Permissions, Schedules, Marketplace),
**Integrations**
(Connectors), **Apps** (the installed app, or no header at all where none is
installed), **Plugins** (Browser) — no header repeated and no empty header —
and each header must carry its own mark before its words: `general`,
`puzzle-fill`, `app`, `plugin`. An app that ships an icon must wear it in its
nav row, and one that does not must wear its role mark.
Collapse the sidebar with `Ctrl+B`: the rail must show a hairline between each
pair of neighbouring groups and no labels, every app icon must still read at
16 px, and every mark must still select its page. Type "colour" in the search
field: only Appearance must survive, and only the General header must draw.
Press Escape once to clear the search, once more to leave settings.

### 7. Skills joins Integrations — [agent]

**Goal.** Skills is the second row of Integrations.

*Found while building phase 10, 2026-09-08:* `packages/ui`'s `SettingRow` is the
pre-greenfield Tailwind row no settings page draws; the labelled row the
settings pages use is `InfoRow`, and this page is drawn with it. `GET /skill`
without a session reaches every enabled app through `AppSupervisor.agent()`,
which answers null for an app that declares no agent, so a plugin's own
`skills/` folder is never read and the data root's own skills reach the page
only while at least one app with an agent is enabled.

**What this slice reads, built in 04-5.** Plan 04 slice 5 builds one `GET /skill`
route whose `session` query is optional. **A settings page has no session**, so
this slice calls it without one and gets the whole index — the data root's skills
and each enabled app's — every entry carrying `source` and `app`, with a name
collision reported once in `collisions`, because `PLATFORM.md` §7.3 says
discovery "warns and keeps the first found" and a settings page is where a user
would find out which copy won. Handles stay unserved, as plan 04 decides. This
slice therefore sits after 04-5 and builds nothing on the platform.

**Changes.**
- `apps/desktop/.../settings/corePages.tsx`: one entry,
  `{ id: 'skills', name: 'Skills', icon: <UiIcon name="skills" />, group: 'Integrations' }`
  — the same string as the Connectors row, or the run rule of decision 2 draws a
  second header.
- `apps/desktop/.../settings/pages/Skills.tsx`: new; the list page, one row per
  entry with its `source` and its `app`, the `collisions` line naming which copy
  is in use, and the detail body for `skills/<name>`; drawn with `SettingsTitle`,
  `SettingsSection` and `SettingRow` from `packages/ui`, with no new component.
- `apps/desktop/.../settings/SettingsView.tsx`: one arm in the page ladder,
  `root === 'skills' ? <SkillsPage openName={detail} … /> : …`.
- `apps/desktop/.../settings/search.ts`: generated hits from the skills list.
- `packages/ui/src/ui-icons.tsx`: the `skills` member;
  `packages/ui/src/shell-icons.tsx`: its `remix()` role, `receipt-fill`;
  `packages/ui/CLASSES.md` and `.design-sync/config.json`; rebuild
  `packages/ui`. An icon set that draws its own marks supplies one more SVG,
  named `skills.svg`.

**Verified.** Settings ▸ Integrations ▸ Skills must list the skills under
`<data>/skills/` and each enabled app's `skills/`, each naming its source, with
one header **Integrations** over both rows. Opening one must read
`Settings / Skills / <name>`, and the middle crumb must return to the list.
Searching a skill's name must land on its row. Put a second `SKILL.md` with a
name already taken under `<data>/skills/`: the page must say which copy is in use.

### 8. One Model row on an app's page — [agent]

**Goal.** An app's settings page says which model it runs on and lets the user
take another that meets what the app asked for.

**What this slice reads, built by plans 01 and 02.** From plan 02: the required
`agent.model` block, the models on this machine that meet it, the model the
platform resolved for the app, where a per-app choice is written, and — where
nothing qualifies — the rows the matching offers instead. From plan 01:
`POST /inference/models/pull`, the route the **Download** button presses, which
relays to `hearthd`'s `POST /local/models/pull`. Plan 02 slice 3 puts the
requirement predicate in one place the renderer imports — the same function its
composer picker filters with — and this slice's select calls it over
`GET /inference/models`'s `models` array and the app's manifest block; this plan
writes no second predicate. This slice therefore sits after plan 02's picker
slice and after 01-5, and builds nothing on the platform.

**Changes.**
- `apps/desktop/.../settings/pages/App.tsx`: a `SettingsSection` **Model** above
  Information, holding one `InfoRow` whose second line states the manifest's
  requirement in plain words and whose value is a `SettingsSelect` — first
  option **Automatic** with the resolved model's name as its `sub`, then the
  compatible models; the whole section draws whenever the manifest has an
  `agent`, in the `found` state as well as the `enabled` one, so the enable card
  carries it. Where none qualifies the value is the one line "No model on this
  machine meets this" and one `InfoRow` per offered row follows it, each with a
  `SettingsButton` labelled **Download**; the rows and their words come from the
  answer.
- `apps/desktop/src/renderer/src/api.ts`: one function for
  `POST /inference/models/pull`, through `request()`. It is the only place in
  the client that names that path, and plan 12's model step calls it.

**Verified.** Open an app whose manifest asks for tools and vision. The Model row
must read **Automatic** with the resolved model's name under it, and its second
line must state the requirement. Open the select: every listed model must meet
the requirement, and a model that does not must not be listed. Pick one, send a
turn in that app, and the turn's disclosure must name the picked model. Set the
row back to **Automatic**: the resolved model must return. Open a plugin's page:
there must be no Model section. Then delete every vision model from the library
so nothing meets that app's block, and open the page of an app that is installed
but not yet enabled: the section must draw above the **Enable** button, read "No
model on this machine meets this", offer the rows the answer carries with a
**Download** each, and enable anyway when the button is pressed. Press one
**Download**: the pull must start and progress exactly as the same model pulled
from the dashboard of Hearthscale Server's Tauri shell (`apps/inference/shell`)
does. Send a turn in the enabled app before that pull finishes: the refusal must
name the missing capability.

*Found while building phase 11, 2026-09-08:* five things this row met that the
decision does not name. **One,** plan 02's predicate has no `vision` term — the
core describes an image for a card that cannot read one — so deleting the
library's vision models empties no app's list, and the state where nothing
qualifies is reached instead by an app whose block names a kind this machine
serves no card for. **Two,** the same `{ model: null }` answer carries two
different reasons: nothing meets the block, and the app's own pick left the
library. A fixed line would misstate the second, so the row states the answer's
own `reason`, which is the wording the turn refuses with. **Three,** the select
draws whenever a card still meets the block rather than only where the answer
resolves, so a person whose picked model went away returns to **Automatic** in
the same row. **Four,** a closed `SettingsSelect` shows only its option's label,
so the resolved model's name is drawn under the control as well as on the
**Automatic** option's `sub`. **Five,** `PUT /inference/app/:appId/model` emits
`provider/changed` as `PUT /inference/role/:role` already did; without it no
surface holding the catalogue redraws after the pick.

*Found while building phase 11, 2026-09-08:* a row the engine reports as
`downloading` is in neither the registry's `absent` nor its `unusable` set
(`inference.ts`'s `take`), so an app whose pick is mid-download resolves to it
and its offer row leaves the page before the bytes are on disk. Plan 02 owns
that set.

### 9. The Server button in the title bar — [agent]

**Goal.** The Server window is one press away, in the client that starts it.

**What this slice reads, built by plans 09 and 10.** From plan 09: the `server`
role, drawn from Remix `cpu-line`, with its `.design-sync` preview. From plan 10:
the launch-and-forward mechanism — the preload member that starts the installed
Server executable with `--show`, which Tauri's single-instance plugin forwards to
the copy already running. This slice sits after 10-4 and builds neither.

**Changes.**
- `apps/desktop/.../shell/TitleBar.tsx`: a fourth `hs-utilbtn` left of Help,
  drawing the `server` role at 18.5 px and calling the preload member plan 10
  names; the update mark plan 10 draws sits left of it when it is visible.

**Verified.** On a combined install, press the mark: the Server window must
appear and take focus. Press it twice and confirm one window and one process.
With an update offered, confirm the update mark sits left of the Server mark and
neither moves the other.

*Found while building phase 11, 2026-09-08:* 10-4 had already drawn the button
this slice states — the fourth `hs-utilbtn`, left of Help, `ServerGlyph` at
18.5 px on `showServer()` — so the slice is this file's words plus the presses
that confirm them, and no code changed. Two things the presses showed. The window
is raised by `show_window` in `apps/inference/shell/src/main.rs`, which shows and
focuses but never unminimizes, so a Server window the user minimized takes focus
without coming back: the raise plan 10 owns has to unminimize as well. And the
update mark cannot be offered on a development build at all — `updates.ts` reports
`disabled` while `app.isPackaged` is false — so its place beside the Server mark
is read from the packaged build or not at all.

---

## Open questions for Simon

**None.** Six questions stood here on 2026-09-05 — the group names, where
Providers sits, whether the app description leaves the header, whether a sent
chip is clickable, which marks Integrations and Skills wear, and whether the
collapsed rail gets hairlines — and two more were raised by those answers.
On 2026-09-06 the last two were settled: a nav group header carries a mark
(decision 16) and an installed app draws its own icon (decision 17). The same
day settled the three questions this plan reads from elsewhere: an app declares
what it needs and its page carries one Model row (decision 18), a machine whose
models meet none of an app's requirements says so and offers the rows that would
fix it (decision 18 again), and one General row re-opens onboarding
(decision 19). The last gap between this plan and plan 01 closed the same day:
the **Download** button presses the client-facing download route plan 01 owns,
which relays to `hearthd`'s `POST /local/models/pull` (decision 18).
Every one of them is stated as a decision in the Design section, and no slice
waits on Simon.

---

## What the older documents say that this plan supersedes

`docs/archive/DESKTOP.md` is read as history here, and this plan takes nothing from it.
These are the statements in it that this plan makes false, and the two sentences
of `docs/archive/PLATFORM.md` that one string changes. Nothing in `docs/SOMEDAY.md`
becomes false, and the platform facts this plan leans on — §4.3's minted read
grant, §5.6's session files, §7.3's skill discovery, §12's rule that
`packages/ui` never imports Electron — all stand as written.

- `docs/archive/PLATFORM.md:793` — `GET /app/:id/ui/*` serves "`ui.js`, `ui.css`,
  `icon.svg` and `assets/**`". It serves `icon.png` as well, so an app may ship
  a raster icon.
- `docs/archive/PLATFORM.md:896` — the app folder listing, whose icon line reads
  `icon.svg   optional`. The line is `icon.svg` **or** `icon.png`, and the
  manifest's `icon` field names which.

- `docs/archive/DESKTOP.md:24-28` — "the sections **Settings**, **Apps** and
  **Plugins**". The settings nav has four groups: General, Integrations, Apps
  and Plugins.
- `docs/archive/DESKTOP.md:325` — "**Settings** section (General, Appearance,
  Keybindings, Providers, Connectors, Permissions, Schedules), then **Apps**,
  then **Plugins**". Connectors leaves that run for Integrations, and Skills
  joins it there.
- `docs/archive/DESKTOP.md:31-33` — "a connector's own page is `Settings / Connectors /
  <id>`", written as the one two-level trail the breadcrumb draws. Every trail
  is derived from the page id by splitting it, so `skills/<name>` reads the same
  way with no further rule and no page has a special case.
- `docs/archive/DESKTOP.md:245` — "The `Providers` page stays read-only." The page is
  read-write for cloud and subscription providers; only its `hearthd` rows are
  read-only, and that is what puts it in General on the ask's terms rather than
  on its powers.
- `docs/archive/DESKTOP.md:287-295` — the icon-set role list, enumerated in full and
  ending at "globe". It gains `skills` and `integrations`; an icon set that
  draws its own marks supplies one SVG per added role.
- `docs/archive/DESKTOP.md:324-328` — the settings sidebar described as bare section
  words over rows, with "the collapsed rail shows page icons". Every group
  header carries a mark of its own, and an app's row and rail mark are the icon
  its manifest names, with a role mark only where it names none.

---

## Deferred

| Left out | Trigger that brings it back |
| --- | --- |
| Chip metrics expressed in `em` so a chip scales with a text-size preference, as T3 does | The shell's type scale becomes tokens (the design-system digest's §12 D). Today `--chat-size` is read at exactly one place, `ChatView.tsx:1869`, and 147 other font sizes in the renderer are literals; a chip that scaled alone would be the only element that did. |
| `@file` tagging inside the prompt text — T3's `composerTrigger.ts`, `composerInlineTokens.ts`, the `\uFFFC` sentinel, the fuzzy index | Plan 04 decides a composer trigger menu. Those files are then copied whole, as the coding-surfaces digest recommends. |
| Drag a file onto the composer | Simon asks, or the files panel gains a drag source. Attaching is the `+` menu and the files panel today; a drop target would use `webUtils.getPathForFile` in the preload and the existing `attachFile` path. |
| Pasting a picture into the composer | The first time an image lands in the clipboard and the composer ignores it. It needs a temporary file under the data root and a decision about who deletes it, which is platform work, not display work. |
| A draft and its attachment list surviving a restart | The first time a lost draft costs real work. The composer's draft and its attachment list live in `Shell.memory`, in memory only, keyed by session, and a draft that outlives the process needs a platform-side record. The panel half of `SessionMemory` belongs to plan 06, and when an entry is dropped belongs to plan 10. |
| Removing the duplicated `236`/`60` widths from `SettingsNav.tsx:61,119` and `Sidebar.tsx:437,836` | The sidebar width changes. `.hs-side` already sets both, but the inner element's fixed width is what makes the 130 ms collapse animation clip rather than reflow; deleting it is a visual change Simon did not ask for. |
| Lifting the 2 s connector poll out of `pages/App.tsx:82` so the per-app page shares one | It is a performance item, not a settings-layout item, and belongs to whichever plan owns the client's memory and idle budget. |
| Making the General page's rows do something | **Plan 10 already does, for one of them:** it replaces the automatic-updates row with an Updates section, and it owns the title bar's update marks with it. Launch at startup and Start minimized stay `comingSoon` until a plan claims them. This plan touches none of the three; it decides which group the page sits in, and where plan 12's Onboarding row goes (decision 19). |
| Group labels in the collapsed rail | Nothing. A 60 px rail cannot carry a word, and the hairline answers the same question. |
| A picture for an attachment on Linux | A Linux user asks, and the freedesktop thumbnail cache under `~/.cache/thumbnails/` proves worth reading. Electron implements `createThumbnailFromPath` on macOS and Windows only (`electron.d.ts:9889`), so a Linux chip draws the file's MIME-type mark. |
| Splitting `plugin` and `connectors` off `PlugGlyph`, and `app` off `PackageGlyph` | The marketplace fills with apps that carry their own icons (decision 17), so the role mark becomes the exception and a second mark reads right beside it. `apps-2-fill`, `stack-fill` and `links-fill` are verified present when it does; `puzzle-fill` is Integrations' and is not free for it. |
| An account surface in the client | Plan 12 designs onboarding and its account step by hand. If a page follows, it joins General by carrying the group's words, and this plan needs no change for it. |
| Offering a hosted Hearthscale model where the machine can run none | Pricing is decided (plan 02's Deferred carries the same trigger). Decision 18's offers are the rows the matching answers, so a hosted row joins them as data — the surface that would carry the offer is built, and nothing here changes when one exists. |

## Settings card layout — 2026-09-10

Desktop and Hearthscale Server use the same settings column: 778 CSS pixels
maximum, matching the visible chat composer, with 29-pixel side gutters.
The breadcrumb identifies the current category; category pages omit a repeated
large page title. Named app, plugin and connector detail headers remain.
Sidebar group names align with the left edge of navigation icons.

Cards use a darker, recessed mix of the card and window colours. Each logical
group has one outer border and internal hairlines, including empty groups.
Outer borders use the same faint `--line` colour as the internal hairlines.
Permission level, local files, websites, connectors and terminals share one
card per app or plugin, without nested cards. Empty descriptions align with
section labels. Descriptions and action rows stay inside their owning cards,
with the same 18-pixel horizontal inset as controls. Provider add actions join
the computer or provider group they extend. These rules apply to Server too.
Section search fields and folder actions share the heading line and align
with the cards' right edge. Keybindings has a section label and a compact
search field. Marketplace detail pages omit the Install section when the
entry is already installed at the offered version; install and update
actions remain when applicable.
Server's My models, Loaded models, Local API, Surfaces and Account pages each
start with a section heading. App, plugin and connector management actions
sit below every card and align with the cards' right edge; session deletion
stays in its own Sessions card. Dropdowns open toward the window interior,
flip or shift to fit, and use the shell's visible selected and hover fills.


## Settings headings and file grants - 2026-09-10

Every settings group has a `SettingsSection` heading, including the first
section, in both Desktop and Server. General starts with Startup; Skills and
Schedules label their lists. Heading rows have a 30px minimum height whether
or not they contain controls. All pages share the same 18px top inset,
778px maximum column and stable, symmetric scrollbar gutters. New settings
sections must follow these rules. Slider tracks use a contrasting muted colour
independent of the recessed control fill.

The utility role must name a model: its menu contains only model choices.
An unset role displays `Choose a model` on the trigger, not a disabled menu item.

Permissions has one Grant access action. Its shared shell menu offers File
and Folder, each opening the matching native system picker. Windows cannot
select both kinds in one Electron dialog. Cancellation creates nothing. After selection,
a compact dialog shows the selected paths and a selection list of installed apps
and plugins, each with its icon and name and the shared Toggle at the right. These
are the principals with independently grantable file access; paired surfaces
and the core already have authority and are not extra recipients.
Read-only is the initial capability; Allow editing selects read and write.
The final Grant access action creates grants only for selected recipients.
Failures stay visible, and successful recipients are deselected before a retry.
The custom in-page filesystem browser is removed from this flow.

The dialog initially focuses its heading, so no switch receives an automatic
focus outline on opening. Both editing and recipient controls reuse Toggle.

Grant recipient rows have no extra horizontal inset: their logos align with
the dialog heading and description, and their switches align with the editing
switch. A shared `--line` hairline separates editing controls from recipients
(2026-09-10).

Grant popup footer buttons use the same settings-button typography and padding
as page actions. Its recipient area scrolls at a maximum of 300px or 40vh,
shrinking with the available viewport height while footer actions stay outside
the scroll area. Long paths and error messages have their own bounded overflow
(2026-09-10).

## Chat message edges and search interaction - 2026-09-10

Sent prompts and assistant replies use the timing summary's 4px horizontal
inset, including streaming replies. The composer and settings column retain
their widths. Shell search fields use `SettingsSearch`, including the file
panel: empty hints center until focus, then move left beside the icon. Hints
stay short enough to fit without truncation; Permissions uses `Filter access`.
Clicking the field or its icon focuses the input.
