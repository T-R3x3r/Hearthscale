# @hearthscale/ui

The design system every Hearthscale surface is built from — and nothing
else: the programs of this repository compose these components and add no
visual elements of their own, and an app's view draws with the same tokens,
classes and parts through `@hearthscale/app-ui`. The vocabulary it
implements is defined in `.design-sync/`.

## Entries

| Entry           | What it holds                                                                                                 |
| --------------- | ------------------------------------------------------------------------------------------------------------- |
| `.`             | Every component, the frame, the chat, the view host and the icons                                             |
| `./shaders`     | The Paper shaders and the pictures drawn with them (`HeatmapPicture`, `ServerPicture`, `AppsPicture`)         |
| `./server`      | What `apps/api` renders on the server: the Marketplace's pages, the sign-in mail and the usage dashboard      |
| `./docs`        | The documentation content tools without React, for the site's build and its search index                      |
| `./kit`         | The parts a view may draw, which `@hearthscale/app-ui` publishes                                              |
| `./ui.css`      | The stylesheet: the tokens, the `hs-*` classes and the layers                                                 |
| `./view-host/*` | The view host's own pages (`sandbox.html`, `view.html`, `forget.html`), which the desktop's main build copies |

`src/market/` draws the Marketplace once for three hosts: the desktop's
tab, the site and the api's server render.

Everything renders inside a single `<ThemeRoot>`, which provides the
`.hs-shell` scope that all tokens live on:

```tsx
import { ThemeRoot } from '@hearthscale/ui';
import '@hearthscale/ui/ui.css';

<ThemeRoot theme="system" style={{ minHeight: '100dvh' }}>
  <App />
</ThemeRoot>;
```

## The chat and the views

`<Chat>` is the transcript plus the composer, fed by a `ChatSource` the
desktop fills from the client.

A tool result that names a view renders through the MCP Apps SDK
(`@modelcontextprotocol/ext-apps`, pinned). `ViewFrame` is the trusted
host: a sandboxed proxy iframe (`src/view/sandbox.html`, served by the
desktop on `hs-view://proxy.<app>.view`) around the view's document, with
the host's answers coming from a `ViewSource`. The host's end of that
channel is `FrameTransport` (`src/view/frameTransport.ts`), not the SDK's
`PostMessageTransport`, which hands every message to `console.debug`:
Chromium keeps every console argument for as long as the window lives, and
the message that loads a view carries its whole document. Every view runs on its
app's origin, `hs-view://<app>.view`, starting from `src/view/view.html`,
which takes the view's document from the proxy at each load. The app's
views share that origin's browser storage, which the desktop clears with
`src/view/forget.html`, a page on that origin, once the platform holds
neither the app nor what it left behind. The proxy's host lies under the view's, so Chromium
runs both in one process, and the view cannot reach into the proxy, whose
origin differs. It offers the `hearthscale/*`
extensions and `openai/files/open` that the view's app names in `uses`,
refuses the rest and every
call that needs a click the view did not get, and hands the others to the
source's `extensions`, which also sends the view its notifications. A
packaged view's document links the kit from the daemon: `ui.css` with
the tokens and `hs-*` classes, and `remixicon/remixicon.css` with the
Remix Icon font, as `@hearthscale/app-ui` builds them from this package's
build. The parts a view may draw are the `kit` entry (`src/kit.ts`), which
that package publishes. The view's document wears the
host's appearance from its first paint (the daemon leaves a marker in its
head that `ViewFrame` fills) and follows it through the host context. The
desktop's chat draws the place the host keeps for a view (`ChatSource.views`).
A result's view shows the host's bar over it, with its app's name and, where
the app allows `fullscreen`, the presses that move it; the host moves the same
frame into a tab of its own or a modal over its tile and back when the person
presses one or the view asks for `fullscreen` or `inline` (`DisplayHost`).
A view surface that fills a tab is a `TabViewTarget`, and a view a view of
the same app opens over its tile is a `ViewModal`. A view that fills a tab
reserves host slots for the shell's trusted parts (the chat, the composer,
the cards, the live terminal, the tab's web page) and names its tab;
`src/chat/slots.ts` checks each report (`SlotHost`, `TabName`) before the
shell draws the parts over the view.

## The frame

