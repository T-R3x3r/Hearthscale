---
title: Classes and layers
description: Style public hs-* classes, use cascade layers, and understand the guard layer and CSS validation rules.
---

Use public `hs-*` classes when tokens cannot express a change. They identify
components without depending on their DOM structure.

## Public classes {#classes}

`packages/ui/CLASSES.md` lists classes, state attributes and breaking changes.
The UI kit ships it as `dist/CLASSES.md`.

| Part of the window | Classes                                                                                                          |
| ------------------ | ---------------------------------------------------------------------------------------------------------------- |
| The frame          | `hs-shell`, `hs-rail`, `hs-rail-plate`, `hs-ladder`, `hs-workspace-tile`, `hs-lane`, `hs-lane-tab`, `hs-surface` |
| The chat           | `hs-transcript`, `hs-turn`, `hs-user-bubble`, `hs-md`, `hs-work-row`, `hs-composer`, `hs-ask`                    |
| Lists              | `hs-sessrow`, `hs-projrow` and `hs-plugrow`, the rows of a conversation list such as Ash's sidebar               |
| Menus and overlays | `hs-menu`, `hs-mitem`, `hs-tip`, `hs-confirm`, `hs-sheet-*`, `hs-modal`                                          |
| Controls           | `hs-button`, `hs-glassbtn`, `hs-chip`, `hs-tog`, `hs-select`, `hs-input`, `hs-url`, `hs-range`                   |
| Settings and Help  | `hs-settings-*`, `hs-setrow`, `hs-navrow`, `hs-docs-*`                                                           |
| Text               | `hs-cut`, a label on one line that fades out at its end where its box cuts it                                    |
| States of any part | `hs-hovbox`, `hs-boxact`, `hs-boxsel`, and the text colours `hs-inktext`, `hs-inkmut`, `hs-inkdim`               |

States include `data-sel`, `data-on`, `data-variant`, `data-size`, `data-tone`,
`data-open`, ARIA attributes and `disabled`. For example, change menu hover
without changing other hover fills:

```css title="theme.css"
.hs-menu .hs-mitem:not([data-disabled='true']):hover {
  background: var(--selection);
  color: var(--selection-ink);
}
```

Select public classes, not structural selectors such as `nth-child`. Use
tokens for colours and dimensions so the rule follows density and colourways.
Themeable properties live in class rules rather than inline styles.

## Cascade layers {#layers}

```css
@layer hs.base, hs.theme, hs.colourway, hs.guard;
```

| Layer          | Holds                                                             |
| -------------- | ----------------------------------------------------------------- |
| `hs.base`      | Hearthscale's built-in rules and the default tokens.              |
| `hs.theme`     | Your `theme.css`.                                                 |
| `hs.colourway` | The `light.css` or `dark.css` of the active colourway.            |
| `hs.guard`     | The rules that keep approval dialogs, grants and switches usable. |

Later layers win for normal declarations regardless of specificity. Hearthscale
wraps your CSS in its layer; do not add `@layer` yourself.

## What the guard layer protects {#guard}

The guard keeps confirmation dialogs, grant rows and switches visible and
operable by fixing display, visibility, opacity, position and pointer events.
Disabled switches remain noninteractive. Colours, type and shape remain themeable.

Keep approval cards readable and their buttons visible. The guard is not a
security sandbox; themes are trusted CSS the user installed.

## What the lint rejects {#lint}

| Rejected                                                                                                  | Why                                                                                                |
| --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `@import`, or a `url()` or a quoted string that starts with `http:`, `https:` or `//`, in any letter case | A theme loads nothing from the network.                                                            |
| `!important`, also with spaces or a comment after the `!`                                                 | It would override the colourway layer above the theme.                                             |
| An unmatched brace                                                                                        | A stray `}` would close the layer that holds your stylesheet, and lift the rest above every layer. |
| `--bg` or `--capt` in `light.css` or `dark.css` that is not a plain colour                                | The window's frame reads them before any stylesheet applies.                                       |

Validation reads comments too; forbidden syntax in comments is also rejected.
Braces inside strings or comments do not affect balancing. Relative and data
URLs pass unless they contain quoted remote addresses.

Rejected themes remain listed with the file, line and reason, but their
stylesheets do not apply. Fix and save. Check before publishing:

```sh
hearthscale pack path/to/soft-corners
```

Packaging and the Marketplace run the same CSS checks.

## Themes in app views {#views}

Packaged views receive the UI kit, theme, colourway and font on
`<html class="hs-shell hs-view" data-theme="dark">`, with live updates.
Unlayered app CSS wins over theme layers; fixed app values ignore tokens.

Server-hosted `ui://` views receive standard MCP Apps style variables instead
of the kit. Web pages are not themed. See [View appearance](/docs/developers/views#look).
