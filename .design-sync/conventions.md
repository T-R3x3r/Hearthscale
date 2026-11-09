# Building with Hearthscale

Hearthscale is a local-AI product: people run a model on their own machine and
talk to it from a desktop client. The interface is a glass frame — a dark or
light sheet over a field of soft colour blobs, with a solid inner window
floating on it — quiet and dense, one accent colour, no decoration, and it
never pretends work is happening somewhere it isn't. Every state the product
can be in has a designed, honest presentation.

Metadata uses labeled values, subtle shared detail chips, commas or separate
rows. Do not use middle dots or bullet separators between UI values; the lint
rule `no-restricted-syntax` refuses a `" · "` in the desktop and in this
library.

## 1. Wrap everything in `<ThemeRoot>` — nothing is styled without it

Every colour, radius, size and font in this system is a CSS custom property
defined on the `.hs-shell` class, which **only `<ThemeRoot>` renders**. A
component mounted outside it inherits nothing and paints as unstyled browser
default.

```jsx
<ThemeRoot theme="system" style={{ minHeight: '100dvh' }}>
  {/* the whole app */}
</ThemeRoot>
```

`theme` is `"system"` (default, follows the OS), `"light"`, or `"dark"`. Use one
root for the whole app, never one per screen. Both schemes are complete — never
hand-write a dark-mode override. The root paints the glass sheet itself
(`--bg` under `--fadeL`), so a page needs no background of its own.

## 2. Style with the tokens, not with new utility classes

A component in this library has **no look in `style`**: its colours, corners,
insets, gaps, faces and sizes are rules on its `hs-*` class in `shell.css` or
`theme.css`, where a theme reaches them. `style` carries only what is measured
at run time: a position, a size a person dragged, a value from content.

`styles.css` is a **compiled** stylesheet and contains no utility classes: a
utility class you invent will not exist. An app's own view is the one
place where no theme selects on the elements, because the elements are the
app's. There, for the app's own layout and glue, use inline styles that
read the tokens:

```jsx
<div style={{ display: 'flex', gap: 'var(--gap-row)', padding: 'var(--pad-card)',
              background: 'var(--win)', border: 'var(--bw) solid var(--winb)',
              borderRadius: 'var(--r-card)' }}>
```

### The colour axis

