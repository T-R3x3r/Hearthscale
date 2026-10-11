---
title: Classes and layers
description: Style public hs-* classes, use cascade layers, and understand the guard layer and CSS validation rules.
---

Use public `hs-*` classes when tokens alone can't make the change you need. For example, a class rule can give a hovered menu item an accent background. These classes identify Hearthscale's components and provide a stable interface for themes.

## Public classes {#classes}

`packages/ui/CLASSES.md` in your checkout lists every public class, the component it identifies, and its `data-*` state attributes. The UI kit, `@hearthscale/app-ui`, ships the same list as `dist/CLASSES.md`. The classes come in families:

| Part of the window | Classes                                                                                                          |
| ------------------ | ---------------------------------------------------------------------------------------------------------------- |
| The frame          | `hs-shell`, `hs-rail`, `hs-rail-plate`, `hs-ladder`, `hs-workspace-tile`, `hs-lane`, `hs-lane-tab`, `hs-surface` |
| The chat           | `hs-transcript`, `hs-turn`, `hs-user-bubble`, `hs-md`, `hs-work-row`, `hs-composer`, `hs-ask`                    |
| Lists              | `hs-sessrow`, `hs-projrow` and `hs-plugrow`, the rows of a conversation list such as Ash's sidebar               |
| Menus and overlays | `hs-menu`, `hs-mitem`, `hs-tip`, `hs-confirm`, `hs-sheet-*`, `hs-modal`                                          |
| Controls           | `hs-button`, `hs-glassbtn`, `hs-chip`, `hs-tog`, `hs-select`, `hs-input`, `hs-url`, `hs-range`                   |
| Settings and Help  | `hs-settings-*`, `hs-setrow`, `hs-navrow`, `hs-docs-*`                                                           |
| States of any part | `hs-hovbox`, `hs-boxact`, `hs-boxsel`, and the text colours `hs-inktext`, `hs-inkmut`, `hs-inkdim`               |

Components expose their state through attributes:

- `data-sel="true"` on a selected item
- `data-on="true"` on a switch that is on
- `data-variant` and `data-size` on a button
- `data-tone` on a status
- `data-open` on the trigger of an open menu
- ARIA states such as `aria-pressed`, and the HTML `disabled` attribute

A selected row (`hs-boxsel`) and a selected menu item already use `--selection` and `--selection-ink`, so a token is enough to recolour them. A hovered menu item uses `--hov`. This rule from Cupertino fills it with the selection colour instead, without changing the hover colour elsewhere:

```css title="theme.css"
.hs-menu .hs-mitem:not([data-disabled='true']):hover {
  background: var(--selection);
  color: var(--selection-ink);
}
```

When you write a class rule:

- **Select a class, never the structure around it.** A selector such as `.hs-composer > div:nth-child(2)` breaks when the markup changes. A class name does not.
- **Read tokens in your rules.** Write `var(--r-ctl)` and `calc(var(--space) * 2)`, not `6px` and `8px`, so your rule follows the spacing unit and the user's colourway.
- **Check for breaking changes.** Renaming or removing a class is a breaking change. `CLASSES.md` lists each one under **Breaks**, with what replaces it.

Hearthscale puts every property a theme should reach in a class rule, never in an inline style, which a theme cannot override.

## Cascade layers {#layers}

Hearthscale's stylesheet declares four cascade layers, and applies them in this order:

```css
@layer hs.base, hs.theme, hs.colourway, hs.guard;
```

| Layer          | Holds                                                             |
| -------------- | ----------------------------------------------------------------- |
| `hs.base`      | Hearthscale's built-in rules and the default tokens.              |
| `hs.theme`     | Your `theme.css`.                                                 |
| `hs.colourway` | The `light.css` or `dark.css` of the active colourway.            |
| `hs.guard`     | The rules that keep approval dialogs, grants and switches usable. |

For normal declarations, later layers take precedence over earlier layers regardless of selector specificity:

- your plainest rule, `.hs-shell { --r: 8px; }`, beats a long selector in Hearthscale's built-in rules
- a colourway recolours your theme, and neither needs to know about the other
- the guard's declarations take precedence over theme and colourway rules

Hearthscale puts your stylesheet into its layer for you. Write plain rules, and do not add an `@layer`.

## What the guard layer protects {#guard}

The guard layer keeps these parts on screen and usable:

- the confirmation dialogs (`hs-confirm` and its parts)
- the grants in the access list (`hs-grantrow`)
- the switches (`hs-tog`)

The guard fixes their `display`, `visibility`, `opacity` and `position`. It also fixes `pointer-events` on the dialog container, box, footer and buttons, on grant rows, and on switches. Disabled switches keep `pointer-events: none`. You can style these components' colours, typography and shape.

You can also style the approval cards in a conversation (`hs-ask`). Keep their text readable and their buttons visible in every scheme: these cards are where the user decides what an app can do. The guard is not a sandbox. A theme contains CSS the user chose to install. Hearthscale trusts theme authors to keep approval requests clear and usable.

## What the lint rejects {#lint}

Hearthscale validates each stylesheet before applying it. It rejects the following:

| Rejected                                                                                                  | Why                                                                                                |
| --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `@import`, or a `url()` or a quoted string that starts with `http:`, `https:` or `//`, in any letter case | A theme loads nothing from the network.                                                            |
| `!important`, also with spaces or a comment after the `!`                                                 | It would override the colourway layer above the theme.                                             |
| An unmatched brace                                                                                        | A stray `}` would close the layer that holds your stylesheet, and lift the rest above every layer. |
| `--bg` or `--capt` in `light.css` or `dark.css` that is not a plain colour                                | The window's frame reads them before any stylesheet applies.                                       |

The lint reads the whole stylesheet as text, comments included, so a comment that names `@import` or `!important` is rejected too. A brace inside a string or a comment does not count. A relative `url()` and a `data:` URL pass, as long as the `data:` URL has no quoted `http:` address in it.

A folder with a rejected stylesheet stays in the Appearance list, with the file, the line and the reason on its tile. Hearthscale does not apply it until a save fixes it.

The Marketplace scan runs every check in this table on every stylesheet of every release. So does `hearthscale pack`, which needs no running Hearthscale. Run it on your folder before you publish. It prints each problem with its file and line, or writes the release zip next to the folder:

```sh
hearthscale pack path/to/soft-corners
```

## Themes in app views {#views}

Every view that an app packages loads the UI kit, with the same tokens and public classes. Its document is a theme root: `<html class="hs-shell hs-view" data-theme="dark">`. Hearthscale passes your `theme.css`, the active colourway and the active font into each of these views, in the same layers, and updates them when they change. So a rule on a public class reaches the same part inside the view, and a token you set reaches every rule of the app that reads it.

The theme has these limits:

- Rules that an app puts in a plain stylesheet are outside the layers, so they win over yours on the same element.
- Token changes do not affect fixed lengths and colours in an app's rules.
- A view that an MCP server serves as a `ui://` resource gets no kit. It reads the standard MCP Apps style variables, which Hearthscale fills from your tokens, as [Match Hearthscale's look](/docs/developers/views#look) describes.
- A web page that an app opens is not themed.
