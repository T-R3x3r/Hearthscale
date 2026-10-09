---
title: Tiles, tabs and the rail
description: Open apps from the rail, put up to four tiles side by side, and move tabs between them.
---

Hearthscale's window has two parts. The **rail** on the left holds a button for each of your apps. The **workspace** beside it holds one to four **tiles**, and each tile shows tabs: a conversation, an app's screen, a web page, or a page such as Settings.

:::figure{caption="Four tiles: Ash, the Browser, Files and Terminal. Each tile has its own lane, with its tabs and buttons, above its panel."}
![The Hearthscale window with the rail on the left and four tiles: an Ash conversation, a web page about tomatoes in the Browser, the Files app showing a garden plan, and the Terminal app with the output of git status.](/docs/images/tiles-light.jpg)
:::

## The rail {#rail}

The rail lists every enabled app that has a button of its own. Click a button to open the app: its tab comes to the front where it is already open, and otherwise it opens in the tile you work in. Drag a button up or down to change the order; **Escape** cancels the drag.

Right-click an app's button for its menu. It lists the app's quick actions, if it has any, and **App settings**, which opens the app's page in Settings. A quick action runs at once, as if you had pressed it in the app, and a result it shows opens as a tab.

At the foot of the rail:

- The **system button**, with two arrows. Press it and its buttons unfold above it: **Server** opens the Hearthscale Server window, **Help and docs** opens this documentation, **Account** opens your [account](/docs/app/start/account), and **Settings** opens [Settings](/docs/app/settings), or closes it when it is in front. When a newer version is found, an **Update** button joins them at the top ([Updates](/docs/app/settings#updates)). Press the button again, press **Escape** or click elsewhere to fold them away.
- **Marketplace**, the last button, opens the [Marketplace](/docs/marketplace) as a tab.

:::figure{caption="The system button's buttons, unfolded: Server, Help and docs, Account and Settings."}
![The lower part of the rail with the buttons unfolded above the system button: Server, Help and docs with its tip, Account and Settings, and Marketplace below.](/docs/images/ladder-light.jpg)
:::

## Tiles and their lanes {#tiles}

Each tile has a **lane** on top of its panel. The lane holds only the tile's own controls: its tabs, the **+** for a new tab, and at the right **Maximize** (with two or more tiles), **Split** and **More**, the tile menu. Below the lane, the app in the tab draws its own screens: Ash's sidebar, for example, is part of Ash. The conversation, its composer and its requests are the ones Hearthscale draws for every app ([Apps](/docs/app/use/apps)). The lanes along the top of the window are also its title bar: drag their empty part to move the window.

The tile you clicked last is the one you work in. A page you open, a new tab and the keyboard shortcuts act on it.

## Tabs {#tabs}

With one tab, the lane shows a breadcrumb: the app's name and the tab's title, such as "Ash / Dinner from what's in the fridge". The **+** beside it opens a [new tab](#launcher), and from the second tab on the lane shows the tabs as a strip. Point at a tab in the strip to see a small picture of it.

- Click a tab to bring it to the front, and its **×** to close it. **Ctrl+W** closes the tab in front. When a tile's last tab closes, the tile closes too; the window's only tile shows a new tab instead.
- Double-click the title of a conversation's tab or an app's tab to rename it, then press **Enter** to keep the name or **Escape** to keep the old one. Renaming a conversation's tab renames the conversation. Settings, Help and the other pages keep their names.
- Drag a tab to another place in the strip, or onto another tile to move it there. While fewer than four tiles are open, drop it near the edge of a tile to open it in a new tile on that side. **Escape** cancels a drag.
- A tab an agent works in shows a dot in the strip, "An agent is driving this tab".

When the strip runs out of room, the titles shorten, then only the marks show, and then the strip scrolls.

## A new tab {#launcher}

A new tab offers what it can become:

- **Search or enter an address** opens a web page in your [browser app](/docs/app/use/browser), or searches Google for any other words.
- **New page** opens an empty page of your browser app.
- **More tools** lists the screens your apps can open in a tab, such as Files, Diff or Terminal: those of the app on screen first, then the rest under **From other apps**.

**New page** shows while a browser app is installed, and **More tools** while an app offers a screen for a tab. You can also click an app's button on the rail, or open Settings, while a new tab is in front: the new tab becomes that app or page. When the app or Settings is already open in a tile, its tab comes to the front instead. With no app on the rail, the new tab says "No apps yet" and offers **Marketplace**.

:::figure{caption="A new tab beside Ash: the address field, New page and the tools of your apps."}
![A new tab in the right tile with the field Search or enter an address, the New page row with Ctrl+T, and More tools open with Browser, Diff, Files and Terminal under From other apps.](/docs/images/launcher-light.jpg)
:::

## Split a tile {#split}

**Split** in the lane opens a new tile beside this one, on a new tab: to the right when the tile is wide enough, otherwise below. Then pick an app on the rail, or a tool under **More tools**, for the new tile. The tile menu splits in each direction: **Split right**, **Split left**, **Split up** and **Split down**. **Ctrl+\\** splits to the right.

A window shows at most four tiles, and nothing closes to make room. With four tiles, or in a tile too small to halve, Split opens the new tab in the tile that lies in that direction instead, or in this tile when there is none.

## The tile menu {#menu}

**More**, the last button of the lane, opens the tile menu:

| Item                                          | What it does                                                                      |
| --------------------------------------------- | --------------------------------------------------------------------------------- |
| Split right, Split left, Split up, Split down | Opens a new tile on that side, as [Split](#split) does.                           |
| Swap left, Swap right, Swap up, Swap down     | Changes places with the tile on that side. Shows only where a tile lies that way. |
| Maximize or Restore                           | Shows only with two or more tiles; see [Maximize](#maximize).                     |
| Rename tab                                    | Renames the tab in front, as a double-click on its title does.                    |
| Close tile                                    | Closes the tile and every tab in it.                                              |

A swap keeps each tile's tabs and the tab in front, and no page loads again.

:::figure{caption="The tile menu of the Browser's tile in a layout of four: the tiles to its left and below it can swap with it."}
![The tile menu open from the More button of the top-right tile, listing Split right, Split left, Split up, Split down, Swap left, Swap down, Maximize, Rename tab and Close tile.](/docs/images/tile-menu-light.jpg)
:::

## Maximize and restore {#maximize}

With two or more tiles, **Maximize** in the lane, or **Ctrl+Shift+M**, lets this tile fill the workspace. The tabs of every other tile join its strip, after its own tabs, and nothing closes or loads again. The button turns into **Restore**, which puts every tab back in its tile and every tile back in its place. A tab you opened while maximized stays in the maximized tile, and a tab you closed stays closed.

When you split a maximized tile, or open something beside it, such as an app, a web link or a changed file, Hearthscale starts a new layout: the maximized tile, with every tab it gathered, and the new tile beside it. The layout from before is gone, so there is no **Restore** after that.

:::figure{caption="A maximized tile: the tabs of the other tiles joined its strip, and Restore puts them back."}
![Ash's tile filling the workspace, with the tabs of the Browser, Files and Terminal in its strip after Ash's own, and the Restore button in its lane.](/docs/images/maximized-light.jpg)
:::

## Resize tiles {#resize}

The gap between two tiles is the handle: point at it until the pointer turns into the resize arrows, then drag. Double-click the gap to share the space evenly. With the keyboard, move to the gap with **Tab** and use the arrow keys. A tile never gets smaller than its least size.

## Settings, Help, the Marketplace and Account {#pages}

Settings, Help and docs, the Marketplace and Account open as tabs in the tile you work in, and each has one tab at most: opening it again brings its tab to the front. In a narrow tile, the column of Settings pages folds to their icons, and the documentation shows the page alone. Close the tab, or press **Ctrl+W**, when you are done.

**Help and docs** opens this documentation in a tab named after the page it shows, at the page about what is in front: the page of the Settings page you have open, or the Marketplace's page when the Marketplace is in front, and otherwise the start page. At the top right of a page, **Ask in** and an app's name, such as **Ask in Ash**, starts a new conversation in that app with the page ready in the composer, so you can ask about it. With more than one app that has an agent, **Ask in…** lists them.

## What Hearthscale keeps {#restart}

Your tiles, their tabs, the tab in front, the sizes and a maximized tile are all there again after a restart. So are the order of the rail, the folded Settings navigation, the address of each web page, and the drafts of the 100 conversations you wrote in last. A tab of an app you removed closes, and the tab of a conversation you archived or deleted turns into a new conversation.