| Group        | Tokens                                                                                                                                                                                                                          |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sheet        | `--bg`, `--fadeL` (the colour blobs), `--glass`, `--gloss`, `--glossline`, `--grain`, `--barbg`                                                                                                                                 |
| Glass factor | `--gs` (-1..1 around the designed look, set inline by the desktop), `--glassrgb`, `--glassa`, `--wino`, `--panergb`, `--pane`, `--glimmer`                                                                                      |
| Inner window | `--win`, `--winb`, `--wshadow`, `--line` (hairline), `--card`, `--cardb` (control border), `--sline`                                                                                                                            |
| Ink          | `--text` (primary), `--mut` (secondary), `--dim` (muted, captions), `--link` (a link in text), `--capt` (caption symbols)                                                                                                                                  |
| States       | `--hov` (`--hov-page` on a page, `--hov-plate` on a settings card), `--pressed` (a control pressed), `--act`, `--btnhov`, `--selection`, `--selection-ink`, `--scroll`, `--scrollhov`                                              |
| Accent       | `--accent` `#ff9d2e`, `--accent-ink` (text **on** the accent), `--accent-grad` (the fill of a call to action only), `--accent-grad-off`, `--accent-shadow`, `--accent-glow` (the glow under a primary button)                                   |
| Mark         | `--mark-hi`, `--mark-lo` (the mark's two gradient stops; a colourway recolours them with the accent), `--mark-grad` (the mark's fade: the gold fill of everything but a call to action) |
| Status       | `--ok`, `--info` (blue informational state), `--warn`, `--bad`                                                                                                                                                                  |
| Diff         | `--diff-add`, `--diff-add-gutter`, `--diff-del`, `--diff-del-gutter`, `--diff-pick` — mixed from `--ok`, `--bad` and `--accent`, so recolouring those recolours a patch                                                         |
| Chips        | `--chip-file`, `--chip-folder`, `--chip-skill`, `--chip-comment`, `--chip-terminal` — the composer's chips, one soft tint per kind, mixed from the status hues                                                                  |
| Marketplace  | `--market-blob-1` to `--market-blob-4`, `--market-wash-top`, `--market-wash-foot` (the front's banner: four blobs over a wash; a colourway recolours them); `--market-hero-ink`, `--market-hero-brightness` (the text on a kind's picture banner, and how bright the picture is drawn under it)                                                                      |
| Dashboard    | `--map-floor` (the faintest gold on a dashboard's map; a country's gold runs from it to full by its `--share`)                                                                                                                  |
| Scrims       | `--scrim` (dark in every scheme, under a picture shown over the window), `--scrim-soft` (the window thinned, under a floating request or files dragged over the chat), `--scrim-walk` (the blue-black veil under a walkthrough) |
| Bubbles      | `--bubu` / `--bubut` (the user bubble and its text; the assistant's answer has no bubble)                                                                                                                                       |
| Popups       | `--tiprgb`, `--tipa`, `--tipbg`, `--tipline`                                                                                                                                                                                    |
| Type faces   | `--font-app` (Inter Variable), `--font-mono` (JetBrains Mono), `--font-brand` (the wordmark's face; it never follows the interface font)                                                                                        |
| Chat type    | `--chat-size` (the conversation body size, set by the desktop), `--chat-lh` 1.65 (the line height it runs at)                                                                                                                   |

One helper class ships for text: `hs-link` (a link that runs a handler
instead of carrying an address).

Shell helper classes: `hs-md` (markdown prose), `hs-doc` (a documentation
article's prose), `hs-scroll` (the mark of a scroll container; every element
under `.hs-shell` wears the shell's scrollbar), `hs-tabscroll` (a tab strip's
thin scrollbar and edge fades), `hs-utilbtn`, `hs-glassbtn`, `hs-hovbox` /
`hs-hovbox-ink` / `hs-hovink` / `hs-hovmut` (hover fills), `hs-boxsel` /
`hs-boxact` (held states), `hs-inktext` / `hs-inkmut` / `hs-inkdim` (the ink an
element rests at), `hs-stitle` (the session-title fade), `hs-jump` (the
scroll-to-latest button), `hs-mask` (a drop-in icon set's mark).
`packages/ui/CLASSES.md` holds the whole list; every name there is versioned
API.

### The shape, space, depth, material, type and motion tokens

Beside the colour axis above, `.hs-shell` declares the properties that carry
the product's _form_. These are the ones a theme rewrites. The value in each
row is the built-in look's own.

**Shape — 8.** A corner is picked by what the surface **is**, never scaled to
how big it is, and the name says which role it serves.

| Token       | Value                    | The role it names                                                         |
| ----------- | ------------------------ | ------------------------------------------------------------------------- |
| `--r`       | 12px                     | the one corner the three roles below read                                 |
| `--r-ctl`   | `var(--r)`               | buttons, inputs, rows, rail plates                                        |
| `--r-card`  | `var(--r)`               | cards, menus, tips, blocks, pictures                                      |
| `--r-tile`  | `var(--r)`               | the window's panels, dialogs, sheets, the composer and its drawers        |
| `--r-sm`    | `calc(var(--r-ctl) / 2)` | a box under 26px tall: a key, inline code, a small icon button, a favicon |
| `--r-round` | 50%                      | the send button, orbs, status dots                                        |
| `--r-pill`  | 999px                    | pills: tags, badges, avatars, the scrollbar thumb, the jump and drop pill |
| `--r-icon`  | 22%                      | an app's icon or a model publisher's mark, cut to its tile               |

There is no `--corner` token. `corner-shape` is not set anywhere in the
built-in look, so a theme reaches it with an ordinary `hs-*` selector rather
than through a variable.

**Border — 1.** `--bw` `1px`, read by every hairline. A theme that wants no
hairlines sets it to `0`.

**Space — 20.** `--space` is the scale's unit. Every other inset, gap, offset,
line box and part size in the shell is a count of it, `calc(var(--space) * n)`,
the tokens below included, so a theme that sets the unit changes the density of
the whole app. An app's view writes its own lengths the same way, and a theme's
density reaches it. The tokens below are the insets, gaps and heights rows,
cards and controls are set with. A theme reshapes a whole family of surfaces by
changing one of them.

| Token            | Value       | The role it names                                      |
| ---------------- | ----------- | ------------------------------------------------------ |
| `--space`        | 4px         | the unit every length is a count of                    |
| `--pad-row-y`    | 13px        | a row's inset, top and bottom                          |
| `--pad-row-x`    | 18px        | a row's inset, left and right                          |
| `--gap-row`      | 14px        | between a row's text and its value                     |
| `--gap-label`    | 2px         | between a row's title and the line under it            |
| `--pad-card`     | `13px 15px` | a card's inset                                         |
| `--pad-ctl`      | `0 14px`    | a button's inset                                       |
| `--pad-ctl-lg`   | `0 18px`    | a large button's inset                                 |
| `--h-ctl`        | 30px        | a small button's height                                |
| `--h-ctl-md`     | 36px        | a medium button's height                               |
| `--h-ctl-lg`     | 44px        | a large button's height                                |
| `--icon-ctl-sm`  | 22px        | a small icon button's side                             |
| `--icon-ctl-md`  | 30px        | an icon button's side                                  |
| `--icon-ctl-lg`  | 38px        | a large icon button's side                             |
| `--gap-stack`    | 8px         | between stacked parts of one block                     |
| `--gap-inline`   | 6px         | between a mark and its label, and between chips        |
| `--gap-page`     | 24px        | between the blocks of a page                           |
| `--scroll-size`  | 11px        | the scrollbar's width                                  |
| `--pad-chip`     | `1px 6px`   | a chip's inset                                         |
| `--drawer-inset` | 22px        | how far the composer's drawers stand in from its sides |

A row owns its inset: `:where(.hs-setrow)` sets `--pad-row-y` and
`--pad-row-x` at zero specificity, so a role class that sets its own inset
still wins, and a row can never touch its card's edge.

**Depth — 6.**

| Token            | Value                          | Where                                                               |
| ---------------- | ------------------------------ | ------------------------------------------------------------------- |
| `--shadow-pop`   | `0 5px 16px rgba(0,0,0,.07)`   | menus, tips                                                         |
| `--shadow-float` | `0 8px 28px rgba(0,0,0,.1)`    | the composer film                                                   |
| `--shadow-modal` | `0 18px 48px rgba(0,0,0,.25)`  | confirm, sheet                                                      |
| `--shadow-drag`  | `0 8px 24px rgba(0,0,0,.3)`    | the drag ghost                                                      |
| `--ring`         | `inset 0 0 0 1px var(--cardb)` | the inset ring idiom                                                |
| `--shadow-raise` | `none`                         | on `:hover` of shell buttons and rows, beside the background change |

`--shadow-raise` is a whole `box-shadow` value, not a layer: a rule that
already casts a shadow cannot read it as one.

One part's own light and shade is a token of its own, never a literal in
its rule: a swatch's glass (`--shadow-orb`, `--shadow-orb-lift`,
`--gloss-orb`), a slider's thumb and a colour track's marker
(`--shadow-thumb`, `--ring-marker`), an app's mark on the Marketplace
(`--shadow-logo`, `--gloss-logo`, `--shadow-feature-logo`, `--scrim-feature`),
the installer's fill (`--gloss-fill`, `--gloss-fill-edge`), a walkthrough's
glass press (`--film-*`, `--shadow-press`, `--shadow-ticked`), a control's
glass over a picture (`--glass-on-light*`, `--glass-on-dark*`) and the
onboarding pictures (`--picture-*`, `--heat-*`).

**Material — 8.**

| Token            | Value                       | Where                                        |
| ---------------- | --------------------------- | -------------------------------------------- |
| `--blur-surface` | `blur(14px) saturate(1.35)` | menus, chips, the panel                      |
| `--blur-overlay` | `blur(24px) saturate(1.4)`  | confirm, sheet                               |
| `--blur-sheet`   | `blur(36px) saturate(1.45)` | the window frame                             |
| `--blur-tip`     | `blur(1px)`                 | the tooltip's veil                           |
| `--blur-glass`   | `blur(10px)`                | a control's glass over a picture             |
| `--blur-film`    | `blur(14px)`                | a walkthrough's press, a picture's tile      |
| `--blur-copy`    | `blur(8px)`                 | a code sample's copy button                  |
| `--grain-image`  | the `feTurbulence` data URL | the grain the frame lays over its background |

`--grain` (the grain's opacity) and `--fadeL` (six radial gradients) are the
rest of the texture axis and sit on the colour side. There is no separate
background-image token: `--fadeL` **is** the background image.

**Type — 22.** Seventeen sizes, three weights, two line heights. A size names
the role it serves, never the pixel it holds.

| Token             | Value  | The role it names                                        |
| ----------------- | ------ | -------------------------------------------------------- |
| `--fs-mono-xs`    | 10.5px | mono captions                                            |
| `--fs-mono`       | 11px   | mono labels                                              |
| `--fs-cap`        | 11.5px | captions                                                 |
| `--fs-sm`         | 12px   | small interface text                                     |
| `--fs-body`       | 12.5px | body                                                     |
| `--fs-row`        | 13px   | list rows                                                |
| `--fs-md`         | 13.5px | menu items, section text                                 |
| `--fs-dialog`     | 14px   | confirm and sheet titles                                 |
| `--fs-lead`       | 15.5px | leading text                                             |
| `--fs-title`      | 18px   | page titles                                              |
| `--fs-hero`       | 27px   | the empty-transcript hero                                |
| `--fs-page`       | 26px   | a page's opening heading                                 |
| `--fs-page-hero`  | 28px   | a page that opens with one question                      |
| `--fs-code`       | 22px   | the slots of a code a person types                       |
| `--fs-wordmark`   | 16.5px | the wordmark beside the mark                             |
| `--fs-walk-title` | 40px   | a walkthrough card's title                               |
| `--fs-figure`     | 30px   | a dashboard's headline numbers                           |
| `--fw-med`        | 500    | the medium weight                                        |
| `--fw-semi`       | 600    | the semibold weight                                      |
| `--fw-strong`     | 620    | the one strong weight                                    |
| `--chat-lh`       | 1.65   | the line height chat prose runs at, beside `--chat-size` |
| `--lh-body`       | 1.5    | the line height of interface sentences                   |

Chat prose is absent from the size list on purpose: it follows `--chat-size`,
which the reader sets, and `--chat-lh` beside it. The composer, the user's
prompt bubble and its edit box read `--chat-size` too, so the reader's size
control moves what they write as well as what the model replies.

The documentation and the Marketplace are shared with the site, so they keep
tokens of their own, and a theme that reshapes the shell leaves them as they
are: `--fs-docs`, `--fs-docs-aside`, `--fs-docs-note`, `--fs-docs-tab`,
`--fs-docs-code`, `--fs-docs-code-title` and `--docs-callout-info` for a
documentation page, whose corners read the shape roles above; `--fs-market-title`,
`--fs-market-lead`, `--fs-market-feature`,
`--fs-market-name`, `--fs-market-name-narrow`, `--fs-market-line`,
`--fs-market-fact` and `--fw-market-name` for the store, with the shape of a
featured cover, `--market-cover-ratio`.

A value set at run time on the element that reads it is declared on
`.hs-shell` with a default, so the stylesheet names no variable that is
declared nowhere: `--hue` (a Marketplace plate's hue), `--b1-*` to
`--b4-*` (the four blobs of an entry's banner), `--compose-height` (the
composer's height, which the transcript leaves free under its end),
`--fan-n` and `--fan-k` (a fan's count of buttons, and of one button its
distance from the fold) and `--share` (a country's share of the largest on
a dashboard's map).

**Motion — 9.**

| Token           | Value                        | The role it names                                                        |
| --------------- | ---------------------------- | ------------------------------------------------------------------------ |
| `--ease-out`    | `cubic-bezier(0, 0, 0.2, 1)` | the one curve every move runs on: it starts at once and slows to its end |
| `--dur`         | 0.15s                        | a hover's plate and ink, a fade, a field's placeholder making way, a menu coming in, a move inside a strip or the rail |
| `--dur-slow`    | 0.23s                        | a tile or a tab that opens, a fan that unfolds, a meter's fill, a work block's chevron |
| `--dur-stagger` | 30ms                         | the delay between two buttons of a fan as it unfolds                     |
| `--dur-spin`    | 0.9s                         | one turn of the working arc                                              |
| `--dur-shine`   | 2.2s                         | one pass of a live label's shine                                         |
| `--dur-flash`   | 1.2s                         | the flash of a settings row a search landed on                           |
| `--dur-copied`  | 1.5s                         | how long a copy control says it copied                                   |
| `--dur-scroll`  | 25ms                         | the time a long label takes to scroll one pixel as it shows its end      |

The grammar is: **every small change moves quickly on one decelerating
curve**. A hover's plate and ink, a tip, the tab card and a row's actions
that fade in and out, the search field's placeholder that
moves aside, a menu or popover that comes in (a short fade from just above
where it settles), a strip's tab that comes in (the same from just before
it), and the moves inside a strip or the rail take `--dur`; a
tile or a tab that opens takes `--dur-slow`. Each reads `--ease-out` and a
duration token, or a count of `--dur` for a longer one. The plate and ink of
`hs-hovbox` and `hs-hovbox-ink` (a lane's buttons, a menu's rows) come in on
`--dur` and go at once, so a fast pass down a list leaves no row lit behind
the pointer. A menu that closes,
a tile that closes, swaps, maximizes or restores, and content that appears
change in one frame. One `@media (prefers-reduced-motion: reduce)` block
sets the durations of the moves to `0s` at the root and stops the loops by
name, so under that preference every change is a cut.

**Hover and press — 3.**

| Token          | Value  | The role it names                                      |
| -------------- | ------ | ------------------------------------------------------ |
| `--press`      | `none` | a `transform` on the **mark inside** a pressed control |
| `--press-fade` | `1`    | that mark's opacity while it is held                   |
| `--hov-lift`   | `none` | a `transform` on a hovered button or row               |

A press that shrinks and fades the glyph rather than the plate is what makes a
control feel like it has a pressed core. All three are inert in the built-in
look and are real only because a theme sets them. The press rule reaches both
kinds of mark — `:is(svg, .hs-mask)` — so it still lands once a drop-in icon
set has replaced our drawings with masked spans.

**Focus — 1.** `--focus` `0 0 0 2px var(--btnhov)`, carried by one base
`:focus-visible` rule over the shell's buttons, rows and chips. **The shell
has a visible keyboard focus ring**, and a theme restyles it like any other
token. **Text inputs are excluded, everywhere and always:** a text control
matches `:focus-visible` on a click as well, so an input shows no outline, no
border change and no ring on focus; its caret is the focus. No component and
no theme adds one.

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

### Presentation belongs in class rules

Static presentation belongs in `packages/ui/src/shell.css` or `theme.css`,
under named `hs-*` classes. Interaction variants use `data-*` or ARIA states.
Inline styles carry measured positions, user-resized dimensions, content data,
and explicit component overrides. Do not put a fixed presentation value inline
where it prevents a theme from styling a component: no inline `color`,
`opacity`, `background`, `border-radius`, `border`, `box-shadow`, `padding`,
`gap`, `height` or `min-height` on an element carrying an `hs-*` class a base
rule also styles.

`--selection` and `--selection-ink` describe a selected row independently of
hover. Switch tracks and thumbs have their own radius and colour tokens
(`--switch-radius`, `--switch-thumb-radius`, `--switch-thumb`,
`--switch-thumb-on`, `--switch-gloss`). Virtual sidebar slots use
`--session-row-height`, `--subagent-row-height`, `--project-row-height` and
`--selection-bar-height`; theme authors must keep them a positive, uniform
height per role. An app's views receive the same theme sheet, colourway,
font faces, glass factor, text size and page zoom.

### The house style binds us, not a theme

The corner rule in §4 binds the built-in look. Themes may give each component
its own geometry: Cupertino uses modest rounded rectangles for text controls
and cards, circular icon buttons, and pill switches. A global pill radius is
not a substitute for styling those roles.

### Sites that keep a literal, and why

These places do not read a token, and none is an oversight. The
stylesheet lint refuses any other colour, blur or duration literal outside
a token declaration; a mask's black and its fades are coverage, not
colour.

- **The miniature window inside an Appearance preview tile.** Its corners are
  computed from its own tiny box, because the tile draws a _picture_ of a
  control and not a control.
- **The wordmark's geometry.** `Lockup` holds tuned numbers that move together
  under one scale. The lockup is one artefact, not a set of type and shape
  roles — never re-space it by eye.
- **The terminal's sixteen ANSI colours.** A program picks them by index and
  means "red", so they are fixed per scheme rather than a theme's.
- **The sign-in email.** A mail reader reads no stylesheet and no custom
  property, so `SignInEmail` sets every colour and inset inline.
- **The window's ground before its page loads.** The main process paints the
  window with `palette.ts` until the shell's tokens are there to read.

## 4. House rules the components encode

- **A model choice is the shell's picker.** An app's view draws no model
  picker of its own: it places a `model` slot, and the shell draws its
  `ModelPicker` there. A view's own list of the Server's models shows each
  publisher with `ModelAvatar`, whose picture the host serves; nothing loads
  pictures from Hugging Face.

- **The gold is reserved.** The accent (`--accent`, `--accent-grad`) is for
  the mark, the primary action of a view (`<Button variant="primary">`: Send,
  Allow once, the main button of a dialog), the update marks, links, a
  switch in its on state, and on a dashboard its bars and the countries a
  map counts, in the mark's fade (`--mark-grad`), never a flat fill.
  `--accent-grad` fills a call to action only; any other gold fill wears
  `--mark-grad`. A dashboard's numbers, its navigation and its icons keep the
  text's ink. Nothing else. Everything else is
  `variant="secondary"` or `"ghost"`; a destructive action is
  `variant="danger"` and carries a mark. The composer's Stop is `--bad`.
- **Status has its own colours.** `--ok` for done, `--bad` for failed and
  refused, `--warn` for a condition that needs attention, `--info` for
  progress and neutral information, `--dim` for interrupted and stopped. A
  focus ring is `--focus`; a selected tile or filter is `--selection`.
- **One interface face.** `--font-app` is for every label, caption, chip,
  button, menu section, status word and counter; a caption is a `<Label>`.
  A keyboard key the window names, such as Esc or Ctrl+T, is a label too, in
  a `<Kbd>` or a menu's or tip's chip. `--font-mono` is for code only: code
  blocks, commands, logs and raw data. A path, an id, a hash or a key is in
  the interface font too; inline that is `<Mono>`, which evens its digits. No `text-transform:
uppercase` and no letter-spacing on labels; headers are in sentence case.
- **Say what is wrong and offer one remedy.** Blocked states are a `<Notice>`
  holding a sentence and one `hs-link` button. No toasts, no banners, no
  modal errors. A destructive or irreversible action asks through
  `<ShellConfirm>`; a small text entry opens in `<ShellTextSheet>`; a list to
  pick from opens in `<SelectionDialog>`.
- **A dim over the window is `hs-scrim`.** The overlay names its fill in
  `--scrim-fill`, and the dim reaches the rail and the caption bar wherever
  the overlay's own box lies. Only a dim that blocks one tab stays inside
  that tab.
- **Settings are cards under muted headings.** Every group starts with a
  `<SettingsSection>` (`first` on the first one) and sits in one
  `<SettingsCard>`; rows are `<ToggleRow>`, `<InfoRow>`, `<FactRow>` (a row of
  an information table) and `<HelpTip>`, a line of words is `<SettingsNote>`
  (`tone="bad"` for a request that failed), a press on what a row names sits
  at that row's end (`<SettingControls>`, or `actions` on a `<ToggleRow>`), and
  only the presses of a form or a list sit in a `<SettingsActions>` row, at its
  right. Actions are `<Button>`, choices are `<SettingsSelect>`, search is
  `<SettingsSearch>`. The whole column is an
  `hs-settings-content` element, which shares `--content-width` (778px) with
  the composer.
- **A dashboard is glass tiles on the colour field.** A page of figures is
  a `<DashboardFrame>`: a floating glass bar with the lockup and the links
  to its pages, the page on screen on a glass plate, the plates apart. Its
  content is a `<Bento>` of `<BentoTile>`s, each a name over what it holds,
  `span` its share of twelve columns; `<Figures>` go across the grid as
  tiles of their own, `<BarSeries>`, `<DataTable>` and `<WorldMap>` go in a
  tile. On a narrow screen every tile takes the one column.
- **Menus are `MenuSurface`.** A popup is a `<MenuSurface>` anchored with
  `anchorFrom`, holding `<MItem>` rows, `<MSection>` labels, `<MDivider>`
  lines and `<MSub>` submenus. It flips and shifts to stay in the window.
- **Interface and transcript icons come from Remix Icon only**, and there are
  two vocabularies (§5). Never mix in another icon set; a missing mark is picked
  and named on remixicon.com, never drawn by hand.
- **Brand geometry is fixed.** Use `<Lockup>` for mark + wordmark on a row
  (`<Lockup markOnly>` on a collapsed rail, `<Lockup server>` for Hearthscale
  Server). Never place a bare `<Mark>` beside hand-set text. A maker's or a
  service's logo is a `<BrandMark>` at exactly the size a role mark takes.
- **One kind of tooltip.** Every hoverable control that needs a label takes
  its tip from `useFloatingTips`, which floats it beside the control and flips
  and shifts it to stay whole inside the window, or inside the view's frame in
  a view; `<HelpTip>` carries a whole sentence. Never set a `title` attribute: the browser draws that one
  itself, in no theme and on its own timing, and the two kinds side by side read
  as a bug. The system's window buttons are the one exception, and only because
  their tooltip cannot be turned off.
- **One corner, by role.** Every rounded box takes `--r` (12px) through the
  role that names it; a box under 26px tall takes the small corner; tags,
  badges and avatars are pills, dots and round buttons are circles. Never a
  radius scaled to the element, except `--r-icon`, which cuts an app's icon
  and a model publisher's mark. Reach them by role name — `--r-ctl`,
  `--r-card`, `--r-tile`, `--r-sm`, `--r-pill`, `--r-round`, `--r-icon` —
  never as a number. This binds us and every new surface; it does not bind a theme (§3).
- **Scrollbars are furniture.** Every scroller in a document whose root
  carries `.hs-shell` wears one look: a neutral thumb on `--scroll`,
  brightening to `--scrollhov`, inset from its track, `--scroll-size` wide,
  with `--r-pill` corners and no stepper arrows. Setting the standard
  `scrollbar-width` or `scrollbar-color` anywhere makes Chromium drop every
  `::-webkit-scrollbar` rule, so the shell styles the pseudo-elements only,
  and stylelint refuses the two standard properties. The rows of a sidebar
  scroll in `OverlayScroll`, whose thumb wears the same look over the right
  end of the rows, so a list that overflows keeps its width.
- **Every document knows its scheme.** The shell, a view document and the
  sandbox proxy each carry `.hs-shell` and
  `color-scheme` on their root element, so native controls and scrollbars
  paint in the scheme the window shows. The renderer resolves the scheme in
  one place, `<ThemeRoot>`, and reads it with `useScheme()`.
- **The frame has one row.** `.hs-shell-frame` has exactly one in-flow
  child, the frame body: the rail and the tiles, whose top lanes are the
  window's title row. Every other layer is absolute or fixed, or lives inside
  the inner window, so nothing can push the layout down. A stopped platform is told by a `<Card variant="gate">` over the
  inner window, never by a bar across the frame.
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

**The interface vocabulary** — `packages/ui/src/shell-icons.tsx`, one
`<Name>Glyph` component per role, taking `size`, `style` and `className` and
drawing in `currentColor`. Fill variants by default, line variants where a
lighter mark reads better. 104 roles:

`help`, `person`, `gear`, `dots`, `plus`, `pencil`, `trash`,
`chevron-right`, `chevron-down`, `laptop`, `network`, `cloud`, `check`,
`market`, `apps`, `folder`, `graphics`, `memory`, `checked`, `unchecked`,
`doc`, `expand`, `modal`, `search`, `go`, `verified`, `scan`, `send`,
`edit`, `attach-plus`, `lock-closed`, `shield`, `palette`, `keyboard`,
`package`, `plug`, `clock`, `eye`, `terminal`, `brain`, `sun`, `moon`,
`chat`, `hammer`, `code`, `image`, `table`, `diagram`, `chart`, `fork`,
`tune`, `copy`, `done`, `chevron-left`, `external`, `play`, `pause`, `run`,
`level-manual`, `level-auto`, `level-skip`, `level-bypass`, `skills`,
`download`, `heart`, `microphone`, `music`, `video`, `robot`, `cube`,
`translate`, `link`, `mail`, `restart`, `progress-1` … `progress-8`,
`server`, `power`, `close`, `menu`, `globe`, `offline`, `split`, `swap`,
`maximize`,
`restore`, `unfold-left`, `unfold-up`, `stop`, `ask`, `attach`, `skill`,
`terminal-lines`, `command`, `file-add`, `folder-add`, `side-wide`,
`side-narrow`.

The last two are the shell's own rectangles rather than Remix marks. The
window's caption glyphs, the session status mark and the brand are not icons
and carry no role. `UiIcon` sits over this table and names the topics the
interface talks about — `general`, `appearance`, `keybindings`, `providers`,
`connectors`, `skills`, `memory`, `permissions`, `app`, `headless` — so a topic
wears one mark everywhere.

**The transcript vocabulary** — `packages/ui/src/chat-icons.tsx`, drawn through
`<ChatIcon name>`. Remix line variants, `hammer` the one fill, so a running
turn's marks read lighter than the interface around them. It is replaced on
its own, by a drop-in set's `chat/` folder, and an app names a mark from this
list for its own tools. 28 roles:

`back`, `brain`, `camera`, `check`, `chevron-down`, `alert`, `clock`,
`code`, `eye`, `globe`, `hammer`, `image`, `keyboard`, `click`, `scroll`,
`search`, `pen`, `terminal`, `x`, `compact`, `agent`, `lightbulb`, `music`,
`speech`, `transcript`, `connector`, `question`, `view`.

**The documentation vocabulary** — `packages/ui/src/docs/icons.tsx`, drawn
through `<DocsIcon name>`. A documentation page, a `meta.json` and a card
directive name a Remix icon by its remixicon.com name; the table in that file
holds every name the documentation uses, and a name outside it fails the
build. `hearthscale` and `hearthscale-mono` are the mark, in gold and in the
text colour.

**The Marketplace** — `packages/ui/src/market/`, one surface both hosts draw:
`<MarketBrowse>` is the filter row, the featured cards and the grid, and
`<MarketDetail>` is one entry's page with the install control the host fills.
`<MarketMark entry size>` draws an entry's own picture in full colour as an
image, the service mark for a connector, and the kind's role mark where an
entry names none. Every filter is the host's state.

**A mark's size is layout, and layout is the product's.** A theme changes what
a mark _is_, never how big it is: there is no icon-size token, and every size
comes from the call site. Where a surface draws an application's own picture in
place of a role mark, it draws it at exactly the size that role mark takes, in
a square box, so no layout moves when an app brings an icon of its own.

**Vendor brand marks.** Model makers, runtimes, providers and connector
services are identified by `<BrandMark brand>`, generated from LobeHub
(`@lobehub/icons-static-svg`, MIT) and Simple Icons (CC0); `brandOfModel`,
`brandOfPublisher`, `brandOfService` and `brandOfHost` pick the brand from a
name. This exception is limited to identification; action glyphs stay Remix.

## 6. A representative screen

A settings page, as the desktop and the Server dashboard both draw it:

```jsx
<ThemeRoot theme="system" style={{ minHeight: '100dvh' }}>
  <div className="hs-settings-content" style={{ padding: '18px 29px' }}>
    <SettingsSection
      first
      action={
        <Button icon={<PlusGlyph size={13} />} onClick={add}>
          Add a folder
        </Button>
      }
    >
      Permissions
    </SettingsSection>
    <SettingsCard>
      <InfoRow title="Permission level" value="Supervised" />
      <ToggleRow
        title="Keep this machine available"
        sub="Stay online and answer chats after sign-out."
        on
        onFlip={flip}
      />
      <div className="hs-settings-actions">
        <Button onClick={manage}>Manage permissions</Button>
      </div>
    </SettingsCard>
    <SettingsSection>Archive</SettingsSection>
    <SettingsCard>
      <span className="hs-settings-note">Nothing archived.</span>
    </SettingsCard>
  </div>
</ThemeRoot>
```

Read `styles.css` and its imports before styling anything unusual — the
compiled theme is the authority, and each component's `.prompt.md` carries its
real props.

Chat message rows use a 4px horizontal inset, matching the timing summary's
text edge. Sent prompts, streamed replies and settled replies share that inset;
the composer and settings column keep their own width. All shell search fields
are `SettingsSearch`: an empty, unfocused hint is centred and slides left on
focus; use short hints that fit clear of the search icon, and clicking any part
of the field focuses its input.