`Rail` (`src/rail/`) is the column of app icons with its ladder at its foot.
The ladder, and the controls a tile's `Lane` ends with, are each a `Fan`
(`src/fan/`): buttons folded into the place of the last one, which a hover
unfolds.
`Workspace` (`src/workspace/`) lays one to four tiles with their `Divider`s
from the geometry in `geometry.ts`, and its `SurfaceLayer` keeps every live
view and web page in one stable layer that it places over their tabs, so a
frame never reloads when a tile moves. A `Tile` (`src/tile/`) is a `Lane`
above a panel; the lane holds the tile's `TabStrip` with its `TabCard`
(`src/tabs/`).

## The shell's trusted parts

`AskPanel` draws an approval card, `ShellConfirm` a confirmation the shell
asks itself, `PermissionLevelControl` and `LevelMark` the permission levels,
and `LiveTerminal` the person's own shell on `Terminal`. Only the shell
draws them, and no app frame covers them.

## Icons

Every interface mark is a Remix Icon, pinned at 4.8.0, through two role
tables: `src/shell-icons.tsx` for the interface and `src/chat-icons.tsx` for
the transcript's tool marks. `src/ui-icons.tsx` maps each topic to its
interface mark. `scripts/remix-icons.mjs` writes `src/remix-paths.ts` from
the names the two tables give, and a theme's `icons/` folder may replace
the marks by role.

The workspace lays each surface on the device pixels inside its tile's
border (`surfaceRect`): the compositor draws a frame's document from a
whole device pixel, so a frame on half a pixel shows all its text half a
pixel off the shell's own. Layout keeps lengths in 1/64 pixel, so at a device
scale of 1.5 only every third device pixel is exact, and a few glyph
edges in a view still differ from the same text in the shell.

## The usage dashboard

The api draws the dashboard at `admin.` from the server entry, with no
script but the scheme's. `DashboardFrame` is a page on the shell's colour
field under a floating glass bar, as the site's navigation floats: the
lockup, and the links to the pages, the one on screen on a glass plate.
The links keep a gap, so no two plates touch. Under
1100px the links fold into a sheet that the bar's menu button opens
through a checkbox, with no script. `Bento` lays `BentoTile`s on twelve
columns, a quarter or a third tile taking half the row under 1100px and
every tile the whole row under 720px; `Figures` are glass tiles of
headline numbers across the grid, and lie flat on a tile they stand in.
`DataTable` is a table of figures flush with its tile, and `DashboardNote`
the sentence that says why a page shows no figures.
The mark's gold, top to bottom, colours only the bars of `BarSeries` and the
counted countries of `WorldMap` and its scale; headline numbers and the
link on screen keep the text's ink. Nothing is filled with the flat accent.

`WorldMap` draws `src/world-paths.ts`, which `scripts/world-map.mjs`
writes at each build: Natural Earth's 1:110m countries (public domain) from
`world-atlas` (ISC), turned into GeoJSON by `topojson-client`, projected
with Equal Earth by `d3-geo`, and keyed by ISO 3166-1 alpha-2 code through
`i18n-iso-countries`. The four are build tools only; the page carries the
paths. A country's gold grows with the square root of its share of the
largest count, from the faint gold of `--map-floor`, so a single visitor
still shows.

## Sign-in surfaces

`SignInMethod` draws the shared email/social sign-in control. The server entry
exports `SignInEmail`, an inline-styled email document using the light palette.
`CodeInput` uses MIT-licensed `input-otp` for six visual digit slots over one
native input, preserving continuous typing, paste, autofill and accessible editing.
The build copies `web/brand/mark-1024.png` to `dist/email/mark.png` for inline
email attachments. Web fonts and CSS gradients depend on the mail client;
the code and actions remain readable when those styles are stripped.

## Paper Shaders

Import any Paper shader, preset, or its types from `@hearthscale/ui/shaders`.
This separate entry works in the Electron renderer and in any Vite page;
consumers bundle only the shaders they import. It pins `@paper-design/shaders-react`
and its shader engine to 0.0.80. React 19 and WebGL2 are required; no service,
native runtime, or model is involved. Mount shaders on the client and give them
an explicit size or a sized container.

