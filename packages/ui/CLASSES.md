# The `hs-*` class names — versioned API

Every class below is public API from the moment the first app renders
against it: themes select on these names, and the top maintenance cost in
comparable ecosystems is undocumented class names that move. Renaming or
removing one is a break under the policy of `docs/archive/PLATFORM.md` §7.5 — one
major per release train, named in the release notes. Adding a name is free.

Scopes:

- **`.hs-app`** is the product theme root (`<ThemeRoot>`); `data-theme`
  selects the palette. Nothing leaks into a page that does not opt in.
- **`.hs-shell`** is the desktop client's glass frame; its palette is the
  token set on `.hs-shell` / `.hs-shell[data-theme='light']`.

## Shell frame

| Class                                              | Marks                                                             |
| -------------------------------------------------- | ----------------------------------------------------------------- |
| `hs-shell`                                         | the frame root carrying the shell token set                       |
| `hs-side`                                          | the sidebar column                                                |
| `hs-plugrow`                                       | one app row in the sidebar                                        |
| `hs-projrow`                                       | a project row in the sidebar                                      |
| `hs-sess`, `hs-sessrow`, `hs-stitle`               | a session list, one session row, its title                        |
| `hs-rowact`                                        | the actions that appear on a hovered row                          |
| `hs-pinned`                                        | the pin mark on a pinned session row                              |
| `hs-spin`                                          | the turning arc of a session status mark                          |
| `hs-utilbtn`                                       | a title-bar utility button (help, profile, settings)              |
| `hs-rpanel`, `hs-rview`, `hs-ptab`, `hs-tabscroll` | the right panel, a panel view, a panel tab, the tab strip         |
| `hs-crow`                                          | the content row: the inner window beside the right panel          |
| `hs-url`, `hs-urlin`, `hs-urlgo`, `hs-urlph`       | the panel browser's address field and its parts                   |
| `hs-scroll`                                        | a scroll container with the shell's scrollbar                     |
| `hs-menu`, `hs-mitem`                              | a floating menu surface and one item                              |
| `hs-filechip`                                      | an attached file's chip, in the composer and the transcript       |
| `hs-waytile`, `hs-orb`                             | a colourway tile and one of its orbs; `data-sel` marks the pick   |
| `hs-confirm`                                       | the backdrop of a confirmation dialog over the shell              |
| `hs-confirm-box`                                   | that dialog; `hs-confirm-title`, `hs-confirm-body` its two lines  |
| `hs-confirm-cancel`, `hs-confirm-action`           | its two buttons: the way out, and the action it asks for          |
| `hs-sheet-shell`                                   | a small text sheet over the shell                                 |
| `hs-walk`                                          | the backdrop of a walkthrough over the shell                      |
| `hs-walk-card`, `hs-walk-close`                    | its card; the close mark at the card's top right                  |
| `hs-walk-image`                                    | the picture band across the top of a card                         |
| `hs-walk-title`, `hs-walk-sub`                     | a card's title and the line under it                              |
| `hs-walk-rows`, `hs-walk-row`                      | a card's hairline-separated list, and one row of it               |
| `hs-walk-body`                                     | the bordered plate a card's live content sits in                  |
| `hs-walk-foot`, `hs-walk-dots`, `hs-walk-dot`      | the foot, the page dots, one dot; `data-sel` marks the card shown |
| `hs-tip`, `hs-tipwrap`                             | a tooltip and the element that anchors one                        |
| `hs-tog`                                           | a toggle switch                                                   |
| `hs-in`, `hs-ta`, `hs-ph-icon`                     | a text input, a textarea, a placeholder with a leading icon       |
| `hs-navhead`, `hs-setrow`, `hs-chip`               | a settings nav section label, a settings row, a choice chip       |
| `hs-sethead`                                       | a settings detail page's header: its mark, its name and its sub   |
| `hs-grantrow`                                      | one grant in the permissions lists; its actions show on hover     |
| `hs-range`, `hs-tile`                              | a settings slider; a scheme or colourway tile                     |
| `hs-flash`                                         | the row a settings search hit landed on                           |
| `hs-mask`                                          | a drop-in icon set's mark, drawn as a mask in the text colour     |

