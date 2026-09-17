# @hearthscale/ui

The design system every Hearthscale surface is built from — and nothing
else: apps compose these components and add no visual elements of their own
(`docs/archive/PLATFORM.md` §2, rule 13). The vocabulary it implements is defined in
`.design-sync/`.

Everything renders inside a single `<ThemeRoot>`, which provides the
`.hs-app` scope that all tokens live on:

```tsx
import { ThemeRoot } from '@hearthscale/ui';
import '@hearthscale/ui/ui.css';

<ThemeRoot theme="system" style={{ minHeight: '100dvh' }}>
  <App />
</ThemeRoot>;
```

## Paper Shaders

Import any Paper shader, preset, or its types from `@hearthscale/ui/shaders`.
This separate entry works in the Electron renderer and the React website;
consumers bundle only the shaders they import. It pins `@paper-design/shaders-react`
and its shader engine to 0.0.80. React 18/19 and WebGL2 are required; no service,
native runtime, or model is involved. Mount shaders on the client and give them
an explicit size or a sized container.

`HeatmapPicture` supplies the gold onboarding preset and the bundled Hearthscale
mark, fills its container, and respects live reduced-motion changes. The UI build
generates its image from `web/brand/mark.svg`, matching the website's public mark.
It accepts
Paper's `HeatmapProps`, including another `image`, palette, and dimensions. Other
Paper components retain their upstream props and motion behavior; callers must
handle reduced motion for animated uses. Paper pauses animation when the document
is hidden or the element is outside the viewport. Keep image inputs local for
offline use. Preserve the Paper attribution and license in third-party notices.

```tsx
import { HeatmapPicture, MeshGradient, LiquidMetal } from '@hearthscale/ui/shaders';
```

## Tokens

Defined on `.hs-app` in `src/theme.css`:

| Group           | Variables                                                                    |
| --------------- | ---------------------------------------------------------------------------- |
| Surfaces        | `--bg` `--side` `--panel` `--panel2` `--line` `--line2` `--hover` `--bubble` |
| Text            | `--fg` `--fg2` `--fg3`                                                       |
| Accent          | `--gold` `--gold2` `--goldink` `--grad` `--danger` `--danger-soft`           |
| Depth and shape | `--shadow` `--r` `--r-lg` `--r-sm`                                           |
| Chat and glass  | `--chat-size` `--gs` (set inline by the desktop)                             |
| Fonts           | `--font-app` `--font-mono`                                                   |

The set grows as components move hard-coded values onto variables.

## Stable class names

Every exported component carries its class on the root element. Components
whose styling branches on an enum prop mirror it as a `data-*` attribute.

| Component                                               | Class                                                                      | Variant hooks                  |
| ------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------ |
| ThemeRoot                                               | `hs-app`                                                                   | `data-theme="light" \| "dark"` |
| Mark / Lockup / StackedLockup                           | `hs-mark` / `hs-lockup` / `hs-stacked-lockup`                              |                                |
| Button                                                  | `hs-button`                                                                | `data-variant`, `data-size`    |
| IconButton                                              | `hs-icon-button`                                                           | `data-variant`, `data-size`    |
| DownloadButton                                          | `hs-download-button`                                                       |                                |
| Notice / GoldLink / GoldActionButton                    | `hs-notice` / `hs-gold-link` / `hs-gold-action-button`                     |                                |
| Card                                                    | `hs-card`                                                                  | `data-tone`                    |
| ListRow                                                 | `hs-list-row`                                                              |                                |
| MonoLabel / SectionLabel / PageTitle / Avatar           | `hs-mono-label` / `hs-section-label` / `hs-page-title` / `hs-avatar`       |                                |
| TextField                                               | `hs-text-field`                                                            | `data-variant`                 |
| SegmentedControl                                        | `hs-segmented-control`                                                     |                                |
| Toggle                                                  | `hs-tog`                                                                   |                                |
| SettingRow                                              | `hs-setting-row`                                                           |                                |
| Modal                                                   | `hs-modal`, backdrop `hs-modal-backdrop`                                   |                                |
| Sheet                                                   | `hs-sheet`, backdrop `hs-sheet-backdrop`                                   |                                |
| Menu / MenuItem / MenuSeparator                         | `hs-menu` / `hs-menu-item` / `hs-menu-separator`                           |                                |
| PageHeader                                              | `hs-page-header`                                                           |                                |
| RelayIndicator                                          | `hs-relay-indicator`                                                       | `data-state`                   |
| SidebarItem                                             | `hs-sidebar-item`                                                          |                                |
| ConversationRow                                         | `hs-conversation-row`                                                      |                                |
| Composer                                                | `hs-composer`                                                              |                                |
| TimelineEntry                                           | `hs-timeline-entry`                                                        | `data-tone`                    |
| TimelineStub / TimelineCollapse / TimelineCollapseStrip | `hs-timeline-stub` / `hs-timeline-collapse` / `hs-timeline-collapse-strip` |                                |
| ToolChip                                                | `hs-tool-chip`                                                             |                                |
| PermissionCard                                          | `hs-permission-card`                                                       |                                |
| DecisionsCard                                           | `hs-decisions-card`                                                        |                                |
| AgentErrorCard                                          | `hs-agent-error-card`                                                      |                                |
| QuestionCard / OptionNumber                             | `hs-question-card` / `hs-option-number`                                    |                                |
| PlanRow                                                 | `hs-plan-row`                                                              | `data-state`                   |
| WorkingStatus                                           | `hs-working-status`                                                        |                                |
| WebSearchCard                                           | `hs-web-search-card`                                                       |                                |
| CodeBlock                                               | `hs-code-block`                                                            |                                |
| Diagram                                                 | `hs-diagram`                                                               |                                |
| Chart                                                   | `hs-chart`                                                                 |                                |
| ChatBubble                                              | `hs-chat-bubble`                                                           |                                |
| HearthPulse                                             | `hs-hearth-pulse`                                                          | `data-variant`, `data-state`   |
| HearthAvatar                                            | `hs-hearth-avatar`                                                         | `data-state`                   |

