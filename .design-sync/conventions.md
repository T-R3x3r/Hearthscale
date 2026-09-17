# Building with Hearthscale

Hearthscale is a local-AI product: people run a model on their own machine and
talk to it from a desktop client. The interface is quiet and dense — one accent
colour, no decoration, and it never pretends work is happening somewhere it
isn't. Every state the product can be in has a designed, honest presentation.

## 1. Wrap everything in `<ThemeRoot>` — nothing is styled without it

Every colour, radius and font in this system is a CSS custom property defined
on the `.hs-app` class, which **only `<ThemeRoot>` renders**. A component
mounted outside it inherits nothing and paints as unstyled browser default.

```jsx
<ThemeRoot theme="system" style={{ minHeight: '100dvh' }}>
  {/* the whole app */}
</ThemeRoot>
```

`theme` is `"system"` (default, follows the OS), `"light"`, or `"dark"`. Use one
root for the whole app, never one per screen. Both palettes are complete — never
hand-write a dark-mode override.

## 2. Style with the tokens, not with new utility classes

`styles.css` is a **compiled** stylesheet: it contains the exact utilities this
library's own components use and nothing more. A utility class you invent will
not exist. So for your own layout and glue, use inline styles that read the
tokens:

```jsx
<div style={{ display: 'flex', gap: 12, padding: 20, background: 'var(--panel)',
              border: '1px solid var(--line)', borderRadius: 'var(--r-lg)' }}>
```

The full vocabulary — use these names exactly:

| Group | Tokens |
|---|---|
| Surfaces | `--bg` (page), `--side` (sidebar), `--panel` (raised), `--panel2` (recessed), `--bubble` (user message), `--hover` |
| Lines | `--line` (hairline), `--line2` (control border) |
| Text | `--fg` (primary), `--fg2` (secondary), `--fg3` (muted/captions) |
| Accent | `--gold` `#ff9d2e`, `--gold2` `#ffd074`, `--grad` (the gradient fill), `--goldink` (text **on** gold) |
| Danger | `--danger`, `--danger-soft` (its hover tint) |
| Shape | `--r-sm` 6px, `--r` 8px, `--r-lg` 12px, `--shadow` |
| Type | `--font-app` (Inter Variable), `--font-mono` (JetBrains Mono) |
| Chat type | `--chat-size` (the conversation body size, set by the desktop), `--chat-lh` 1.65 (the line height it runs at) |
| Glass | `--gs` (the glass factor, -1..1), `--glassrgb`, `--glassa`, `--glass`, `--wino`, `--panergb`, `--pane`, `--gloss`, `--glossline`, `--grain`, `--glimmer` |
| Shell surfaces | `--win`, `--winb`, `--card`, `--cardb`, `--sline`, `--barbg`, `--wshadow` |
| Shell text | `--text`, `--mut`, `--dim`, `--capt` (the caption glyphs) |
| Shell states | `--hov`, `--act`, `--btnhov`, `--ok`, `--warn`, `--bad` |
| Shell accent | `--accent`, `--accent-ink`, `--accent-grad`, `--accent-grad-off`, `--accent-shadow`, `--mark-hi` / `--mark-lo` (the turn mark's two gradient stops) |
| Bubbles | `--bubu`, `--bubut` (the user bubble and its text), `--buba`, `--bubat` (the assistant's) |
| Tips | `--tiprgb`, `--tipa`, `--tipbg`, `--tipline` |
| Scroll | `--scroll`, `--scrollhov` |
| Brand | `--font-brand` (the wordmark's face; it never follows the interface font) |

One helper class ships too: `hs-gold-text` (gradient text). The tokens from
`--gs` down are the desktop shell's, defined on `.hs-shell`; the rest are
`.hs-app`'s, and `--chat-size` / `--chat-lh` sit together on `.hs-app` because
the shell nests inside it.

### The shell scope

The desktop shell is a second, complete palette on the `.hs-shell` class —
glass over a colour-blob field, with a solid inner window floating on it. It
is what the shell primitives (`MenuSurface`, `Tip`, the Remix Icon glyphs)
read, so a preview that uses them wraps its stage in a `.hs-shell` div. Its
colour axis is:

| Group | Tokens |
|---|---|
| Sheet | `--bg`, `--fadeL` (the colour blobs), `--glass`, `--gloss`, `--glossline`, `--grain`, `--barbg` |
| Inner window | `--win`, `--winb`, `--wshadow`, `--line`, `--card`, `--cardb`, `--sline` |
| Ink | `--text`, `--mut`, `--dim`, `--capt` (caption symbols) |
| States | `--hov`, `--act`, `--btnhov`, `--scroll`, `--scrollhov` |
| Accent | `--accent`, `--ok`, `--warn`, `--bad`, `--glimmer` |
| Diff | `--diff-add`, `--diff-add-gutter`, `--diff-del`, `--diff-del-gutter`, `--diff-pick` — mixed from `--ok`, `--bad` and `--accent`, so recolouring those recolours a patch |
| Bubbles | `--bubu` / `--bubut` (user), `--buba` / `--bubat` (assistant) |
| Popups | `--tipbg`, `--tipline` |

Shell helper classes: `hs-md` (markdown prose), `hs-doc` (a documentation article's prose), `hs-scroll` and `hs-tabscroll`
(scrollbars), `hs-tipwrap` (hover host for a `<Tip>`), `hs-utilbtn`,
`hs-glassbtn`, `hs-hovbox` / `hs-hovbox-ink` / `hs-hovink` / `hs-hovmut`
(hover fills), `hs-boxsel` / `hs-boxact` (held states), `hs-stitle` (the
session-title fade), `hs-jump` (the scroll-to-latest button), `hs-mask` (a
drop-in icon set's mark). `packages/ui/CLASSES.md` holds the whole list; every
name there is versioned API.

### The 42 shape, depth, material, type and motion tokens

Beside the colour axis above, `.hs-shell` declares the properties that carry
the product's *form*. These are the ones a theme rewrites. The value in each
row is the built-in look's own.

**Shape — 6.** A corner is picked by what the surface **is**, never scaled to
how big it is, and the name says which role it serves.

| Token | Value | The role it names |
|---|---|---|
| `--r-ctl` | 6px | buttons, chips, small controls |
| `--r-row` | 8px | rows, list items, bubbles |
| `--r-mark` | 10px | marks, openers, logo plates |
| `--r-card` | 12px | cards, the inner window, popups, dialogs |
| `--r-round` | 50% | the send button, orbs, status dots |
| `--r-xs` | 3px | favicons, insertion pips, a prompt bubble's tail |

There is no `--corner` token. `corner-shape` is not set anywhere in the
built-in look, so a theme reaches it with an ordinary `hs-*` selector rather
than through a variable.

**Border — 1.** `--bw` `1px`, read by every hairline. A theme that wants no
hairlines sets it to `0`.

**Depth — 6.**

| Token | Value | Where |
|---|---|---|
| `--shadow-pop` | `0 5px 16px rgba(0,0,0,.07)` | menus, tips |
| `--shadow-float` | `0 8px 28px rgba(0,0,0,.1)` | the composer film |
| `--shadow-modal` | `0 18px 48px rgba(0,0,0,.25)` | confirm, sheet |
| `--shadow-drag` | `0 8px 24px rgba(0,0,0,.3)` | the drag ghost |
| `--ring` | `inset 0 0 0 1px var(--cardb)` | the inset ring idiom |
| `--shadow-raise` | `none` | on `:hover` of shell buttons and rows, beside the background change |

`--shadow-raise` is a whole `box-shadow` value, not a layer: a rule that
already casts a shadow cannot read it as one.

**Material — 5.**

| Token | Value | Where |
|---|---|---|
| `--blur-surface` | `blur(14px) saturate(1.35)` | menus, chips, the panel |
| `--blur-overlay` | `blur(24px) saturate(1.4)` | confirm, sheet |
| `--blur-sheet` | `blur(36px) saturate(1.45)` | the window frame |
| `--blur-tip` | `blur(1px)` | the tooltip's veil |
| `--grain-image` | the `feTurbulence` data URL | the grain the frame lays over its background |

`--grain` (the grain's opacity) and `--fadeL` (six radial gradients) are the
rest of the texture axis and sit on the colour side. There is no separate
background-image token: `--fadeL` **is** the background image.

**Type — 16.** Twelve sizes, three weights, one line height. A size names the
role it serves, never the pixel it holds.

| Token | Value | The role it names |
|---|---|---|
| `--fs-pip` | 9.5px | the smallest badge captions |
| `--fs-mono-xs` | 10.5px | mono captions |
| `--fs-mono` | 11px | mono labels |
| `--fs-cap` | 11.5px | captions |
| `--fs-sm` | 12px | small interface text |
| `--fs-body` | 12.5px | body |
| `--fs-row` | 13px | list rows |
| `--fs-md` | 13.5px | menu items, section text |
| `--fs-dialog` | 14px | confirm and sheet titles |
| `--fs-lead` | 15.5px | leading text |
| `--fs-title` | 18px | page titles |
| `--fs-hero` | 27px | the empty-transcript hero |
| `--fw-med` | 500 | the medium weight |
| `--fw-semi` | 600 | the semibold weight |
| `--fw-strong` | 620 | the one strong weight |
| `--chat-lh` | 1.65 | the line height chat prose runs at, beside `--chat-size` |

Chat prose is absent from the size list on purpose: it follows `--chat-size`,
which the reader sets, and `--chat-lh` beside it. The composer, the user's
prompt bubble and its edit box read `--chat-size` too, so the reader's size
control moves what they write as well as what the model replies.

**Motion — 4.**

| Token | Value | The role it names |
|---|---|---|
| `--dur-fast` | 0.1s | a hover, a press, an ink change |
| `--dur` | 0.15s | the ordinary transition |
| `--dur-slow` | 0.2s | a surface that travels: the panel's width, a sheet's entry |
| `--ease` | `cubic-bezier(0.4, 0, 0.2, 1)` | the one curve all three run on |

The grammar is: **a duration is named by its speed, not by its surface**, and
every shell transition names one of the three. One
`@media (prefers-reduced-motion: reduce)` block sets all three to `0.01s` at
the root, so a theme that respects the three names respects the preference for
free.

**Hover and press — 3.**

| Token | Value | The role it names |
|---|---|---|
| `--press` | `none` | a `transform` on the **mark inside** a pressed control |
| `--press-fade` | `1` | that mark's opacity while it is held |
| `--hov-lift` | `none` | a `transform` on a hovered button or row |

A press that shrinks and fades the glyph rather than the plate is what makes a
control feel like it has a pressed core. All three are inert in the built-in
look and are real only because a theme sets them. The press rule reaches both
kinds of mark — `:is(svg, .hs-mask)` — so it still lands once a drop-in icon
set has replaced our drawings with masked spans.

**Focus — 1.** `--focus` `0 0 0 2px var(--accent)`, carried by one base
`:focus-visible` rule over the shell's buttons, rows and inputs. **The shell
has a visible keyboard focus ring**, and a theme restyles it like any other
token.

## 3. Themes: four layers, and where a theme's reach ends

A theme is a folder — `manifest.json`, `theme.css`, optional `light.css`,
`dark.css`, `icons/` and `fonts/` — dropped into the client's shared themes
directory. Its stylesheet rewrites the tokens above and may select on the
`hs-*` class names, which are versioned API.

### The four layers

```css
@layer hs.base, hs.theme, hs.colourway, hs.guard;
```

- **`hs.base`** — this library's own rules.
- **`hs.theme`** — the worn theme's sheet.
- **`hs.colourway`** — the worn colourway's sheet.
- **`hs.guard`** — the approval surfaces' pinned rules.

A later layer wins **whatever the specificity**, which is how a theme and a
colourway compose without either knowing about the other: the theme owns shape,
depth, material and motion; the colourway owns colour and beats the theme on
it. Because a colourway assigns variables, and a variable is inherited rather
than overridden per rule, a colourway still recolours the guarded surfaces.

### Theme authoring contract — 2026-09-10

Sheets reject imports, remote URLs, `!important`, and unbalanced braces.
Approval class names are ordinary styling hooks. The final guard layer pins
presence and interaction (`display`, `visibility`, `opacity`, `pointer-events`,
`position`); typography, colours, dimensions, corners and spacing live in base
rules and can be themed. This is an operability convention, not a sandbox for
untrusted CSS: themes must come from authors the wearer trusts.

### Presentation belongs in class rules

Static presentation belongs in `packages/ui/src/shell.css` or `theme.css`,
under named `hs-*` classes. Interaction variants use `data-*` or ARIA states.
Inline styles carry measured positions, user-resized dimensions, content data,
and explicit component overrides. Do not put a fixed presentation value inline
where it prevents a theme from styling a component.

`--selection` and `--selection-ink` describe a selected row independently of
hover. Switch tracks and thumbs have their own radius and colour tokens.
Virtual sidebar slots use `--session-row-height`, `--subagent-row-height`,
`--project-row-height` and `--selection-bar-height`; `SidebarRowMetrics` measures
the styled slots so the virtual list and its painted rows agree. Theme authors
must keep virtual slots a positive, uniform height per role.

The shared product tokens (`--fg`, `--panel`, `--gold`, and related roles) map
to the shell palette within a shell scope. Embedded app realms receive the
same theme sheet, colourway, font faces, glass factor, text size and page zoom.
App views use the supplied root and UI library so that these choices inherit.

### The house style binds us, not a theme

The corner rule in §4 binds the built-in look. Themes may give each component
its own geometry: Cupertino uses modest rounded rectangles for text controls
and cards, circular icon buttons, and pill switches. A global pill radius is
not a substitute for styling those roles.

Cupertino's source is [a separate installable repository](https://github.com/T-R3x3r/hearthscale-cupertino).
It is not bundled: a person installs it into the user themes folder, and the
product has no Cupertino-specific branch. The folder is also the community
authoring example. Interface marks remain Remix Icon glyphs, with their
Apache licence in the icon folder.

### Sites that keep a literal, and why

Four places do not read a token, and none of them is an oversight:

- **The miniature window inside an Appearance preview tile.** Its corners are
  computed from its own tiny box, because the tile draws a *picture* of a
  control and not a control.
- **The wordmark's geometry.** `Lockup` and `StackedLockup` hold tuned numbers
  that move together under one `scale`. The lockup is one artefact, not a set
  of type and shape roles — never re-space it by eye.
- **`MonoLabel`'s default size**, which is a prop default rather than a
  declaration, and `ConnectorMark`'s inner mark size, which is derived from its
  own box and is geometry rather than a type role.
- **Document typography** has its own `hs-doc` class rules and can be styled
  independently of the surrounding shell.

## 4. House rules the components encode

- **One gold thing per view.** `<Button variant="gold">` is the single primary
  action on a screen. Everything else is `variant="outline"` or `"ghost"`.
  Gold also marks selection (`SegmentedControl`), presence (`StatusDot`) and
  liveness (`HearthPulse`) — never decoration.
- **Captions are mono.** Any label under ~11px uses `<MonoLabel>`: uppercase,
  wide-tracked, `--fg3`. Never set a small caption in the UI font.
- **Say what is wrong and offer one remedy.** Blocked states are a `<Notice>`
  holding a `<StatusDot on={false} />`, a sentence, and one `<GoldLink>` or
  `<GoldActionButton>`. No toasts, no banners, no modal errors.
- **Designed-but-unbuilt is shown, not hidden.** `<SettingRow comingSoon>` and
  `<ToggleRow comingSoon>` dim the row to 45% and disable it. Ship the surface,
  admit it is inert.
- **Desktop dialog, phone sheet.** `<Modal>` on desktop; `<Sheet>` below `md`.
  The sheet has no close button on purpose — drag it down or tap the backdrop.
- **Interface and transcript icons come from Remix Icon only**, and there are two vocabularies (below).
  Never mix in another icon set; a missing mark is picked and named on
  remixicon.com, never drawn by hand.
- **Brand geometry is fixed.** Use `<Lockup>` for mark + wordmark on a row, and
  `<StackedLockup>` where the surface has height rather than width. Never place
  a bare `<Mark>` beside hand-set text. Hearthscale Server wears `<Lockup server>`.
- **One kind of tooltip.** Every hoverable control that needs a label hosts a
  `<Tip>` inside an `hs-tipwrap` element, or uses `<HelpTip>` where a whole
  sentence is needed. Never set a `title` attribute: the browser draws that one
  itself, in no theme and on its own timing, and the two kinds side by side read
  as a bug. The system's window buttons are the one exception, and only because
  their tooltip cannot be turned off.
- **Corners are small and constant.** 6px for controls, 8px for rows, 10px for
  marks and openers, 12px for cards, windows and popups, 3px for pips.
  Never a pill, never a radius scaled to the element. Reach them by role name —
  `--r-ctl`, `--r-row`, `--r-mark`, `--r-card`, `--r-round`, `--r-xs` — never as
  a number. This binds us and every new surface; it does not bind a theme (§3).
- **Scrollbars are furniture.** `hs-scroll` gives a neutral thumb on
  `--scroll`, brightening to `--scrollhov`, inset from its track and carrying
  no stepper arrows. Setting the standard `scrollbar-width` or `scrollbar-color`
  anywhere makes Chromium drop every `::-webkit-scrollbar` rule, so the shell
  styles the pseudo-elements only.
- **Caption symbols are the system's, drawn by us.** On Windows the window
  controls are the OS's — that is what Snap Layouts reads — but the overlay
  paints no symbols, so `WinMinGlyph`, `WinMaxGlyph`, `WinRestoreGlyph` and
  `WinCloseGlyph` are the only ones there and light one at a time on `--capt` →
  `--text`. They stroke a whole device pixel, as the system does, and the close
  cross copies the mark the system paints over its own hovered button. They
  have no role, so no icon set replaces them; a theme recolours them through
  `--capt` and reaches nothing else.
- **Class names are public API.** Every component's root carries a stable
  `hs-*` class, with `data-variant` / `data-size` / `data-tone` / `data-state`
  hooks where an enum prop selects styling. Themes target these selectors, so
  they never change casually — a rename is a breaking change.

## 5. Icons: two vocabularies, one source

Every interface and transcript icon is a **Remix Icon** — https://remixicon.com/
(Apache-2.0). One source of glyph data, two role namespaces. Each glyph names
its Remix icon by the name shown on remixicon.com; the paths come from the
`remixicon` package. A drop-in icon set is a folder of monochrome SVGs named
`<role>.svg`, each drawn as a mask in the surrounding ink, and it replaces only
the roles it covers.

**The interface vocabulary** — `packages/ui/src/shell-icons.tsx`. Fill variants
by default, line variants where a lighter mark reads better. 83 roles:

`help` · `person` · `gear` · `dots` · `kebab` · `plus` · `pin` · `pencil` ·
`archive` · `trash` · `chevron-right` · `chevron-down` · `tree-chevron` ·
`laptop` · `network` · `server` · `cloud` · `subscription` · `check` ·
`market` · `folder` · `doc` · `back` · `forward` · `reload` · `expand` ·
`search` · `go` · `send` · `retry` · `edit` · `attach-plus` · `lock-closed` ·
`lock-open` · `palette` · `keyboard` · `package` · `plug` · `clock` · `eye` ·
`terminal` · `brain` · `sun` · `moon` · `chat` · `hammer` · `code` · `cursor` ·
`scroll` · `image` · `table` · `diagram` · `chart` · `fork` · `branch` ·
`tune` · `copy` · `close` · `globe` · `level-manual` · `level-auto` ·
`level-skip` · `integrations` · `skills` · `update` · `download` ·
`progress-1` … `progress-8` · `restart` · `project-open` · `project-closed` ·
`project-open-empty` · `project-closed-empty` · `side-wide` · `side-narrow` ·
`panel-closed` · `panel-open`.

The last four are the shell's own rectangles rather than Remix marks. The
window's caption glyphs, the session status mark and the brand are not icons
and carry no role. `UiIcon` sits over this table and names the topics the
interface talks about — `general`, `appearance`, `keybindings`, `providers`,
`connectors`, `integrations`, `skills`, `permissions`, `schedules`, `about`,
`archive`, `sessions`, `publishes`, `app`, `plugin`, `marketplace` — so a topic
wears one mark everywhere.

**The transcript vocabulary** — `packages/ui/src/chat-icons.tsx`, drawn through
`<ChatIcon>`. Remix line variants, so a running turn's marks read lighter than
the interface around them. It is replaced on its own, by a drop-in set's
`chat/` folder, and an app names a mark from this list for its own tools. 20
roles:

`back` · `brain` · `camera` · `check` · `chevron-down` · `alert` · `clock` ·
`code` · `eye` · `globe` · `hammer` · `image` · `keyboard` · `click` ·
`scroll` · `search` · `pen` · `terminal` · `wrench` · `x`.

A third, smaller set — `icons.tsx` — is the marketing site's own 20×20 stroked
drawing, and belongs to that surface alone.

**A mark's size is layout, and layout is the product's.** A theme changes what
a mark *is*, never how big it is: there is no icon-size token, and every size
comes from the call site. Where a surface draws an application's own picture in
place of a role mark, it draws it at exactly the size that role mark takes, in
a square box, so no layout moves when an app brings an icon of its own.

## 6. A representative screen

```jsx
<ThemeRoot theme="system" style={{ minHeight: '100dvh' }}>
  <PageHeader title="Devices" relayStatus="connected" />
  <div style={{ maxWidth: 840, margin: '0 auto', padding: '40px 28px' }}>
    <PageTitle lead="Machines running the Hearthscale client. Models on these answer your chats.">
      Your devices
    </PageTitle>
    <Card flush>
      <ListRow>
        <StatusDot on ring />
        <div style={{ flex: 1, minWidth: 180 }}>
          <p style={{ margin: 0, fontSize: 14.5, fontWeight: 600 }}>Mac mini (living room)</p>
          <p style={{ margin: '3px 0 0', fontSize: 12.5, color: 'var(--fg2)' }}>
            Online now · Apple M2 Pro · 32 GB
          </p>
        </div>
        <Button size="sm" icon={<RenameIcon />}>Rename</Button>
      </ListRow>
    </Card>
  </div>
</ThemeRoot>
```

Read `styles.css` and its imports before styling anything unusual — the
compiled theme is the authority, and each component's `.prompt.md` carries its
real props.

### Vendor brand marks - 2026-09-10

Vendor logos use `BrandMark` from `packages/ui`, generated from LobeHub
(`@lobehub/icons-static-svg`, MIT) and Simple Icons (CC0). This exception is
limited to identifying model makers, runtimes, providers and connector services;
interface and transcript action glyphs continue to use Remix Icon.

### Settings cards — 2026-09-10

`SettingsCard` encloses a logical group, including its empty state and actions.
Outer outlines and inner dividers both use the faint `--line` colour.
Nested `hs-setrow` elements have dividers, with no inner border or fill.
`hs-settings-group` separates permission categories within that card. Notes
and actions share the rows’ 18px inset. `hs-settings-content` and the chat
composer share `--content-width` (778px); settings have 29px side gutters.
Category pages use section headings beneath the breadcrumb, without a second
page title. Sidebar headings align with navigation icons.
Section search fields and folder actions sit beside the heading, aligned to
the right edge of the cards. Heading search fields are 240px wide by default.
App, plugin and connector management actions sit below the cards, flush with
their right edge. Menus open toward the window interior and flip or shift to
stay visible. Their selected and hovered rows use the shell menu palette,
independent of the recessed settings control fill.


Every settings group requires a `SettingsSection`, including the first group
and empty lists. Use `first` on a first heading inside a wrapper. Headings use
a 30px minimum row height and the shared settings scroll container reserves
symmetric scrollbar gutters; do not add page-specific widths or top insets.
`SelectionDialog` supplies a modal icon/name list with the shared Toggle component,
keyboard focus containment, a cancel action and an explicit submit action.

Selection-dialog rows share the header content edges, with no nested inset.
A `--line` hairline separates the controls from the selectable list.

Chat message rows use a 4px horizontal inset, matching the timing summary's
text edge. Sent prompts, streamed replies and settled replies share that inset;
the composer and settings column keep their own width.
All shell search fields use `SettingsSearch`: an empty, unfocused hint is
centered and slides left on focus. Use short hints that fit clear of the search
icon without truncation. Clicking any part of the field focuses its input.

## Shader imagery

Paper Shaders is the shared shader library for desktop and website artwork.
Import components and types through `@hearthscale/ui/shaders`. Compose reusable
recipes in `packages/ui`, with sized canvases and reduced-motion support.
`HeatmapPicture` is the gold onboarding recipe (`hs-heatmap-picture`); its default
image is the Hearthscale mark, generated from `web/brand/mark.svg`.
`ServerPicture` and `AppsPicture` draw glass tiles over `MeshBackdrop`, the
drifting mesh in the shell window's wash colours; `picture.tsx` holds both
parts. Every animated recipe reads `useReducedMotion` and holds still. Paper
shaders render on the client using WebGL2; keep offline image inputs local.