## Shell interaction states

| Class                                               | Marks                                                                  |
| --------------------------------------------------- | ---------------------------------------------------------------------- |
| `hs-hovbox`, `hs-hovbox-ink`                        | hover plate; hover plate that also brightens the ink                   |
| `hs-hovink`, `hs-hovmut`                            | hover that brightens ink only / mutes                                  |
| `hs-boxact`, `hs-boxsel`                            | the active plate, the selected plate                                   |
| `hs-glassbtn`                                       | a glass button                                                         |
| `hs-inktext`, `hs-inkmut`, `hs-inkdim`, `hs-inkbad` | the ink an element rests at, so a hover or selection rule can reach it |

## Transcript

| Class                                    | Marks                                                    |
| ---------------------------------------- | -------------------------------------------------------- |
| `hs-turn`                                | one assistant turn                                       |
| `hs-md`                                  | rendered markdown body text                              |
| `hs-work`                                | a tool disclosure line ("Worked · n steps")              |
| `hs-abar`                                | the per-turn action bar (copy, retry)                    |
| `hs-jump`                                | scroll-to-latest                                         |
| `hs-chat-bubble`                         | a user bubble                                            |
| `hs-unknown-part`                        | a transcript part no registered view claims              |
| `hs-described-image`                     | an attached picture and the description a model read     |
| `hs-artifact-card`                       | a file the agent wrote, as a card that opens it          |
| `hs-live`, `hs-shimmer`, `hs-shimmer-hi` | the live status line, its swept phrase, the bright layer |

## Documentation

| Class    | Marks                               |
| -------- | ----------------------------------- |
| `hs-doc` | a documentation page's article body |

## Diff

| Class                                        | Marks                                                                                   |
| -------------------------------------------- | --------------------------------------------------------------------------------------- |
| `hs-diff`                                    | the diff view, carrying the mono face its rows are set in                               |
| `hs-diff-bar`                                | its bar: the counts, collapse-all, and a raw patch's reason                             |
| `hs-diff-act`                                | a control on that bar                                                                   |
| `hs-diff-file`, `hs-diff-path`               | one file's header, sticky over that file's rows; the path on it                         |
| `hs-diff-row`                                | one unified row; `data-kind` is `add`, `del` or `ctx`, and `data-sel` marks it selected |
| `hs-diff-no`, `hs-diff-sign`, `hs-diff-text` | a row's two line-number gutters, its marker column, its text                            |
| `hs-diff-gap`, `hs-diff-hunk`                | an unmodified run that expands in place; the hunk header beside it                      |
| `hs-diff-raw`                                | a patch the parser did not read, shown as text                                          |

## Product components (`packages/ui/src`)

One class per component, named after it: `hs-button`, `hs-card`, `hs-chart`,
`hs-code-block`, `hs-composer`, `hs-conversation-row`, `hs-decisions-card`,
`hs-diagram`, `hs-download-button`, `hs-agent-error-card`, `hs-hearth-avatar`,
`hs-hearth-pulse`, `hs-icon-button`, `hs-list-row`, `hs-lockup`,
`hs-stacked-lockup`, `hs-mark`, `hs-menu-item`, `hs-menu-separator`,
`hs-modal`, `hs-modal-backdrop`, `hs-mono-label`, `hs-notice`,
`hs-option-number`, `hs-page-header`, `hs-page-title`, `hs-permission-card`,
`hs-plan-row`, `hs-pulse`, `hs-question-card`, `hs-section-label`,
`hs-segmented-control`, `hs-setting-row`, `hs-sheet`, `hs-sheet-backdrop`,
`hs-sidebar-item`, `hs-terminal`, `hs-text-field`,
`hs-timeline-entry`, `hs-timeline-stub`, `hs-timeline-collapse`,
`hs-timeline-collapse-strip`, `hs-tool-chip`,
`hs-web-search-card`, `hs-working-status`, `hs-gold-text`, `hs-gold-link`,
`hs-gold-action-button`, `hs-relay-indicator`, `hs-avatar`, `hs-eye`,
`hs-blink`.