Boolean styling flags are deliberately not mirrored; where they matter to a
theme, ARIA states (`aria-checked`, `aria-disabled`, `disabled`) already
carry them.

## The theme API

A theme is a folder. Dropped into `<shared>/themes`, it is worn from the
desktop client's Appearance page:

```text
<shared>/themes/<folder>/
  manifest.json     { "name": "Cupertino", "author": "Alexis C" }   required
  theme.css         the shape sheet                optional
  light.css         the light colours              optional
  dark.css          the dark colours               optional
  icons/            manifest.json + <role>.svg     optional
  fonts/            manifest.json + face files     optional
```

The files present decide what the folder is offered as — `theme.css` makes
it a theme, `light.css` with `dark.css` a colourway, `icons/` an icon set,
`fonts/` a font — and one folder may be all four. The four are independent
preferences, so any theme's shape composes with any colourway's colours.

**Write tokens first.** Every token in the table above is settable from a
theme, and a colourway sets nothing else: a token is inherited, so a rule
that resolves through one follows whatever the wearer picked. The class
names in [`CLASSES.md`](CLASSES.md) are the second surface — versioned API,
selectable from `theme.css` for shape, density and motion.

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

## The avatar rig

`src/hearth-face.js` is vendored byte-for-byte from the design tool and is
never hand-edited; updates arrive as a fresh copy through
`scripts/vendor-rig.mjs`. Themes and apps reach the avatar only through
`HearthAvatar` props (`spec`, `preset`, `colorway`, `--hs-eye`) — never by
patching the rig.

## Build notes

`ui.css` is compiled from `src/theme.css`, whose `@source './**/*.tsx'`
scan is what puts this library's Tailwind utilities into a consumer's
build — see the comment in that file and `.design-sync/conventions.md` before
touching it.

## Shell styling

`src/shell.css` holds the shell component presentation in the base layer.
Use named classes and `data-*` state hooks instead of static inline styles.
`--selection` / `--selection-ink` separate selection from hover; switches use
`--switch-radius`, `--switch-thumb-radius`, `--switch-thumb`, and
`--switch-thumb-on`. Product tokens map to the shell palette inside `.hs-shell`,
including embedded app realms.

`SidebarRowMetrics` measures the themed virtual slots. Set positive heights
through `--session-row-height`, `--subagent-row-height`, and `--project-row-height`;
avoid margins on virtual slots. The selection toolbar uses `--selection-bar-height`. ResizeObserver
updates the sidebar's prefix sums when a theme changes density.

[Cupertino](https://github.com/T-R3x3r/hearthscale-cupertino) is the installable
example. Its source and release tooling live in that repository.

`ModelBrowser`, `ModelBrowserRow`, `ModelHeader`, `ModelTile` and `ModelStat`
provide the shared model browsing layout. The rows are keyboard-operable buttons;
static presentation lives in `shell.css`. `BrandMark` uses generated vendor logos
from LobeHub and Simple Icons; action glyphs remain Remix Icon.

Settings groups use `SettingsCard` when headings, lists and actions need one
outer border. Its nested `hs-setrow` elements only draw internal dividers.
Use `hs-settings-note` for empty states and descriptions, and
`hs-settings-actions` for inset action rows. Desktop and Server share
`hs-settings-content` and the composer’s `--content-width`.

`hs-settings-management` places app and connector management below cards,
aligned to their right edge. `MenuSurface` anchors to the triggering element
through Floating UI, flips and shifts within the window, and scrolls long
lists. Settings pickers portal into the shell so control colours and scroll
containers cannot obscure the popup or its selected and hovered rows.


Every settings group starts with `SettingsSection`. Its minimum 30px height
keeps headings aligned with and without actions. `hs-settings-scroll` reserves
symmetric scrollbar gutters so long pages align with short pages.
`SelectionDialog` is the shared modal selection list: icon and name at the left,
existing Toggle at the right, explicit submit, pending and error states.
`SettingsSelect.placeholder` labels an empty trigger without adding a menu item.

Selection dialogs focus their heading on open, leaving switches unoutlined
until keyboard navigation reaches them.

Selection-dialog footer actions use `hs-settings-button` sizing. The body is
constrained to the viewport; its list can shrink and scroll while the footer
stays visible. Description and error text have bounded overflow.

`SettingsSearch` is the shell search field, also used in the file panel. Its
label makes the entire field focus the input; use short hints that fit clear
of the icon and move left on focus. `.hs-turn` aligns sent and assistant
messages with the timing summary's 4px inset, including during streaming.
