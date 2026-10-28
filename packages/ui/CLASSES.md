# The `hs-*` class names — versioned API

Every class below is public API from the moment the first app renders
against it: themes select on these names, and the top maintenance cost in
comparable ecosystems is undocumented class names that move. Renaming or
removing one is a break — one major per release train, named in the release
notes. Adding a name is free.

Scope:

- **`.hs-shell`** is the theme root (`<ThemeRoot>`), the glass frame every
  surface renders in; its palette is the token set on `.hs-shell` /
  `.hs-shell[data-theme='light']`. Nothing leaks into a page that does not
  opt in.

## Shell frame

Model presentation uses `.hs-model-avatar` for publisher artwork,
`.hs-model-details` / `.hs-model-details-row` for the fact rows,
`.hs-model-detail-fact` / `.hs-model-detail-chip` for labeled metadata, and
`.hs-model-capabilities-labeled` for icon-and-label capability chips. The compact
capability variant retains `.hs-model-capabilities` / `.hs-model-capability`.

| Class                                                                                                                 | Marks                                                                                                                                                                                                                                                                            |
| --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hs-shell`                                                                                                            | the theme root carrying the token set                                                                                                                                                                                                                                            |
| `hs-shell-frame`                                                                                                      | a window's frame; its `data-*` carry the desktop frame's states                                                                                                                                                                                                                  |
| `hs-side`                                                                                                             | the side column: the rail                                                                                                                                                                                                                                                        |
| `hs-plugrow`                                                                                                          | one app row in the sidebar                                                                                                                                                                                                                                                       |
| `hs-projrow`                                                                                                          | a project row in the sidebar                                                                                                                                                                                                                                                     |
| `hs-sess`, `hs-sessrow`, `hs-stitle`                                                                                  | a session list, one session row, its title                                                                                                                                                                                                                                       |
| `hs-session-row`                                                                                                      | a session or helper row; `data-filed` in a project, `data-child` for a helper, `data-dragged` while carried                                                                                                                                                                      |
| `hs-helper-mark`                                                                                                      | the helper mark at the end of a helper row                                                                                                                                                                                                                                       |
| `hs-project-row`, `hs-app-row`                                                                                        | a project row, an app row; `data-over` while a drag hovers it                                                                                                                                                                                                                    |
| `hs-sidebar-plus`, `hs-sidebar-spacer`                                                                                | a row's new-session mark; the room the windowed list keeps for rows it does not draw                                                                                                                                                                                             |
| `hs-sidebar-rail-mark`                                                                                                | an app's mark on its rail plate                                                                                                                                                                                                                                                  |
| `hs-rail-plate-bypass`                                                                                                | the warning mark on the rail plate of an app at Bypass all permissions                                                                                                                                                                                                           |
| `hs-rowact`                                                                                                           | the actions that appear on a hovered row                                                                                                                                                                                                                                         |
| `hs-pinned`                                                                                                           | the pin mark on a pinned session row                                                                                                                                                                                                                                             |
| `hs-spin`                                                                                                             | a mark that turns while work runs, on an HTML box                                                                                                                                                                                                                                |
| `hs-profile-glyph`                                                                                                    | the account mark on the ladder                                                                                                                                                                                                                                                   |
| `hs-model-picker`, `hs-model-trigger`, `hs-model-trigger-name`, `hs-model-trigger-chevron`                            | the composer's models, one trigger per kind, its name and chevron                                                                                                                                                                                                                |
| `hs-picker`, `hs-picker-search`                                                                                       | the model picker, its search                                                                                                                                                                                                                                                     |
| `hs-picker-list`, `hs-picker-empty`                                                                                   | the models, "No model matches." or why none can run                                                                                                                                                                                                                              |
| `hs-picker-row`, `hs-picker-row-text`, `hs-picker-row-name`, `hs-picker-row-sub`                                      | one model (`data-state` is `ready`, `absent`, `downloading` or `unavailable`; `data-download` where a press downloads it or asks a paired Server for it), its name and where it runs                                                                                             |
| `hs-picker-row-action`                                                                                                | the Download on the row of a model this computer's Server has not downloaded, or the Ask on the row of one a paired Server has not                                                                                                                                               |
| `hs-picker-row-check`                                                                                                 | the place of the mark of the model in use, which every row keeps                                                                                                                                                                                                                 |
| `hs-provider-mark`                                                                                                    | a provider's place or cloud mark                                                                                                                                                                                                                                                 |
| `hs-rview`, `hs-ptab`, `hs-tabscroll`                                                                                 | a tab's own box, a tab of a strip, the tab strip                                                                                                                                                                                                                                 |
| `hs-app-surface`                                                                                                      | an app's own tab in a row: the shell's chat of a conversation or the enable card; an app's view lays its `hs-sidebar-column` beside its chat in it                                                                                                                               |
| `hs-page`                                                                                                             | a page of the shell's own in a tab: its navigation, a hairline, and `hs-page-main`                                                                                                                                                                                               |
| `hs-page-main`                                                                                                        | a page's own column: Settings', the documentation's, the Marketplace's or the account's; `data-crowded` while the documentation's column reaches under its Ask press                                                                                                             |
| `hs-window-notice`, `hs-window-notice-text`                                                                           | a stopped platform's card over the inner window, and its sentence                                                                                                                                                                                                                |
| `hs-window-wrap`                                                                                                      | the inner window's box beside the rail                                                                                                                                                                                                                                           |
| `hs-window-tiles`                                                                                                     | the workspace's box, which the requests and notices of the window lie over                                                                                                                                                                                                       |
| `hs-level`, `hs-level-control`, `hs-level-name`, `hs-level-chevron`                                                   | the permission level control and its name, which a narrow composer hides; `data-level` names the level in force, `data-open` marks its open menu                                                                                                                                 |
| `hs-chat-body`                                                                                                        | the transcript's box under whatever sits above it                                                                                                                                                                                                                                |
| `hs-view-frame`, `hs-view-iframe`, `hs-view-failure`                                                                  | a hosted view in a view row, or a view surface that fills its tab; its sandboxed frame; `data-mode` is `inline` under its result, `tab` in a tab of its own or for a view surface, `modal` in a modal over its tile; `data-border` is `false` for a view that draws its own edge |
| `hs-view-modal`                                                                                                       | a view in a modal over its tile: the scrim that dims the tile, under the view's clear frame and under the requests that float over the tile                                                                                                                                      |
| `hs-view-sheet`                                                                                                       | the plate a view’s frame sits on                                                                                                                                                                                                                                                 |
| `hs-view-place`                                                                                                       | the place of a result’s view under its result; `data-away` while it shows in a tab of its own                                                                                                                                                                                    |
| `hs-view-bar`, `hs-view-bar-head`                                                                                     | the host's bar of a result's view, under its result and in its modal: the app's mark and name, then the presses that move the view; `data-mode` is `inline` or `modal`                                                                                                           |
| `hs-view-home`                                                                                                        | the element a result's view renders into, which moves between its place, its tab and its modal and adds no box                                                                                                                                                                   |
| `hs-view-modal-plate`                                                                                                 | the plate of a result's view the person moved over the chat, inset from the tile's edges                                                                                                                                                                                         |
| `hs-ask-float`                                                                                                        | a request floating over the inner window, over the soft scrim                                                                                                                                                                                                                    |
| `hs-slot-layer`, `hs-slot`, `hs-slot-part`                                                                            | the layer over a view that fills its tab, `data-animate` while its parts glide to new places; one slot the view reserved, anchored by its insets, `data-kind` its kind (`chat`, `composer`, `cards`, `terminal`) and `data-slot` its id; the part the shell draws there          |
| `hs-url`, `hs-urlin`, `hs-urlgo`, `hs-urlph`                                                                          | a browser's address field and its parts                                                                                                                                                                                                                                          |
| `hs-scroll`                                                                                                           | a scroll container with the shell's scrollbar                                                                                                                                                                                                                                    |
| `hs-menu`, `hs-mitem`                                                                                                 | a floating menu surface and one item                                                                                                                                                                                                                                             |
| `hs-waytile`, `hs-orb`                                                                                                | a colourway tile and one of its orbs; `data-sel` marks the pick                                                                                                                                                                                                                  |
| `hs-confirm`                                                                                                          | the backdrop of a confirmation dialog, or of a wait with no control, over the shell                                                                                                                                                                                              |
| `hs-confirm-box`                                                                                                      | that dialog; `hs-confirm-title`, `hs-confirm-body` its two lines                                                                                                                                                                                                                 |
| `hs-confirm-notes`                                                                                                    | the scrolling text under a dialog's body: a release's notes                                                                                                                                                                                                                      |
| `hs-confirm-cancel`, `hs-confirm-action`                                                                              | its two buttons: the way out, and the action it asks for                                                                                                                                                                                                                         |
| `hs-sheet-shell`                                                                                                      | a small text sheet over the shell                                                                                                                                                                                                                                                |
| `hs-walk`                                                                                                             | a walkthrough; `data-host` is `dialog` (a plate over the shell, on a veil) or `window` (the whole window)                                                                                                                                                                        |
| `hs-walk-card`, `hs-walk-close`                                                                                       | its card; the close mark at the card's top right                                                                                                                                                                                                                                 |
| `hs-walk-image`                                                                                                       | the picture band across the top of a card                                                                                                                                                                                                                                        |
| `hs-server-picture`, `hs-apps-picture`, `hs-picture-mesh`, `hs-picture-tile`, `hs-picture-line`, `hs-heatmap-picture` | an onboarding card's picture over its mesh: the Server and a computer, the wall of apps; the mesh, a glass tile in it, a line between tiles; the heat picture of the hearth mark                                                                                                 |
| `hs-tour`, `hs-tour-part`, `hs-tour-card`, `hs-tour-title`, `hs-tour-text`, `hs-tour-actions`, `hs-tour-fill`         | a tour over the window: the veil, the part it lights, the card (`data-placed` once it stands beside the part), the stop's title and words, its buttons and the room that sets Back and Next apart from Close                                                                     |
| `hs-walk-main`                                                                                                        | the region under the picture that holds the words, the rows and the live content; `data-image` under one                                                                                                                                                                         |
| `hs-walk-title`, `hs-walk-sub`                                                                                        | a card's title and the line under it                                                                                                                                                                                                                                             |
| `hs-walk-rows`, `hs-walk-row`                                                                                         | a card's list (`data-layout` is `list`, `open` or `grid`), and one row of it                                                                                                                                                                                                     |
| `hs-walk-row-mark`, `hs-walk-row-text`, `hs-walk-row-title`, `hs-walk-row-sub`                                        | a row's mark, its words, its title and the line under the title                                                                                                                                                                                                                  |
| `hs-walk-body`                                                                                                        | the bordered plate a card's live content sits in                                                                                                                                                                                                                                 |
| `hs-walk-foot`, `hs-walk-dots`, `hs-walk-dot`                                                                         | the foot, the page dots, one dot; `data-sel` marks the card shown                                                                                                                                                                                                                |
| `hs-walk-foot-start`, `hs-walk-next-off`                                                                              | Back and a second way off the card; the forward press on a card the reader cannot move past                                                                                                                                                                                      |
| `hs-onboarding-body`, `hs-onboarding-prose`                                                                           | the live part of a first-run card; a line of words in it                                                                                                                                                                                                                         |
| `hs-onboarding-row`                                                                                                   | a glass row that starts an act (`data-press`) or says it is done (`data-ticked`)                                                                                                                                                                                                 |
| `hs-onboarding-row-mark`, `hs-onboarding-row-label`, `hs-onboarding-row-done`                                         | the row's mark, its words, and the check and word of a done act                                                                                                                                                                                                                  |
| `hs-onboarding-fine`, `hs-onboarding-problem`, `hs-onboarding-retry`                                                  | a quiet line under a press; a failure; the press that tries again                                                                                                                                                                                                                |
| `hs-onboarding-link`                                                                                                  | a link in a card's words, in the words' own colour                                                                                                                                                                                                                               |
| `hs-titlebar`                                                                                                         | the title bar of a window that draws its own caption buttons (the Server, the installer)                                                                                                                                                                                         |
| `hs-caption-glyph`                                                                                                    | a caption glyph under the system's own caption button; `data-hovered` while that button is hovered                                                                                                                                                                               |
| `hs-caption-rule`                                                                                                     | the hairline between the top lane and the system's caption buttons                                                                                                                                                                                                               |
| `hs-submenu-chevron`                                                                                                  | the chevron of a menu row that opens a flyout                                                                                                                                                                                                                                    |
| `hs-browser-step-off`                                                                                                 | a browser's Back or Forward with no page to go to                                                                                                                                                                                                                                |
| `hs-tip`, `hs-tipwrap`                                                                                                | a tooltip and the element that anchors one                                                                                                                                                                                                                                       |
| `hs-tog`                                                                                                              | a toggle switch                                                                                                                                                                                                                                                                  |
| `hs-in`, `hs-ta`, `hs-ph-icon`                                                                                        | a text input, a textarea, a placeholder with a leading icon                                                                                                                                                                                                                      |
| `hs-navhead`, `hs-setrow`, `hs-chip`                                                                                  | a settings nav section label, a settings row, a choice chip                                                                                                                                                                                                                      |
| `hs-sethead`                                                                                                          | a settings detail page's header: its mark, its name and its sub                                                                                                                                                                                                                  |
| `hs-grantrow`                                                                                                         | one grant in the access list, a `hs-list-row` with its Revoke; an approval surface                                                                                                                                                                                               |
| `hs-range`, `hs-tile`                                                                                                 | a settings slider; a scheme or colourway tile                                                                                                                                                                                                                                    |
| `hs-flash`                                                                                                            | the row a settings search hit landed on                                                                                                                                                                                                                                          |
| `hs-mask`                                                                                                             | a drop-in icon set's mark, drawn as a mask in the text colour                                                                                                                                                                                                                    |

## The frame: rail, tiles and surfaces

| Class                                                       | Marks                                                                                                                                                                                                     |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hs-rail`                                                   | the rail at the window's left edge, with `hs-sidebar-rail`; `data-lifting` while a plate is dragged                                                                                                       |
| `hs-rail-top`, `hs-rail-plate`                              | the mark's zone at the top, an app's plate; `data-lifted` during a drag, `data-slide` while it moves                                                                                                      |
| `hs-fan`, `hs-fan-item`, `hs-fan-arrow`, `hs-fan-dot`       | buttons folded into the place of the last one (`data-axis` is `row` or `column`; `data-open` while unfolded), one button, the arrow on the side it opens to, the dot while a button waits                 |
| `hs-ladder`                                                 | the system ladder, a column `hs-fan` at the rail's foot                                                                                                                                                   |
| `hs-ladder-rung`                                            | one rung, an `hs-fan-item`; `data-solid`, `data-active`, `data-pressed`                                                                                                                                   |
| `hs-workspace`                                              | the tiles' box; `data-drag` is `row`, `column` or `tab`                                                                                                                                                   |
| `hs-workspace-tile`, `hs-tile-panel`                        | a tile (`data-tile`), its panel                                                                                                                                                                           |
| `hs-lane`                                                   | a tile's lane; `data-row` is `top` or `low`, `data-caption` where it ends under the caption buttons                                                                                                       |
| `hs-lane-crumb`, `hs-lane-crumb-app`, `hs-lane-crumb-title` | a lone tab's breadcrumb (`data-fit` is `full`, `cut`, `app` or `mark`), which ends with the tab's `hs-tab-close` under the pointer, its app's name, its title; `data-cut` on words cut at their end       |
| `hs-lane-tabs`, `hs-lane-tab`, `hs-lane-tab-mark`           | the strip from the second tab on, with the panel tab classes; a tab (`data-fit` is `full`, `cut` or `mark`; `data-hover`; `data-leaving` while it closes; `data-cut` on its cut `hs-tab-label`), its mark |
| `hs-lane-tabs-wrap`, `hs-lane-tabs-arrow`                   | the strip with its arrows; the arrow over an end with more tabs past it, which scrolls the strip there (`data-side` is `start` or `end`)                                                                  |
| `hs-lane-fan`, `hs-lane-button`                             | the tile's controls, a row `hs-fan` at the lane's right end; one control (`data-control`; `data-open` on the menu's while the menu is open)                                                               |
| `hs-lane-plus`, `hs-lane-title-field`, `hs-lane-probe`      | the plus after the last tab, shown while the lane is hovered; a title edited in place; the unseen measure of the least of a cut title                                                                     |
| `hs-lane-rule`                                              | the hairline between two lanes side by side                                                                                                                                                               |
| `hs-tab-card`, `hs-tab-card-title`, `hs-tab-card-preview`   | the hover card under a strip's tab (`data-open`), its title, its picture                                                                                                                                  |
| `hs-divider`                                                | the invisible divider of a split; `data-axis` is `row` or `column`                                                                                                                                        |
| `hs-tile-drop`                                              | where a dragged tab would land                                                                                                                                                                            |
| `hs-surfaces`, `hs-surface`                                 | the stable layer (`data-drag`), one surface (`data-surface`; `data-state` is `live` or `warm`)                                                                                                            |
| `hs-web-page`                                               | an app's web surface: its page, which fills its surface                                                                                                                                                   |
| `hs-page-failed`                                            | a page of an app that did not load: over it, why, and Try again (`data-covered` while a view covers the page)                                                                                             |

## Shell interaction states

| Class                                               | Marks                                                                  |
| --------------------------------------------------- | ---------------------------------------------------------------------- |
| `hs-hovbox`, `hs-hovbox-ink`                        | hover plate; hover plate that also brightens the ink                   |
| `hs-hovink`, `hs-hovmut`                            | hover that brightens ink only / mutes                                  |
| `hs-boxact`, `hs-boxsel`                            | the active plate, the selected plate                                   |
| `hs-glassbtn`                                       | a glass button                                                         |
| `hs-inktext`, `hs-inkmut`, `hs-inkdim`, `hs-inkbad` | the ink an element rests at, so a hover or selection rule can reach it |

## Transcript

| Class                                                                                                         | Marks                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hs-transcript`, `hs-transcript-spacer`, `hs-transcript-rows`, `hs-transcript-row`                            | the column of rows, and the room under it that holds a sent prompt near the top; the list of the rows drawn near the view, as tall as all of them, and one row placed in it |
| `hs-turn`                                                                                                     | one prompt or one answer, with the actions that show on hover                                                                                                               |
| `hs-md`, `hs-md-link`, `hs-md-picture`, `hs-md-missing`                                                       | an answer's markdown (`data-streaming` is `tokens` or `blocks` while it arrives); a link in it; a picture of the turn it names; a named picture that is not there           |
| `hs-abar`                                                                                                     | the actions under a prompt or an answer                                                                                                                                     |
| `hs-chat-action`, `hs-chat-time`, `hs-chat-pager`                                                             | one of those actions; the moment on hover; the branch pager                                                                                                                 |
| `hs-copy`, `hs-copy-tip`                                                                                      | the Copy action and the "Copied" tip over it                                                                                                                                |
| `hs-work-row`                                                                                                 | one call; `data-status` is `running`, `waiting`, `completed`, `failed`, `declined`, `stopped`, `skipped` or `unknown`                                                       |
| `hs-work-head`                                                                                                | a line with an action beside it, such as Stop; a row's `data-cell` names a program that runs on                                                                             |
| `hs-work-line`, `hs-work-mark`, `hs-work-label`, `hs-work-time`, `hs-work-chevron`                            | a row's line, its mark, its words, the time the call took (on hover), its chevron (`data-open`)                                                                             |
| `hs-work-body`                                                                                                | what an opened call did                                                                                                                                                     |
| `hs-work-nested`                                                                                              | the calls made while a call ran, under its line                                                                                                                             |
| `hs-work-command`, `hs-work-path`, `hs-work-text`, `hs-work-output`                                           | its blocks: the command, the path, the prompt or text, the output                                                                                                           |
| `hs-work-decision`, `hs-work-note`, `hs-work-more`                                                            | who let it run or refused it (`data-refused`); a quiet line; the raw details' disclosure                                                                                    |
| `hs-work-live`                                                                                                | the row that names the live turn's running call                                                                                                                             |
| `hs-work-toggle`, `hs-work-sentence`                                                                          | a finished run of calls as one sentence; `data-failure` marks a run that ended in a failure                                                                                 |
| `hs-work-group`                                                                                               | an opened run; `data-fade` is `top`, `bottom` or `both` where more calls lie beyond its edge                                                                                |
| `hs-activity`, `hs-activity-list`                                                                             | thoughts and calls of one turn (`data-active` while live), and its opened list                                                                                              |
| `hs-thought`, `hs-thought-preview`, `hs-reasoning`                                                            | one thought, its one-line preview, its text                                                                                                                                 |
| `hs-spawn`, `hs-spawn-members`, `hs-spawn-member`                                                             | the helpers a turn handed work to (`data-failure`), their list, one helper                                                                                                  |
| `hs-spawn-head`, `hs-spawn-title`, `hs-spawn-agent`, `hs-spawn-preview`                                       | a helper's line, its title, its agent, its latest words                                                                                                                     |
| `hs-working`, `hs-working-clock`                                                                              | the live turn's header and its clock                                                                                                                                        |
| `hs-turn-fold`                                                                                                | a settled turn's work behind one line                                                                                                                                       |
| `hs-thread-mark`, `hs-thread-mark-line`, `hs-thread-mark-text`                                                | a line across the transcript with a caption in it                                                                                                                           |
| `hs-fork-origin`, `hs-tail-mark`                                                                              | where a fork came from; where the model reads word for word again                                                                                                           |
| `hs-level-mark`                                                                                               | where the level a conversation's turns run at changes, with the level's mark and name; `data-level` is `manual`, `auto`, `skip` or `bypass`                                 |
| `hs-compaction`, `hs-compaction-line`, `hs-compaction-body`, `hs-compaction-where`                            | the separator of compacted messages, its line, the summary, who wrote it                                                                                                    |
| `hs-notice-row`, `hs-notice-text`                                                                             | something that went wrong or stopped; `data-tone` is `bad` or `warn`                                                                                                        |
| `hs-app-entry`                                                                                                | an app's own entry                                                                                                                                                          |
| `hs-changed`, `hs-changed-head`, `hs-changed-title`, `hs-changed-files`                                       | the files a turn changed, its head, its title, the file chips                                                                                                               |
| `hs-diff-count`                                                                                               | a line count beside a changed file; `data-kind` is `add` or `del`                                                                                                           |
| `hs-view-row`                                                                                                 | a result's view in the transcript                                                                                                                                           |
| `hs-media`, `hs-media-pictures`, `hs-media-actions`                                                           | what a call made; its pictures (`data-count` is `one` or `many`); the actions over a picture                                                                                |
| `hs-chat-image`, `hs-chat-image-name`                                                                         | a picture a call made, in a frame of its size; the name of one that did not load                                                                                            |
| `hs-audio`, `hs-audio-play`, `hs-audio-name`, `hs-audio-bar`, `hs-audio-fill`                                 | a sound's player, its play and pause, its name, its bar and the part played                                                                                                 |
| `hs-audio-time`, `hs-audio-save`                                                                              | the player's times and its Save                                                                                                                                             |
| `hs-media-text`, `hs-media-text-head`, `hs-media-text-name`, `hs-media-text-save`, `hs-media-text-body`       | a text a call made, such as a transcript; its head, its name, its Save, its words                                                                                           |
| `hs-user-bubble`, `hs-user-text`, `hs-user-more`                                                              | a prompt, its text (`data-folded`), "Show full message"                                                                                                                     |
| `hs-user-tiles`, `hs-user-tile-cell`, `hs-user-tile`, `hs-user-tile-name`                                     | a prompt's pictures, one cell, the tile, the name of one that did not load                                                                                                  |
| `hs-user-caption`, `hs-user-caption-toggle`, `hs-user-caption-text`                                           | what a model read in a picture, its disclosure, its words                                                                                                                   |
| `hs-user-file`, `hs-user-file-name`                                                                           | another file a prompt carried, and its name                                                                                                                                 |
| `hs-turn-rail`, `hs-turn-rail-mark`, `hs-turn-rail-line`, `hs-turn-preview`                                   | the rail of prompts, one mark, its line (`data-bright` for the turns on screen), the hover preview                                                                          |
| `hs-jump-place`, `hs-jump`                                                                                    | where the "Scroll to end" pill sits, and the pill                                                                                                                           |
| `hs-chat`                                                                                                     | the chat; `data-layout` is `composer` where it draws the composer alone                                                                                                     |
| `hs-compose-position`, `hs-compose-box`, `hs-chat-fade`                                                       | the composer's column (`data-empty` on the opening screen), its box, the fade at the top                                                                                    |
| `hs-composer`, `hs-composer-dock`, `hs-composer-main`                                                         | the composer (`data-answering` while a request waits, `data-narrow` in its narrow form), the drawers on its top edge, its glass box                                         |
| `hs-composer-field`, `hs-composer-editor`, `hs-composer-placeholder`                                          | the editor's box, the editor, its placeholder                                                                                                                               |
| `hs-composer-footer`, `hs-composer-fill`, `hs-composer-tool`, `hs-composer-stop`, `hs-composer-send`          | the footer, its spacer, a tool such as attach (`data-state` on Dictate is `opening`, `listening` or `transcribing`), Stop, Send                                             |
| `hs-drawer`, `hs-drawer-dot`, `hs-drawer-fill`, `hs-drawer-text`                                              | a drawer on the composer (`data-tone` is `info` or `menu`), its dot, its spacer, its sentence                                                                               |
| `hs-composer-menu`, `hs-composer-menu-list`, `hs-composer-menu-row`                                           | the `/` and `@` menu, its list, one row (`data-active`)                                                                                                                     |
| `hs-composer-menu-mark`, `hs-composer-menu-label`, `hs-composer-menu-sub`, `hs-composer-menu-status`          | a row's mark, name and description; the searching or none-found words                                                                                                       |
| `hs-inline-chip`, `hs-inline-chip-mark`                                                                       | a file, a folder, a skill or an app's item in the editor or a sent prompt (`data-kind` is `file`, `folder`, `skill` or `mention`), its mark                                 |
| `hs-composer-shelf`, `hs-shelf-tiles`, `hs-shelf-tile`, `hs-shelf-tile-open`, `hs-shelf-remove`               | what rides the next prompt; its pictures, one tile, the tile's opener, a remove button                                                                                      |
| `hs-shelf-file`, `hs-shelf-file-name`, `hs-shelf-file-size`                                                   | another file on the shelf, its name, its size                                                                                                                               |
| `hs-shelf-chips`, `hs-shelf-chip`, `hs-shelf-chip-note`                                                       | the chips (`data-kind` is `folder`, `terminal`, or `context` for what a view adds, with `data-chip` its id), the "read only" note                                           |
| `hs-shelf-refused`                                                                                            | a file the composer could not attach, or a level change the platform refused, in words                                                                                      |
| `hs-ring`, `hs-ring-panel`, `hs-ring-title`, `hs-ring-share`, `hs-ring-note`                                  | the context ring, its popover, the popover's title, the share used, its sentence                                                                                            |
| `hs-ring-actions`, `hs-ring-answer`, `hs-ring-details-toggle`, `hs-ring-details`                              | Compact and the daemon's answer; the Details disclosure and what it holds                                                                                                   |
| `hs-ring-fact`, `hs-ring-layer`, `hs-ring-layer-line`, `hs-ring-cost`, `hs-ring-text`                         | a fact of the prompt; one layer, its line (`data-static` for a tool's), its cost, its text                                                                                  |
| `hs-ask`, `hs-ask-head`, `hs-ask-mark`, `hs-ask-title`, `hs-ask-app`, `hs-ask-count`                          | a request (`data-placement` is `docked` or `floating`, `data-narrow` in its narrow form), its head, mark, title, app, and "1 of 3"                                          |
| `hs-ask-body`, `hs-ask-note`, `hs-ask-data`, `hs-ask-command`                                                 | its sentence, a warning under it, a path or a code in it, the command it would run or what a tool call would do                                                             |
| `hs-ask-change`, `hs-ask-hunk`, `hs-ask-line`, `hs-ask-sign`                                                  | the lines an edit would change, one edit, one line (`data-kind` is `del` or `add`), its sign                                                                                |
| `hs-ask-tools`, `hs-ask-tool`, `hs-ask-tool-name`, `hs-ask-tool-text`                                         | a connector's tools, one tool, its name, its description                                                                                                                    |
| `hs-ask-actions`, `hs-ask-keys`, `hs-ask-options`, `hs-ask-option`                                            | the request's buttons and the keys that answer it; a question's options, one option                                                                                         |
| `hs-ask-scroll`, `hs-ask-message`, `hs-ask-form`                                                              | a form's words, fields and preview, which scroll as one inside the card; its words, which keep their lines; its fields                                                      |
| `hs-ask-field`, `hs-ask-field-head`, `hs-ask-field-title`, `hs-ask-field-switch`                              | one field (`data-kind` names its kind, `data-problem` while it holds a value it may not send), its head, its title, the switch of a yes or no                               |
| `hs-ask-problem`, `hs-ask-refusal`                                                                            | why a field cannot be sent; the platform's words when it refused the form                                                                                                   |
| `hs-ask-chips`, `hs-ask-add`                                                                                  | a field's choices, the presses of its suggestions or words; the row that adds a word or a file                                                                              |
| `hs-ask-picks`, `hs-ask-pick`, `hs-ask-pick-press`, `hs-ask-picture`, `hs-ask-pick-title`, `hs-ask-pick-mark` | a list of choices with pictures or of resources, one row (`data-sel` while chosen), its press, its picture, its title, the mark of whether it is chosen                     |
| `hs-chat-destination`                                                                                         | the project the first message of an opening screen goes into                                                                                                                |
| `hs-drop-overlay`, `hs-drop-pill`                                                                             | files dragged over the chat, and the words over them                                                                                                                        |
| `hs-user-blocks`, `hs-user-queued`                                                                            | the terminal lines a prompt carried; the words under a message that waits (`data-queued` on its turn)                                                                       |
| `hs-shine`                                                                                                    | a live label's shine                                                                                                                                                        |
| `hs-unknown-part`                                                                                             | a transcript part no registered view claims                                                                                                                                 |
| `hs-unknown-part-head`, `hs-unknown-part-context`, `hs-unknown-part-data`                                     | its disclosure line; the text it fed the model; its raw data                                                                                                                |

| Primitive                                                                             | Marks                                                                                                                      |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `hs-status`                                                                           | a state in words at the end of a row; `data-tone` is `ok`, `bad`, `warn`, `info` or `dim`                                  |
| `hs-meter`, `hs-meter-track`, `hs-meter-fill`                                         | how much of something is done or used; `data-variant` is `bar` or `ring`, `data-tone` `bad` near its limit                 |
| `hs-kbd`                                                                              | a key the person can press                                                                                                 |
| `hs-input`                                                                            | a one-line field with a box; `data-variant` is `text`, `number` or `password`                                              |
| `hs-chip`, `hs-chip-mark`, `hs-chip-text`                                             | a small named thing; `data-tone` is `neutral`, `info`, `ok`, `warn` or `bad`; a choice chip carries `data-sel` and no tone |
| `hs-app-icon`                                                                         | an app's own icon, or the mark of an app or a plugin                                                                       |
| `hs-system-icon`                                                                      | the machine's own icon for a file or a folder                                                                              |
| `hs-file-kind`                                                                        | a file's kind as a coloured mark until its system icon arrives; `data-kind` names the kind                                 |
| `hs-lightbox`, `hs-lightbox-bar`, `hs-lightbox-button`                                | pictures over the window, its bar, a control on it                                                                         |
| `hs-lightbox-step`, `hs-lightbox-body`, `hs-lightbox-stage`                           | the step to a picture beside (`data-side`), the body, the stage (`data-zoomed`)                                            |
| `hs-lightbox-broken`, `hs-lightbox-caption`, `hs-lightbox-note`, `hs-lightbox-reread` | a picture that did not load, the caption, the note under it, "Read the picture again"                                      |

## Documentation

| Class                                                     | Marks                                                                                                    |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `hs-docs-root`, `hs-docs-root-title`, `hs-docs-root-mark` | the documentation root on screen, which opens a menu of the others; its name; a root's mark in that menu |
| `hs-docs-folder-chevron`, `hs-docs-folder-pages`          | a folder's chevron in the navigation (`data-open`); its pages, on a line beneath it                      |
| `hs-docs-ask`                                             | the press at the page's top right that asks an app about the page                                        |
| `hs-docs-page-foot`                                       | under a page, over its pager: the date it was last changed                                               |
| `hs-docs-unreachable`                                     | a page or the whole documentation that could not be read, and its retry                                  |

## Diff

| Class                                        | Marks                                                                                                                                                                   |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hs-diff`                                    | the diff view, carrying the mono face its rows are set in; `data-wrap` wraps its rows                                                                                   |
| `hs-diff-bar`                                | its bar: the counts, collapse-all, and a raw patch's reason                                                                                                             |
| `hs-diff-act`                                | a control on that bar                                                                                                                                                   |
| `hs-diff-reason`, `hs-diff-picked`           | a raw patch's reason on the bar; the number of lines selected                                                                                                           |
| `hs-diff-counts`                             | the added and deleted counts, each a `hs-diff-count`                                                                                                                    |
| `hs-diff-chevron`, `hs-diff-status`          | a file header's chevron; its state: added, deleted or renamed                                                                                                           |
| `hs-diff-file`, `hs-diff-path`               | one file's header, sticky over that file's rows; the path on it                                                                                                         |
| `hs-diff-row`                                | one unified row; `data-kind` is `add`, `del` or `ctx`, and `data-sel` marks it selected                                                                                 |
| `hs-diff-no`, `hs-diff-sign`, `hs-diff-text` | a row's two line-number gutters, its marker column, its text                                                                                                            |
| `hs-diff-split`, `hs-diff-side`              | a split row, `data-sel` marking it selected; its old or new half, `data-kind` `add`, `del`, `ctx` or `none` for an empty one, each with one gutter, a marker and a text |
| `hs-diff-tok`                                | a coloured token of a row's text, in `--shiki-light` or `--shiki-dark` by the scheme                                                                                    |
| `hs-diff-gap`, `hs-diff-hunk`                | an unmodified run that expands in place; the hunk header beside it                                                                                                      |
| `hs-diff-raw`                                | a patch the parser did not read, shown as text                                                                                                                          |

## Product components (`packages/ui/src`)

One class per component, named after it: `hs-button`, `hs-card`, `hs-chart`,
`hs-code-block`, `hs-diagram`, `hs-hearth-pulse`, `hs-icon-button`,
`hs-label`, `hs-lockup`, `hs-mark`, `hs-modal`, `hs-modal-backdrop`,
`hs-mono`, `hs-notice`, `hs-page-title`,
`hs-terminal`, `hs-text-field`.

| Class                                                                                                                               | Marks                                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hs-button`                                                                                                                         | a text button; `data-variant` is `primary`, `secondary`, `ghost` or `danger`, `data-size` is `sm`, `md` or `lg`, `data-full` stretches it                                       |
| `hs-icon-button`                                                                                                                    | a mark-only button; `data-size` is `sm`, `md` or `lg`                                                                                                                           |
| `hs-card`                                                                                                                           | a grouped surface; `data-variant` is `solid`, `glass` or `gate` (opaque), `data-tone` `warn` or `info` for one that asks                                                        |
| `hs-label`                                                                                                                          | a caption in the interface font                                                                                                                                                 |
| `hs-lockup-box`, `hs-lockup-mark`, `hs-lockup-word`                                                                                 | the lockup's 38px box, the mark on its floor, the wordmark beside it                                                                                                            |
| `hs-model-avatar-initial`                                                                                                           | a publisher's first letter where it has no picture                                                                                                                              |
| `hs-mono`                                                                                                                           | machine text inside a sentence or a row                                                                                                                                         |
| `hs-page-title`, `hs-page-lead`                                                                                                     | a page's heading (`data-hero` centres and enlarges it) and the line under it                                                                                                    |
| `hs-fact-row`, `hs-fact-label`, `hs-fact-value`                                                                                     | a row of an information table, its label and its wrapping value                                                                                                                 |
| `hs-link-row`, `hs-link-row-chevron`                                                                                                | a row that opens its own page, and its chevron                                                                                                                                  |
| `hs-list-row`, `hs-list-row-actions`                                                                                                | a row of a managed list, and the actions at its end                                                                                                                             |
| `hs-grant-groups`, `hs-grant-group-head`, `hs-grant-group-name`, `hs-grant-group-summary`, `hs-grant-group-chevron`                 | the access list, one card per app: its folding head, the app's name, the summary of what it holds, the chevron                                                                  |
| `hs-grant-group-bypass`                                                                                                             | the warning mark on the head of an app at Bypass all permissions                                                                                                                |
| `hs-segmented`, `hs-segmented-option`                                                                                               | a choice of a few options, all in sight, and one option; `aria-checked` marks the chosen one                                                                                    |
| `hs-market-install-note`                                                                                                            | why an install cannot start, or why it failed; `data-tone` is `warn` or `bad`                                                                                                   |
| `hs-market-rate`, `hs-market-rate-star`                                                                                             | the site's rating control, and one of its five stars; `data-lit` on the stars up to the one the reader gave                                                                     |
| `hs-market-rate-in`, `hs-market-rate-failed`                                                                                        | the press that sends a reader who is not signed in to sign in; the words where a rating cannot be read or saved                                                                 |
| `hs-row-mark`                                                                                                                       | the mark before a row's label                                                                                                                                                   |
| `hs-nav-rail-press`                                                                                                                 | a press of the collapsed settings nav, a mark whose name floats beside it; `data-sel` on the page on screen                                                                     |
| `hs-overlay-scroll`, `hs-overlay-thumb`                                                                                             | a scroller whose bar lies over the right end of its rows (`OverlayScroll`), and that bar; `data-shown` is `false` while the rows fit, `data-drag` is `true` while it is dragged |
| `hs-glyph-side-wide`, `hs-glyph-side-narrow`                                                                                        | with `hs-icon`, Hearthscale's own marks of a sidebar open wide and folded narrow, in the text colour                                                                            |
| `hs-fact-lines`                                                                                                                     | a fact whose value is a list, one line per item                                                                                                                                 |
| `hs-app-review`                                                                                                                     | the facts an update added, listed on an app's settings page                                                                                                                     |
| `hs-archive-facts`                                                                                                                  | an archived conversation's date and its number of entries                                                                                                                       |
| `hs-link`                                                                                                                           | a link that runs a handler instead of carrying an address                                                                                                                       |
| `hs-code-head`, `hs-code-language`, `hs-code-reason`                                                                                | a code block's header bar, its language and the reason the code is shown as text                                                                                                |
| `hs-code-copy`, `hs-code-pre`                                                                                                       | a code block's copy control and its text                                                                                                                                        |
| `hs-modal-head`, `hs-modal-title`                                                                                                   | a dialog's header and its title                                                                                                                                                 |
| `hs-report-body`                                                                                                                    | a dialog of what is sent: usage events as they leave, and performance reports in words with the text that is sent behind a press                                                |
| `hs-report-exact`                                                                                                                   | the press of a report that shows the text that is sent, and that text                                                                                                           |
| `hs-field-label`, `hs-field-input`, `hs-field-note`, `hs-field-hint`                                                                | a text field's label, input, the note beside the label, the line under the input                                                                                                |
| `hs-overlay-note`, `hs-overlay-note-title`, `hs-overlay-note-text`                                                                  | an app's note over the person's other programs (`OverlayNote`), its title and its text                                                                                          |
| `hs-overlay-page`                                                                                                                   | with `hs-shell`, the theme root of the window an app's note shows in, which shows the programs behind it                                                                        |
| `data-swatch`                                                                                                                       | on any element, a colour of the category palette by name (`rose` to `slate`): it sets `--swatch`, `--swatch-tint` and `--swatch-ink` for the element and what it holds          |
| `hs-tinted`                                                                                                                         | an item of a category colour (`data-swatch`): its soft fill with its text in the colour's ink; `data-selected` fills it with the colour                                         |
| `hs-swatch-dot`                                                                                                                     | the colour of an item in a row of text                                                                                                                                          |
| `hs-swatch-picker`, `hs-swatch-choice`                                                                                              | the choice of a category colour (`SwatchPicker`), and one colour in it; `aria-checked` marks the chosen one                                                                     |
| `hs-slider`, `hs-slider-value`                                                                                                      | a slider's row (`Slider`): its `hs-range` track, and the value in words after it                                                                                                |
| `hs-popover`                                                                                                                        | a small panel beside the element it opens from (`Popover`)                                                                                                                      |
| `hs-toast-place`, `hs-toast`, `hs-toast-text`                                                                                       | where a toast shows at the bottom of the window, the toast (`Toast`) and its words                                                                                              |
| `hs-picker-field`                                                                                                                   | with `hs-input`, the field of a date or a time picker; `data-empty` while nothing is chosen                                                                                     |
| `hs-date-grid`, `hs-date-grid-head`, `hs-date-grid-month`                                                                           | a month of days to choose from (`DateGrid`), its head and the month's name                                                                                                      |
| `hs-date-grid-days`, `hs-date-grid-row`, `hs-date-grid-weekday`, `hs-date-grid-day`                                                 | the days' grid, one week, a weekday's name and one day; `data-today`, `data-outside` (of the month) and `aria-selected` on the day                                              |
| `hs-person-mark`                                                                                                                    | a person's picture or initials (`PersonMark`); `data-size` is `sm`, `md` or `lg`                                                                                                |
| `hs-virtual-list`, `hs-virtual-list-rows`, `hs-virtual-list-row`                                                                    | a list that draws only the rows in sight (`VirtualList`), the box of all its rows, and one row                                                                                  |
| `hs-picture-compare`, `hs-picture-compare-after`, `hs-picture-compare-handle`, `hs-picture-compare-knob`, `hs-picture-compare-name` | two pictures split by a line (`PictureCompare`): the second picture, the line's handle and its knob, and a picture's name (`data-side`)                                         |
| `hs-rich-text`                                                                                                                      | with `hs-md`, the page of the rich text editor (`RichTextEditor`); `[data-model]` marks words a model wrote                                                                     |

## Server dashboard and installer

The Server dashboard and the installer window wear the shell frame
(`hs-shell-frame`, `hs-frame-*`, `hs-titlebar*`, `hs-side`, `hs-window*`)
and add these:

| Class                                                                                     | Marks                                                                                     |
| ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `hs-caption-button`                                                                       | a caption button a window with no system caption draws; `data-danger` on the close button |
| `hs-server-nav`, `hs-server-nav-pages`, `hs-server-nav-footer`                            | the dashboard's navigation column, its page list, its power action                        |
| `hs-server-window`                                                                        | the box of the dashboard's page panel beside its navigation column                        |
| `hs-server-waiting`                                                                       | the words a dashboard page shows while the Server is not running or not reached           |
| `hs-server-pending`                                                                       | a row's title with a pulse, while the account link waits on the browser                   |
| `hs-server-help`                                                                          | the endpoint id's help in a dialog                                                        |
| `hs-installer-run`, `hs-installer-rows`                                                   | a run's card body, the bar over the list, and the list                                    |
| `hs-installer-bar`, `hs-installer-fill`                                                   | the run's glass bar and its gold fill                                                     |
| `hs-installer-stage`                                                                      | one stage of a run; `data-state` is `done`, `current`, `pending` or `failed`              |
| `hs-installer-slot`, `hs-installer-dot`                                                   | a mark's slot at the start of a row; the dot of the current or a waiting stage            |
| `hs-installer-label`, `hs-installer-detail`                                               | a row's words, and the quiet detail at its end                                            |
| `hs-installer-stopped`, `hs-installer-stopped-text`                                       | a stopped run's sentence and its Retry; the sentence                                      |
| `hs-installer-folder`                                                                     | the install folder, a glass press that opens the folder dialog                            |
| `hs-installer-offer`, `hs-installer-specs`, `hs-installer-spec`, `hs-installer-spec-mark` | the set-up's offer, the machine's facts, one fact, its mark                               |
| `hs-installer-picks`, `hs-installer-pick`, `hs-installer-tick`                            | the receipt's rows, one row (`data-ticked`, `data-fixed`), its tick box                   |

## The usage dashboard

The pages the api draws at `admin.` (`DashboardFrame`, `Bento`, `BentoTile`,
`Figures`, `BarSeries`, `DataTable`, `WorldMap`):

| Class                                                                                                                       | Marks                                                                                                                                                  |
| --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `hs-dashboard`                                                                                                              | a dashboard page on the shell's colour field, with the frame's grain over it                                                                           |
| `hs-dashboard-bar`, `hs-dashboard-plate`                                                                                    | the bar at the top of the window, and its floating glass plate                                                                                         |
| `hs-dashboard-brand`                                                                                                        | the lockup at the start of the bar                                                                                                                     |
| `hs-dashboard-nav`, `hs-dashboard-link`                                                                                     | the links to the pages, and one link; `aria-current="page"` on the page on screen, whose plate shows                                                   |
| `hs-dashboard-menu-toggle`, `hs-dashboard-menu`, `hs-dashboard-menu-open`, `hs-dashboard-menu-close`                        | on a narrow screen: the box that holds whether the sheet of links is open, the menu button, and its two marks                                          |
| `hs-dashboard-main`, `hs-dashboard-title`, `hs-dashboard-note`                                                              | the page under the bar (`data-centered` on a page that says one thing), its title, a sentence that says why it shows no figures                        |
| `hs-bento`                                                                                                                  | the grid of tiles: twelve columns on a wide screen, one on a narrow one                                                                                |
| `hs-bento-tile`                                                                                                             | a glass tile; `data-span` is its share of the twelve columns, `data-tall` two rows high, `data-aside` with a part beside what it holds                 |
| `hs-bento-title`, `hs-bento-body`, `hs-bento-aside`                                                                         | a tile's name, what it holds, and the narrower part beside that, which scrolls                                                                         |
| `hs-figures`, `hs-figure`, `hs-figure-value`, `hs-figure-label`                                                             | headline numbers: their row of glass tiles, one tile, its number, the name of what it counts; inside a tile, the figures lie on it one under the other |
| `hs-bar-series`, `hs-bar-series-top`, `hs-bar-series-plot`, `hs-bar-series-bar`, `hs-bar-series-fill`, `hs-bar-series-axis` | counts over time: the chart, its largest count, the bars, one period's bar and its gold fill, the first and last periods                               |
| `hs-data-table`, `hs-data-table-empty`                                                                                      | a table of figures flush with its tile, `data-numeric` on the cells of a column of figures; the words in place of no rows                              |
| `hs-world-map`, `hs-world-map-plot`, `hs-world-map-country`                                                                 | a map of counts by country, its picture, one country (`data-counted` where it has a count, its strength in `--share`)                                  |
| `hs-world-map-hi`, `hs-world-map-lo`                                                                                        | the stops of the gold a counted country is filled with                                                                                                 |
| `hs-world-map-scale`, `hs-world-map-ramp`                                                                                   | the scale under the map: the smallest and largest counts, and the gold between them                                                                    |

## Rules

- A theme overrides token values and selects on these names; it never
  depends on DOM structure between them.
- Every class takes its corner from a role token: `--r-ctl`, `--r-card`,
  `--r-tile`, the small corner `--r-sm`, or a shape (`--r-pill`,
  `--r-round`, `--r-icon`). [`TOKENS.md`](TOKENS.md) lists the classes of
  each role. A theme reshapes corners through `--r` and the role tokens, and
  selects a class only to give one family a corner of its own.
- `hs-confirm*`, `hs-grantrow` and `hs-tog` are the approval surfaces: their
  presence and operability (`display`, `visibility`, `opacity`,
  `pointer-events`, `position`) are pinned in `theme.css`'s `hs.guard` layer,
  which no theme can reach past; their colour, type and shape are themeable.
- New UI lands with an `hs-*` name when a theme could reasonably want it.
- Removing a class, or moving what it marks, is recorded as a break.

## Component presentation hooks

The selectors in [`src/shell.css`](src/shell.css) are the full inventory of
named shell presentation hooks. They follow these component families:

| Surface             | Class families                                                                                                                          |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Frame and title bar | `hs-frame-*`, `hs-window*`, `hs-titlebar*`, `hs-toolbar*`                                                                               |
| Sidebar             | `hs-sidebar-*`, `hs-session-*`, `hs-project-*`, `hs-app-*`, `hs-selection-*` (the selection toolbar)                                    |
| Chat and composer   | `hs-chat*`, `hs-compose*`, `hs-user-*`, `hs-assistant-*`, `hs-turn-preview-*`                                                           |
| Panels              | `hs-panel-*`, `hs-browser-*`, `hs-file-*`, `hs-files-*`, `hs-document-*`, `hs-terminal-*`, `hs-changes-*`, `hs-find-*`, `hs-tab-*`      |
| Settings            | `hs-settings-*`, `hs-setting-*`, `hs-appearance-*`, `hs-provider-*`, `hs-nav-*`, `hs-search-*`, `hs-colour*`, `hs-theme-*`, `hs-size-*` |
| Documentation       | `hs-docs-*`                                                                                                                             |
| Marketplace         | `hs-market*`                                                                                                                            |
| Models              | `hs-model-*`, `hs-picker-*`                                                                                                             |
| Server dashboard    | `hs-server-*`                                                                                                                           |
| Usage dashboard     | `hs-dashboard-*`, `hs-bento-*`, `hs-figure*`, `hs-bar-series-*`, `hs-data-table*`, `hs-world-map-*`                                     |
| Forms               | `hs-select*`, `hs-toggle-*`, `hs-code-*` (a code block, and the one-time code's slots)                                                  |
| Overlays            | `hs-menu-*`, `hs-submenu-*`, `hs-confirm-*`, `hs-sheet-*`, `hs-tooltip*`                                                                |

Selection uses `data-sel="true"`; settings buttons expose `data-strong` and
`data-danger`, menu items expose `data-disabled`, and selects expose `data-open`.
`hs-floating-tip` is a help tip placed beside its mark, `hs-range-value` the
value beside a slider, `hs-size-step` a step of a size stepper,
`hs-row-anchor` a row that positions a mark over its corner, and
`hs-push-end` an element pushed to the end of its row.
Prefer these hooks to selectors coupled to child order or inline styles.

Hooks outside the families: `hs-main-view` is an app's own surface in a tile,
`data-covered` while its view covers the tab's parts, and
`hs-empty-view` with `hs-empty-view-title` a place with nothing in it yet
(`EmptyState`), such as the view of a window with no app; `hs-view` the root
of a packaged view's document, beside `hs-shell`;
`hs-breadcrumb-separator` the mark
between two places of a trail; `hs-flex-spacer` the room that pushes what
follows it to the end of its row; `hs-navrow` a settings or documentation
nav row; `hs-info-row` a settings row with a value; `hs-sethead-action`
the control at the end of a detail page's header; `hs-help-button` and
`hs-help-mark` a help tip's mark, with and without a page behind it;
`hs-address-go`, `hs-site-button` and `hs-path-segment` the panel
browser's go mark, its site press, and one folder of the Files path;
`hs-preview-open` the press that opens a previewed file in its app;
`hs-brand-mark` a vendor's logo; `hs-signin-method` the sign-in control;
`hs-light-only` and `hs-dark-only` a picture drawn in one scheme only.

Virtual slot classes (`hs-session-slot`, `hs-subagent-slot`, `hs-project-slot`) are measured by `SidebarRowMetrics`. Give each role a
positive uniform height; put visual padding inside its slot, without external
margins. Theme row-height tokens provide the defaults.

Approval classes can be selected directly for cosmetic changes. The final
layer reserves presence and interaction; it does not pin typography or shape.

The file tree measures `hs-file-row` too, including live density edits. Glyphs
accept `className` for role-specific styling in both the SVG and masked-icon
paths; `hs-glyph` and `hs-mask` identify those two renderers. `hs-icon` is a
mark of the Remix Icon font beside its `ri-<name>` class, in the box of its
font size; the rules that reach a drawn mark reach it too.

A file's preview in a view: `hs-document-view` holds Markdown, a CSV, a
diagram or a chart drawn from the file's text, a CSV as a Markdown table;
`hs-file-partial` says that only the head of a long file shows.

Model browsing uses `hs-model-browser*`, `hs-model-header*`, `hs-model-tile`,
`hs-model-stat`, `hs-model-stats`, `hs-model-capabilities`, `hs-model-capability`
and `hs-model-card`. Selected rows use `aria-pressed="true"`.

Settings grouping: `hs-settings-card` (`SettingsCard`) owns the outer border;
`hs-settings-group` / `hs-settings-group-title` divide its content.
`hs-settings-note` and `hs-settings-actions` inset descriptions and buttons;
`hs-settings-card-header` aligns collapsible group labels with row content.
`--content-width` sets the shared composer/settings column width.
`hs-settings-management` is the separate, right-aligned management footer.
`hs-menu-position` owns popup placement. While a menu that closes when the
pointer leaves it is open, its popup root (`hs-shell` or `hs-modal`) carries
`data-hover-popup="true"`, and no `iframe` or `webview` inside takes the
pointer.
`hs-modal` is a positioned popup root with visible overflow; scrolling belongs
to its content so menus and help tips stay above the dialog without clipping.

`hs-selection-dialog`, `hs-selection-dialog-body`, `hs-selection-list`,
`hs-selection-option`, `hs-selection-icon`, `hs-selection-name`,
`hs-selection-description` and `hs-selection-error` style `SelectionDialog`.

Documentation images use `hs-docs-image` inside `hs-docs-image-link`, which
opens the original image at full size. `hs-docs-figure` groups the image and
its semantic `figcaption`. Figures inherit the current theme and maintain
their own spacing within the article.

Model management: `hs-model-library-*` styles library rows, facts, state and
hover actions; `.hs-model-hover-action` becomes visible on row hover or focus.
`hs-settings-tabs` uses `aria-selected` to paint its active glass button.
`hs-settings-breadcrumbs` and `hs-settings-crumb*` name inner-window locations.
Compact controls use `hs-settings-input`, `hs-settings-file` and
`hs-settings-textarea`. Model settings use
`hs-model-settings-*`; runtime controls use `hs-model-runtime-*`; downloads use
`hs-model-download*`, and a companion picker's label and repository field
`hs-model-companion-*`; generated image/audio previews use `hs-model-media-output`.
`hs-model-error` carries inline request failures. These selectors live in
`src/shell.css` and read the shared theme tokens.

`hs-model-runtime-row`, `hs-model-runtime-header`, `hs-model-runtime-label`,
`hs-model-runtime-status`, `hs-model-runtime-controls` and
`hs-model-runtime-control` style `ModelRuntimeRow`. Its container query stacks
the controls below a 470px card width without changing other settings layouts.

- `.hs-sidebar-action` — the full-width shared sidebar action (`SidebarAction`).
- `.hs-model-fit` — memory fit estimate with explanatory tooltip; `data-fit`
  selects `full`, `partial`, `unlikely` or `unknown`; `data-variant` selects
  `badge` or the noninteractive `icon` at the right of a menu row. A Server's
  memory plan of a load (`ModelMemory`) is the `icon` variant with its figure,
  `unknown` when the load can start now and `unlikely` when it cannot.
- `.hs-model-execution` — elapsed time and determinate/indeterminate progress.
- `.hs-server-log` — selectable bounded technical event viewer.
- `.hs-panel-start-heading` — the launcher's heading over the surfaces other apps
  place in a tab ("From other apps").
- `.hs-launcher-address` — the launcher's address field, as wide as its rows.
- `.hs-panel-unavailable` — the sentence a tab shows when its app no longer places
  the surface in a tab.
- `.hs-tab-dot` — the mark on a tab an agent drives.
- `.hs-panel-favicon` — a tab's own picture in the tab strip: a page's icon, or the mark a
  view gave its tab.
- `.hs-browser-page-slot` — the place a browser's view keeps for its web page.
- `.hs-settings-plate` — the 52px plate beside an app's name on its settings page.
- `.hs-connector-unattached` — the words on a connector's row while no app has it attached.
- `.hs-skill-text` — a skill's own text on its settings page.
- `.hs-key-control` — a `KeyRecorder`'s controls, on the Keybindings page and an app's
  hotkeys: `.hs-key-binding`, the press that holds its keys and starts the recorder
  (`data-set` is `false` for keys not set), `.hs-key-record`, the recorder, and
  `.hs-key-remove`, the remove mark; `.hs-key-clash` is the line that names a key another
  shortcut holds.
- `.hs-provider-title` — a provider's name behind its mark; `.hs-provider-offer` and
  `.hs-provider-offer-name`, a computer on the account the Providers page offers to add,
  and its name.

## Breaks

Removed or renamed classes, with what replaces them:

| Class                                                                                     | Now                                                                                |
| ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `hs-daemon-bar`, `hs-daemon-bar-text`, `hs-daemon-bar-action`                             | `hs-window-notice`, `hs-window-notice-text`, `hs-button`                           |
| `hs-confirm-button`                                                                       | `hs-button` with `hs-confirm-cancel` or `hs-confirm-action`                        |
| `hs-appearance-row`, `hs-appearance-label`, `hs-appearance-value`                         | `hs-setrow` with `hs-range-value`                                                  |
| `hs-mono-label`                                                                           | `hs-label`, or `hs-mono` for machine text                                          |
| `hs-theme-author`                                                                         | `hs-label`                                                                         |
| `hs-gold-text`                                                                            | `hs-link`                                                                          |
| `hs-gold-glyph`                                                                           | the solid kind of `hs-ladder-rung`                                                 |
| `hs-gold-action-button`                                                                   | `hs-link`                                                                          |
| `hs-utilbtn`, `hs-utility-button`                                                         | `hs-ladder-rung`                                                                   |
| `hs-titlebar-center`, `hs-titlebar-divider`, `data-overlay` on `hs-titlebar`              | `hs-rail-top`; nothing; `hs-lane` with `data-caption`                              |
| `hs-app-picker`                                                                           | `hs-lane-crumb`                                                                    |
| `hs-crow`                                                                                 | `hs-window-tiles`                                                                  |
| `hs-sidebar-empty`                                                                        | `hs-empty-view`                                                                    |
| `hs-sidebar-footer`, `hs-sidebar-lift`, `data-slide` and `data-lifted` on `hs-app-block`  | `hs-sidebar-rail-market`; nothing; nothing                                         |
| `hs-artifact-card`                                                                        | nothing                                                                            |
| `hs-tool-row`, `hs-tool-line`, `hs-tool-details`                                          | `hs-work-row`, `hs-work-line`, `hs-work-body`                                      |
| `hs-work`                                                                                 | `hs-work-line`, `hs-work-toggle`                                                   |
| `hs-described-image`                                                                      | `hs-user-tile` and `hs-user-caption`                                               |
| `hs-chat-date`                                                                            | `hs-thread-mark`                                                                   |
| `hs-selection-controls`                                                                   | nothing                                                                            |
| `hs-chat-composer`, `hs-composer-input`, `hs-composer-toolbar`, `hs-composer-attach`      | `hs-composer-main`, `hs-composer-editor`, `hs-composer-footer`, `hs-composer-tool` |
| `hs-composer-files`, `hs-composer-glimmer`, `hs-composer-disabled`                        | `hs-composer-shelf`; nothing; a disabled `hs-composer-send`                        |
| `hs-card-layer`, `hs-card-app`                                                            | `hs-composer-dock` and `hs-ask-float`; `hs-ask-app`                                |
| `hs-permission-card`                                                                      | `hs-ask`                                                                           |
| `hs-harness`, `hs-harness-layer`, `hs-harness-text`, `hs-context-meter`, `hs-context-bar` | `hs-ring` and its popover                                                          |
| `hs-side-nav`, `hs-mode-lane`, `data-mode` on `hs-window-wrap`                            | `hs-page`; nothing; nothing                                                        |
| `hs-settings-home`, `hs-settings-home-mark`                                               | the lane's `hs-lane-crumb`                                                         |
| `hs-settings-crumb`, `hs-settings-crumb-link`                                             | the lane's `hs-lane-crumb`                                                         |
| `hs-nav-footer`, `hs-nav-back`, `hs-nav-rail-back`                                        | the tab's `hs-tab-close`                                                           |
| `hs-toolbar-button`                                                                       | nothing                                                                            |
| `hs-subagents`, `hs-subagent`, `hs-chat-chips`, `hs-suggestion`                           | `hs-drawer`                                                                        |
| `hs-filechip`                                                                             | `hs-shelf-file`, `hs-shelf-chip`, `hs-inline-chip`                                 |
| `hs-live`, `hs-shimmer`, `hs-shimmer-hi`                                                  | `hs-shine`                                                                         |
| `hs-model-label`                                                                          | `hs-model-trigger-name`                                                            |
| `hs-app-state`                                                                            | `StatusWord`                                                                       |
| `hs-provider-field`                                                                       | `hs-input`                                                                         |
| `hs-colourway-name-input`                                                                 | `hs-input`                                                                         |
| `data-soon` on `hs-toggle-row`                                                            | nothing                                                                            |
| `hs-market-lightbox`, `hs-market-lightbox-arrow`, `-close`, `-count`                      | `hs-lightbox` and its parts                                                        |
| `hs-pulse`, `hs-menu-section-sub`                                                         | nothing                                                                            |
| `hs-browser-webview`                                                                      | `hs-browser-page-slot`                                                             |
| `hs-browser-menu-popover`, `hs-browser-site-popover`                                      | `hs-menu-position` (`MenuSurface`)                                                 |
| `hs-realm-slot`, `hs-realm-guest`, `hs-realm-views`, `hs-realm-view`, `hs-panel-app`      | nothing: the window draws no app page in a realm                                   |
| `hs-realm-dock`, `hs-realm-mark`                                                          | nothing                                                                            |
| `hs-view-slot`, `hs-realm-chat`                                                           | nothing: no chat draws in an app's document                                        |
| `hs-browser-pages`, `hs-browser-page`                                                     | `hs-tab-page` of a view's tab, `hs-web-page` of a web surface                      |
| `hs-panel-view-slot`, `hs-panel-action`, `hs-file-guest`, `hs-changed-show`               | nothing: the window draws no Files, Diff, Terminal or browser tab of its own       |
| `hs-app-bypass`                                                                           | nothing                                                                            |