## Rules

- A theme overrides token values and selects on these names; it never
  depends on DOM structure between them.
- `hs-confirm*`, `hs-grantrow` and `hs-tog` are the approval surfaces: their
  presence and operability (`display`, `visibility`, `opacity`,
  `pointer-events`, `position`) are pinned in `theme.css`'s `hs.guard` layer,
  which no theme can reach past; their colour, type and shape are themeable.
- New UI lands with an `hs-*` name when a theme could reasonably want it.
- Removing a class, or moving what it marks, is recorded as a break.

## Component presentation hooks

The selectors in [`src/shell.css`](src/shell.css) are the full inventory of
named shell presentation hooks. They follow these component families:

| Surface             | Class families                                                                          |
| ------------------- | --------------------------------------------------------------------------------------- |
| Frame and title bar | `hs-frame-*`, `hs-window*`, `hs-titlebar*`, `hs-toolbar*`                               |
| Sidebar             | `hs-sidebar-*`, `hs-session-*`, `hs-project-*`, `hs-app-*`                              |
| Chat and composer   | `hs-chat*`, `hs-composer-*`, `hs-user-*`, `hs-assistant-*`                              |
| Panels              | `hs-panel-*`, `hs-browser-*`, `hs-file-*`, `hs-document-*`, `hs-terminal-*`             |
| Settings            | `hs-settings-*`, `hs-setting-*`, `hs-appearance-*`, `hs-provider-*`, `hs-marketplace-*` |
| Overlays            | `hs-menu-*`, `hs-confirm-*`, `hs-sheet-*`, `hs-tooltip-*`                               |

Selection uses `data-sel="true"`; settings buttons expose `data-strong` and
`data-danger`, menu items expose `data-disabled`, and selects expose `data-open`.
Prefer these hooks to selectors coupled to child order or inline styles.

Virtual slot classes (`hs-session-slot`, `hs-subagent-slot`, `hs-project-slot`) are measured by `SidebarRowMetrics`. Give each role a
positive uniform height; put visual padding inside its slot, without external
margins. Theme row-height tokens provide the defaults.

Approval classes can be selected directly for cosmetic changes. The final
layer reserves presence and interaction; it does not pin typography or shape.

The file tree measures `hs-file-row` too, including live density edits. Glyphs
accept `className` for role-specific styling in both the SVG and masked-icon
paths; `hs-glyph` and `hs-mask` identify those two renderers.

Model browsing uses `hs-model-browser*`, `hs-model-header*`, `hs-model-tile`,
`hs-model-stat`, `hs-model-stats`, `hs-model-capabilities`, `hs-model-capability`
and `hs-model-card`. Selected rows use `aria-pressed="true"`.

Settings grouping: `hs-settings-card` (`SettingsCard`) owns the outer border;
`hs-settings-group` / `hs-settings-group-title` divide its content.
`hs-settings-note` and `hs-settings-actions` inset descriptions and buttons;
`hs-settings-card-header` aligns collapsible group labels with row content.
`--content-width` sets the shared composer/settings column width.
`hs-settings-management` is the separate, right-aligned management footer.
`hs-menu-position` owns popup placement and its pointer grace area.

`hs-selection-dialog`, `hs-selection-dialog-body`, `hs-selection-list`,
`hs-selection-option`, `hs-selection-icon`, `hs-selection-name`,
`hs-selection-description`, `hs-selection-error` and `hs-selection-controls`
style `SelectionDialog` and its optional controls.