The entry also exports `ServerPicture` and `AppsPicture`, the onboarding's
pictures of the Server and of the apps.

`HeatmapPicture` supplies the gold onboarding preset and the bundled Hearthscale
mark, fills its container, and respects live reduced-motion changes. The UI build
generates its image from `web/brand/mark.svg`. It accepts
Paper's `HeatmapProps`, including another `image`, palette, and dimensions. Other
Paper components retain their upstream props and motion behavior; callers must
handle reduced motion for animated uses. Paper pauses animation when the document
is hidden or the element is outside the viewport. Keep image inputs local for
offline use. Preserve the Paper attribution and license in third-party notices.

```tsx
import { HeatmapPicture, MeshGradient, LiquidMetal } from '@hearthscale/ui/shaders';
```

## Tokens

Defined on `.hs-shell` in `src/theme.css`, one set for the dark scheme and
one for `[data-theme='light']`:

| Group    | Variables                                                                                                                                                                                                                                                                                                                                                     |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Surfaces | `--bg` `--fadeL` `--glassrgb` `--glassa` `--glass` `--wino` `--panergb` `--pane` `--gloss` `--glossline` `--win` `--winb` `--card` `--cardb` `--line` `--sline` `--barbg` `--tiprgb` `--tipa` `--tipbg` `--tipline` `--glimmer` `--plate` `--plate-menu`                                                                                                      |
| Text     | `--text` `--mut` `--dim` `--link` `--capt` `--capt-close` `--capt-close-ink`                                                                                                                                                                                                                                                                                  |
| States   | `--hov` `--hov-page` `--act` `--btnhov` `--focus` `--selection` `--selection-ink` `--ok` `--warn` `--bad` `--bad-ink` `--info` `--waytile-hover`                                                                                                                                                                                                              |
| Accent   | `--accent` `--accent-ink` `--accent-grad` `--accent-grad-off` `--accent-shadow` `--accent-shadow-off` `--accent-glow` `--accent-sheen` `--accent-bevel` `--accent-glimmer` `--mark-hi` `--mark-lo` `--mark-grad` `--mark-glow` `--map-floor`                                                                                                                  |
| Chat     | `--bubu` `--bubut` `--chip-*` `--diff-*` `--chat-size` `--chat-lh`                                                                                                                                                                                                                                                                                            |
| Overlays | `--scrim` `--scrim-ink` `--scrim-soft` `--drop-border` `--scrim-dialog` `--scrim-walk` `--scroll` `--scrollhov` `--scroll-size` `--scrim-feature` `--page-ground` `--scrim-tour`                                                                                                                                                                              |
| Corners  | `--r` `--r-ctl` `--r-card` `--r-tile` `--r-sm` `--r-round` `--r-pill` `--r-icon` `--switch-radius` `--switch-thumb-radius`                                                                                                                                                                                                                                    |
| Depth    | `--bw` `--ring` `--gloss-edge` `--shadow-pop` `--shadow-float` `--shadow-modal` `--shadow-drag` `--shadow-raise` `--wshadow` `--shadow-orb` `--shadow-orb-lift` `--shadow-swatch` `--gloss-orb` `--shadow-thumb` `--ring-marker` `--shadow-logo` `--gloss-logo` `--shadow-feature-logo` `--gloss-fill` `--gloss-fill-edge` `--shadow-press` `--shadow-ticked` |
| Material | `--blur-surface` `--blur-overlay` `--blur-sheet` `--blur-tip` `--grain` `--grain-image` `--gs` `--blur-glass` `--blur-film` `--blur-copy` `--glass-on-*` `--film-*` `--picture-*` `--heat-*`                                                                                                                                                                  |
| Space    | `--space` `--pad-*` `--gap-*` `--h-ctl*` `--icon-ctl-*` `--drawer-inset` `--content-width` `--sidebar-*` `--*-row-height` `--selection-bar-height`                                                                                                                                                                                                            |
| Frame    | `--w-rail` `--icon-ctl-rail` `--gap-rail` `--edge` `--h-lane` `--h-lane-low` `--h-tab` `--tabcard-w` `--tabcard-dip` `--tab-text-min` `--cut-fade` `--h-lane-rule` `--lane-rule-alpha` `--gap-tile` `--grab-inset` `--w-tile-min` `--h-tile-min` `--w-sidebar`                                                                                                |
| Fan      | `--fan-tuck` `--blur-fan` `--rung-pressed-alpha` `--dur-stagger`                                                                                                                                                                                                                                                                                              |
| Motion   | `--ease-out` `--dur` `--dur-slow` `--dur-spin` `--dur-shine` `--dur-flash` `--dur-copied` `--dur-scroll` `--press` `--press-fade` `--hov-lift` `--dur-glow`                                                                                                                                                                                                   |
| Type     | `--fs-*` `--fw-*` `--lh-body` `--font-app` `--font-mono` `--font-brand`                                                                                                                                                                                                                                                                                       |
| Switch   | `--switch-gloss` `--switch-gloss-on` `--switch-thumb` `--switch-thumb-on`                                                                                                                                                                                                                                                                                     |

