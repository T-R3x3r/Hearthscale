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

## The theme API

Community themes restyle every surface through two frozen contracts: the
token variables and the stable class names below. Both are public API the
moment a theme exists — renames and removals are breaking changes and need a
deliberate, dated decision (the theme workstream in `docs/SOMEDAY.md`).

### A theme is a folder

```text
<shared>/themes/<name>/
  manifest.json   { "name", "version", "author", "base": "light" | "dark" }
  theme.css
```

`base` names the built-in palette the stylesheet extends; it pins
`data-theme` on `.hs-app` while the theme is active. The host injects
`theme.css` after this package's own stylesheet, inside the `<ThemeRoot>`.
The reference theme lives at `examples/theme-example/`.

**Selector rule:** token overrides go on `.hs-app[data-theme]`, not bare
`.hs-app`. The built-in palettes define their values on
`.hs-app[data-theme='dark']` at that same specificity, and the theme's
stylesheet loads later, so the tie breaks toward the theme; a bare `.hs-app`
block loses. Component restyles combine that scope with a stable class:
`.hs-app[data-theme] .hs-button[data-variant='gold'] { … }`.

### Tokens

Defined on `.hs-app` in `src/theme.css`:

| Group           | Variables                                                                    |
| --------------- | ---------------------------------------------------------------------------- |
| Surfaces        | `--bg` `--side` `--panel` `--panel2` `--line` `--line2` `--hover` `--bubble` |
| Text            | `--fg` `--fg2` `--fg3`                                                       |
| Accent          | `--gold` `--gold2` `--goldink` `--grad` `--danger` `--danger-soft`           |
| Depth and shape | `--shadow` `--r` `--r-lg` `--r-sm`                                           |
| Chat typography | `--fs-chat` `--lh-chat`                                                      |
| Fonts           | `--font-app` `--font-mono`                                                   |

The set grows as components move hard-coded values onto variables; it never
shrinks.

### Stable class names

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
| Toggle                                                  | `hs-toggle`                                                                |                                |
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
| ChatBubble / SystemMessage                              | `hs-chat-bubble` / `hs-system-message`                                     |                                |
| TypingDots / StreamingIndicator                         | `hs-typing-dots` / `hs-streaming-indicator`                                |                                |
| HearthPulse                                             | `hs-hearth-pulse`                                                          | `data-variant`, `data-state`   |
| HearthAvatar                                            | `hs-hearth-avatar`                                                         | `data-state`                   |

Boolean styling flags are deliberately not mirrored; where they matter to a
theme, ARIA states (`aria-checked`, `aria-disabled`, `disabled`) already
carry them.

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
