---
title: Classes and layers
description: Select Hearthscale's public hs-* classes, know which cascade layer wins, and keep a theme within what the lint and the guard allow.
---

Tokens change what every part reads. When a part needs a change that no token reaches, such as a menu item that fills with the accent under the pointer, select its class. Every part of Hearthscale carries a public class whose name starts with `hs-`, and these names are a stable interface for themes.

## The public classes {#classes}

Your checkout lists every public class in `packages/ui/CLASSES.md`, with what it marks and the `data-*` attributes that carry its states. The UI kit, `@hearthscale/app-ui`, ships the same list as `dist/CLASSES.md`. The classes come in families:

| Part of the window | Classes                                                                                                          |
| ------------------ | ---------------------------------------------------------------------------------------------------------------- |
| The frame          | `hs-shell`, `hs-rail`, `hs-rail-plate`, `hs-ladder`, `hs-workspace-tile`, `hs-lane`, `hs-lane-tab`, `hs-surface` |
| The chat           | `hs-transcript`, `hs-turn`, `hs-user-bubble`, `hs-md`, `hs-work-row`, `hs-composer`, `hs-ask`                    |
| Lists              | `hs-sessrow`, `hs-projrow` and `hs-plugrow`, the rows of a conversation list such as Ash's sidebar               |
| Menus and overlays | `hs-menu`, `hs-mitem`, `hs-tip`, `hs-confirm`, `hs-sheet-*`, `hs-modal`                                          |
| Controls           | `hs-button`, `hs-glassbtn`, `hs-chip`, `hs-tog`, `hs-select`, `hs-input`, `hs-url`, `hs-range`                   |
| Settings and Help  | `hs-settings-*`, `hs-setrow`, `hs-navrow`, `hs-docs-*`                                                           |
| States of any part | `hs-hovbox`, `hs-boxact`, `hs-boxsel`, and the inks `hs-inktext`, `hs-inkmut`, `hs-inkdim`                       |

States are attributes, not classes: `data-sel="true"` on a selected item, `data-on="true"` on a switch that is on, `data-variant` and `data-size` on a button, `data-tone` on a status, `data-open` on an open menu's trigger, and ARIA states such as `aria-pressed` and `disabled`. A selected row (`hs-boxsel`) and a selected menu item already take `--selection` and `--selection-ink`, so a token is enough to recolour them. A hovered menu item takes `--hov`; this rule from Cupertino fills it with the selection instead, which no token does:

```css title="theme.css"
.hs-menu .hs-mitem:not([data-disabled='true']):hover {
  background: var(--selection);
  color: var(--selection-ink);
}
```

Keep these rules to what you cannot do with a token:

- **Select a class, never the structure around it.** A selector such as `.hs-composer > div:nth-child(2)` breaks the day the markup changes; a class name does not.
- **Read tokens in your rules.** Write `var(--r-ctl)` and `calc(var(--space) * 2)` rather than `6px` and `8px`, so your rule follows the person's density and colourway.
- **Expect the list to change only on purpose.** A class that is renamed or removed is a break, and `CLASSES.md` lists each one under **Breaks** with what replaces it.

Hearthscale puts every property a theme should reach in a class rule, never in an inline style, which no style sheet can override.

## The cascade layers {#layers}

Hearthscale's style sheet declares four cascade layers, and applies them in this order:

```css
@layer hs.base, hs.theme, hs.colourway, hs.guard;
```

| Layer          | Holds                                                |
| -------------- | ---------------------------------------------------- |
| `hs.base`      | Hearthscale's own rules and the default tokens.      |
| `hs.theme`     | Your `theme.css`.                                    |
| `hs.colourway` | The `light.css` or `dark.css` of the worn colourway. |
| `hs.guard`     | The rules that keep approval surfaces usable.        |

A later layer wins whatever the selectors say. So your plainest rule, `.hs-shell { --r: 8px; }`, beats a long selector of Hearthscale's own; a colourway recolours your theme without either knowing the other; and nothing beats the guard. Hearthscale puts your sheet into its layer for you: write plain rules, with no `@layer` of your own.

## Approval surfaces and the guard {#guard}

The guard layer keeps the confirmation dialogs (`hs-confirm` and its parts), the access list's grants (`hs-grantrow`) and the switches (`hs-tog`) on screen and usable: a theme cannot change their `display`, `visibility`, `opacity`, `pointer-events` or `position`. Their colours, type and shape are yours to style.

The approval cards in a conversation (`hs-ask`) are yours to style too. Keep what they say readable and their buttons visible in every scheme: a person decides from them what an app may do. The guard is not a sandbox. A theme is code that the person chose to install, and it is trusted to keep every approval honest.

## What the lint refuses {#lint}

Hearthscale reads each sheet before it wears it and refuses one that holds any of these:

| Refused                                                                                            | Why                                                                                          |
| -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `@import`, or a `url()` or a quoted string that starts with `http:`, `https:` or `//`, in any case | A theme reads nothing off the network.                                                       |
| `!important`, also with spaces or a comment after the `!`                                          | It would outrank the colourway layer above the theme.                                        |
| A brace that does not balance                                                                      | A stray `}` would close the layer your sheet is put in, and lift the rest above every layer. |
| `--bg` or `--capt` in `light.css` or `dark.css` that is not a plain colour                         | The window's frame reads them before any style sheet applies.                                |

The lint reads the whole sheet as text, comments included, so a comment that names `@import` or `!important` is refused too. A brace inside a string or a comment does not count as one. A relative `url()` and a `data:` URL pass, as long as no quoted `http:` address sits inside the `data:` URL.

A folder with a refused sheet stays listed in Appearance, with the file, the line and the reason on its tile, and Hearthscale does not wear it until a save fixes it.

The Marketplace's scan runs the first three checks of this table on every sheet of every release. So does `hearthscale pack`, which needs no running Hearthscale: run it on your folder before you publish, and it prints each problem with its file and line, or writes the release zip beside the folder.

```sh
hearthscale pack path/to/soft-corners
```

## Apps wear the theme {#views}

Every view that an app packages loads the UI kit, with the same tokens and public classes, and its document is a theme root: `<html class="hs-shell hs-view" data-theme="dark">`. Hearthscale passes your `theme.css`, the worn colourway and the worn font into each such view, in the same layers, and updates them as they change. A rule on a public class therefore reaches the same part inside the view, and a token you set reaches every rule of the app that reads it.

An app's own rules sit outside the layers when they come in a plain style sheet, so they win over yours on the same element, and rules that an app writes with fixed lengths and colours are not yours to reach. A view that an MCP server serves as a `ui://` resource gets no kit: it reads the standard MCP Apps style variables that Hearthscale fills from your tokens, as [Wear the host's look](/docs/developers/views#look) describes. A web page that an app opens keeps its own look.