[`TOKENS.md`](TOKENS.md) lists every token with its default, its light value
and who may set it. `scripts/tokens.mjs` writes it from `src/theme.css` at
each build.

**Corners.** Every rounded box takes one corner, `--r` (12px), through the
role that names what the box is: `--r-ctl` (buttons, inputs, rows, rail
plates), `--r-card` (cards, menus, tips, blocks, pictures) or `--r-tile`
(the window's panels, dialogs, sheets, the composer and its drawers). The
three default to `var(--r)`, so a theme sets one value or splits them. A
box under 26px tall (a key, inline code, a 22px icon button, a favicon)
takes `--r-sm`, half the control corner, because the control corner would
turn it into a pill. Tags, badges and avatars are pills (`--r-pill`), dots
and round buttons are circles (`--r-round`), and an app icon's corner
scales with the icon (`--r-icon`). The switch keeps corners of its own.

**Space.** `--space` (4px) is the scale's unit. Every inset, gap, offset,
line box and part size is a count of it, written `calc(var(--space) * n)`,
and so are the space and frame tokens, so a theme that sets the unit
changes the density of the whole app. A literal length stays only where it
is not a design length: a hairline or a stroke, the switch, the travel of a
motion, a picture drawn at its own size, and the top lane.

**Frame and motion.** A lane at the window's top is the caption controls'
height, `--h-lane` (42px); the main process draws those controls at the same
height. Container breakpoints are written in the rules: CSS reads no custom
property inside a `@container` or `@media` condition.

**Motion.** Every small change moves quickly, and every move runs on one
decelerating curve, `--ease-out`. A hover's plate and ink, a fade in or out
(a tip, the tab card, a row's actions), a field's placeholder making way, a
menu coming in from just above where it settles, a strip's tab coming in
from just before it, and a move inside a strip or the rail take `--dur`:
the tab card's glide from tab to tab, the hovered tab's growth, a tab's
close, a rail plate making room, the switch. A tile or a tab that opens and
a fan that unfolds take `--dur-slow`: the new tile slides open from its edge
while the tile it split from gives way, a new tab widens from nothing, and
each button of a fan leaves its fold `--dur-stagger` after the one before
it. The plate and
ink of `hs-hovbox` and `hs-hovbox-ink` come in on `--dur` and go at once, so
a fast pass down a menu leaves no row lit behind the pointer. A menu that
closes, a tile that closes, swaps, maximizes or restores, and content that
appears are cuts. Under `prefers-reduced-motion` every duration of a move
is `0s`, so every change is a cut. The loops (`--dur-spin`, `--dur-shine`)
stop by name there.

## Stable class names

Every exported component carries its class on the root element. Components
whose styling branches on a prop mirror it as a `data-*` attribute.

| Component     | Class                                    | Variant hooks                            |
| ------------- | ---------------------------------------- | ---------------------------------------- |
| ThemeRoot     | `hs-shell`                               | `data-theme="light" \| "dark"`           |
| Mark / Lockup | `hs-mark` / `hs-lockup`                  |                                          |
| Button        | `hs-button`                              | `data-variant`, `data-size`, `data-full` |
| IconButton    | `hs-icon-button`                         | `data-size`                              |
| Notice        | `hs-notice`                              |                                          |
| Card          | `hs-card`                                | `data-variant`, `data-tone`              |
| Label / Mono  | `hs-label` / `hs-mono`                   |                                          |
| PageTitle     | `hs-page-title`, lead `hs-page-lead`     | `data-hero`                              |
| FactRow       | `hs-fact-row`                            |                                          |
| TextField     | `hs-text-field`                          |                                          |
| Toggle        | `hs-tog`                                 | `data-on`                                |
| Modal         | `hs-modal`, backdrop `hs-modal-backdrop` |                                          |
| CodeBlock     | `hs-code-block`                          |                                          |
| Diagram       | `hs-diagram`                             |                                          |
| Chart         | `hs-chart`                               |                                          |
| HearthPulse   | `hs-hearth-pulse`                        | `data-variant`, `data-state`             |

## The theme API

A theme is a folder. Dropped into `<shared>/themes`, or named in
`HEARTHSCALE_DEV_THEME` for a development run of the desktop client, it is
worn from the client's Appearance page. The theme guide of the developer
documentation (`apps/landing/docs/developers/themes`) tells theme authors
what this section, `TOKENS.md` and `CLASSES.md` hold; change it with them.

```text
<shared>/themes/<folder>/
  manifest.json     id, name, version, description required
  theme.css         the shape sheet                optional
  light.css         the light colours              optional
  dark.css          the dark colours               optional
  icons/            manifest.json + <role>.svg     optional
  fonts/            manifest.json + face files     optional
```

The manifest's `id` equals the folder's name, and `author` is optional:

```json
{
  "id": "cupertino",
  "name": "Cupertino",
  "version": "1.0.0",
  "description": "The shape of macOS.",
  "author": "Alexis C"
}
```

The files present decide what the folder is offered as — `theme.css` makes
it a theme, `light.css` with `dark.css` a colourway, `icons/` an icon set,
`fonts/` a font — and one folder may be all four. The four are independent
preferences, so any theme's shape composes with any colourway's colours.

**Write tokens first.** A token is inherited, so a rule that resolves
through one follows whatever the wearer picked. The class names in
[`CLASSES.md`](CLASSES.md) are the second surface — versioned API,
selectable from `theme.css` for shape, density and motion. `TOKENS.md`
marks who may set each token:

- A theme's `theme.css` may set every token but those written at run time
  (`--gs`, `--chat-size`, `--compose-height`, the Marketplace banner inputs
  and the map's `--share`) and those built from `--gs` (`--glass`,
  `--wino`, `--pane`, `--tipbg`), which follow their inputs.
- A colourway's `light.css` and `dark.css` set colours only. The alphas,
  shadows, grain and gradient geometry (`--glassa`, `--tipa`, `--grain`,
  `--wshadow`, `--accent-shadow`, `--accent-glow`, `--fadeL`, `--gloss`)
  belong to the theme, so a theme's depth and glass survive any colourway.
  The accent ramps (`--accent-grad`, `--accent-grad-off`) are colours.
- A rule on plain `.hs-shell` in a theme beats the base's light override and
  its reduced-motion block. A theme that splits a token by scheme sets it on
  `.hs-shell[data-theme='light']` and `[data-theme='dark']`, and a theme that
  sets the duration of a move (`--dur`, `--dur-slow`, `--dur-stagger`,
  `--dur-scroll`) repeats the `prefers-reduced-motion` block.

**Four cascade layers**, declared at the top of `theme.css` and applied in
this order:

```css
@layer hs.base, hs.theme, hs.colourway, hs.guard;
```

`hs.base` holds this package's own rules; `<ThemeRoot themeCss>` injects a
theme's sheet into `hs.theme` and each palette into `hs.colourway`. A later
layer wins whatever the selectors say, which is why a theme beats the base
and a colourway recolours a theme without either knowing about the other.
`hs.guard` is last and pins approval presence and interaction. Their visual
style remains themeable; the guard is not a sandbox for untrusted CSS.

**The lint.** A sheet is read before it is worn, and rejected — listed with
the file and the line, and unwearable — when it contains:

| Rejected                                           | Why                                                                                         |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `@import`, `url(http…)`, `url(https…)`, `url(//…)` | the client reads nothing off the network                                                    |
| `!important`                                       | it would outrank the colourway layer above it                                               |
| unbalanced braces                                  | a stray `}` would close the layer wrapper and leave the rest of the sheet above every layer |

A scheme sheet also names `--bg` or `--capt` written as anything but a plain
colour: the window frame paints before any cascade exists and reads those
two as literals.

Inline React styles beat every stylesheet, in every layer, so a property a
theme is meant to reach lives in the class rule rather than the `style`
prop.

## Build notes

`pnpm --filter @hearthscale/ui build` builds the contract package, writes
`src/remix-paths.ts`, `src/brand-svg.ts` and `src/world-paths.ts`, draws the shader mark from
`web/brand/mark.svg`, compiles the library into `dist/`, writes `ui.css`,
`TOKENS.md` and the vendored fonts, and copies the view host's pages. Every
consumer reads `dist/`, so an edit here shows in the desktop, the Server's
pages or the site only after this build, and in a view only after
`@hearthscale/app-ui` and the platform are built again.

`ui.css` is compiled from `src/theme.css`. Its Tailwind import scans no
source, so the sheet carries Tailwind's preflight and no utility classes: a
utility class in a component draws nothing, and a component's look is its
`hs-*` rule.

## Shell styling

`src/shell.css` holds the shell component presentation in the base layer,
beside the frame's `rail.css`, `tile.css`, `tabs.css` and `workspace.css`
and xterm's own sheet, all imported into `hs.base` by `theme.css`.
Use named classes and `data-*` state hooks instead of static inline styles.
`--selection` / `--selection-ink` separate selection from hover; switches use
`--switch-radius`, `--switch-thumb-radius`, `--switch-thumb`, and
`--switch-thumb-on`. A view's document carries the `.hs-shell` scope too.

`hs-sidebar-metrics` holds the themed virtual slots (`hs-session-slot`,
`hs-subagent-slot`, `hs-project-slot`) an app's sidebar measures. Set
positive heights through `--session-row-height`, `--subagent-row-height`, and
`--project-row-height`; avoid margins on virtual slots. The selection toolbar
uses `--selection-bar-height`.

[Cupertino](https://github.com/T-R3x3r/hearthscale-cupertino) is the installable
example. Its source and release tooling live in that repository.

`ModelBrowser`, `ModelBrowserRow`, `ModelHeader`, `ModelTile` and `ModelStat`
provide the shared model browsing layout. The rows are keyboard-operable buttons;
static presentation lives in `shell.css`. `BrandMark` draws the vendor logos
of LobeHub and Simple Icons and the two marks vendored in `brand/` (Tux and
the Windows tile), which `scripts/brand-marks.mjs` writes into
`src/brand-svg.ts`; action glyphs remain Remix Icon.

Settings groups use `SettingsCard` when headings, lists and actions need one
outer border. Its nested `hs-setrow` elements only draw internal dividers.
Use `hs-settings-note` for empty states and descriptions, and
`hs-settings-actions` for inset action rows. Desktop and Server share
`hs-settings-content` and the composer’s `--content-width`.

`hs-settings-management` places app and connector management below cards,
aligned to their right edge. `MenuSurface` anchors to the triggering element
through Floating UI, flips and shifts within the window, and scrolls long
lists. Settings pickers and help tips portal into the nearest modal panel,
or the shell outside a dialog. The modal panel permits popup overflow while
its content owns scrolling; menus stay above dialog content and inside its
focus scope.

Every settings group starts with `SettingsSection`. Its minimum 30px height
keeps headings aligned with and without actions. `hs-settings-scroll` reserves
symmetric scrollbar gutters so long pages align with short pages.
`SelectionDialog` is the shared modal selection list: icon and name at the left,
existing Toggle at the right, explicit submit, pending and error states.
`SettingsSelect.placeholder` labels an empty trigger without adding a menu item.

Selection dialogs focus their heading on open, leaving switches unoutlined
until keyboard navigation reaches them.

Text inputs show nothing on focus: no outline, no border colour, no ring,
in any component and on any surface. The caret is the focus. A text control
matches `:focus-visible` on a click as well, so any focus treatment would
draw on every click.

Selection-dialog footer actions are `Button`s (`hs-button`). The body is
constrained to the viewport; its list can shrink and scroll while the footer
stays visible. Description and error text have bounded overflow.

`SettingsSearch` is the shell search field. Its
label makes the entire field focus the input; use short hints that fit clear
of the icon and move left on focus. `.hs-turn` aligns sent and assistant
messages with the timing summary's 4px inset, including during streaming.

`OverlayScroll` holds the rows of a sidebar under its search field. Its bar
lies over the right end of the rows, so a list that overflows keeps the
field's width. The field and the rows stand `--pad-sidebar` in from the
tile's top, its left and the hairline at the column's right.

## Documentation figures

DocsMarkdown accepts a `:::figure{caption="…"}` container around a Markdown
image. It renders a semantic figure and caption, with theme-aware spacing and
a keyboard-accessible link to the full-size image. The same renderer serves
the website and desktop Help.

## Model management

`ModelLibraryRow` keeps a model's name, facts and state readable while showing
management actions on hover and keyboard focus. Use `SettingsTabs`,
`SettingsInput`, `SettingsFileInput` and `SettingsTextArea` for model settings and previews.
`SettingsBreadcrumbs` names an inner-window detail page and its parent navigation.
Settings tabs select with glass buttons. Dropdowns, numeric fields and file
pickers share the 30 px control height; menus cannot be narrower than their trigger.
Settings controls use the desktop's existing flat tokens. Numeric inputs hide
native spinners and provide accessible theme-aware step buttons. Notes outside
cards align with the card text inset. Model capability marks cover declared Hub
tasks independently of vision, tools and reasoning.
`ModelMediaOutput` presents a generated image or audio clip with a save link;
audio playback uses the browser's native controls.

Settings selects are buttons with keyboard-operable menus: arrows navigate,
Enter selects and Escape returns focus to the trigger. `SettingsTabs.panelRef`
resets a linked scroll panel to its heading when the category changes. `MenuSurface.keyboard`
enables this behavior for other pickers. `Modal` traps focus, closes on Escape
and restores the opening control's focus. Text inputs retain the design system's
caret-only focus treatment.

`ModelRuntimeRow` leads with the runtime name and uses compact `ModelDetails`
chips for supported tasks and formats. Acceleration/build labels sit above their
selectors, with most width assigned to the complete build name. Controls stack
in narrow cards; actions occupy a footer only when an action is available.

`ModelHeader` keeps its tile and title in one grid row and places its action
on a separate full-width row. Repository subtitles truncate on one line so
long identifiers cannot squeeze the model name. `ModelBrowser` gives the list
38% of its width, and at least 280px or 42%, whichever is less, leaving the
remaining width for model details.

`SidebarAction` draws the Server dashboard's full-width Start and Shutdown
action. `useEscape` runs an action on an Escape that no dialog, menu or field
took first.
`SettingsButton` accepts a label or children and supports form submission.
`ModelAvatar` renders the catalogue's publisher identity on every model surface;
Hub identities use the publisher avatar, not an architecture-based brand guess.
`ModelDetails` groups labeled values into chips and places labeled capability
marks on their own row. Its `compact` variant reuses the same chips inside
download cards, without adding another card's inset; capabilities are optional
for artifact metadata. `ModelCapabilities` supports both compact icon-only rows
and that labeled detail presentation.

`ModelPicker` is the picker of a conversation's or an app's model, with
**Use the default model** where `onDefault` is given, and **Get more
models** last where `onExplore` is given and `discoverTask` gives the kind
a task, and `ModelMemory` the
memory a model takes. `ThinkingControl` sits beside the picker: the
thinking level in force and a menu of **Default**, with the level it
stands for, and the levels the model's card lists, the names from
`REASONING_LABELS`. `UsageData` is the Share usage data switch and the
dialog of what each sender sends: its queued and sent events exactly as
they leave, and a Server's weekly performance reports.

`ModelFit`, `ModelExecution` and `ServerLog` provide shared memory estimates,
live inference progress and bounded diagnostic views. Unknown progress does
not acquire a percentage. The semantic `--info` color marks partial GPU fit.
`ModelFit` shows `modelFit` of `@hearthscale/contract` for a model's files and
role on the computer the Server states. Its `icon` variant shares the badge's
calculation and colors, with
accessible text and a hover tip. `SettingsSelect` options accept a noninteractive
`trailing` node at the right of the row for these estimates. Descriptive
tooltips wrap, including unbroken device names.
