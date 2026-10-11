---
title: Tiles, tabs and the rail
description: Open apps from the rail, put up to four tiles side by side, and move tabs between them.
---

The Hearthscale window has two parts. The **rail** on the left has a button for each of your apps. The **workspace** beside it contains one to four **tiles**, each with tabs for a conversation, an app's screen, a web page, or a page such as Settings.

:::figure{caption="Four tiles: Ash, the Browser, Files and Terminal. Each tile has its own lane, with its tabs and buttons, above its panel."}
![The Hearthscale window with the rail on the left and four tiles: an Ash conversation, a web page about tomatoes in the Browser, the Files app showing a garden plan, and the Terminal app with the output of git status.](/docs/images/tiles-light.jpg)
:::

## Open an app from the rail {#rail}

The rail shows enabled apps that have a rail button. Click one to open the app in the active tile. If the app is already open, Hearthscale switches to its tab.

Drag a button up or down to change the order. **Escape** cancels the drag.

Right-click an app's button for its menu. The menu lists the app's quick actions, if it has any, and **App settings**, which opens the app's page in Settings. Quick actions run immediately, as if clicked inside the app. If an action returns a screen, it opens in a tab.

Two buttons sit at the bottom of the rail:

- **System**, marked with two arrows, expands a group of buttons above it. **Server** opens the Hearthscale Server window, **Help and docs** opens this documentation, and **Account** opens your [account](/docs/app/start/account). **Settings** opens [Settings](/docs/app/settings), or closes it when it is in front. When a newer version is found, an **Update** button shows at the top ([Updates](/docs/app/settings#updates)). To collapse the group, click **System** again, press **Escape** or click elsewhere.
- **Marketplace**, the last button, opens the [Marketplace](/docs/marketplace) as a tab.

:::figure{caption="The buttons above System, unfolded: Server, Help and docs, Account and Settings."}
![The lower part of the rail with the buttons unfolded above the system button: Server, Help and docs with its tip, Account and Settings, and Marketplace below.](/docs/images/ladder-light.jpg)
:::

## Tiles and their lanes {#tiles}

The bar above a tile's panel is called its **lane**. It contains the tile controls:

- the tabs, and **+** for a new tab;
- at the right, **Maximize** (with two or more tiles), **Split**, and **More**, which opens the tile menu.

Apps provide the screens below the lane, including controls such as Ash's sidebar. Hearthscale draws the conversation, composer and requests consistently across apps. See [Apps](/docs/app/use/apps).

The lanes along the top of the window are also its title bar. Drag their empty part to move the window.

The last tile you clicked is the **active tile**. New pages, new tabs and keyboard shortcuts use that tile.

## Close, rename and move tabs {#tabs}

With one tab, the lane shows a breadcrumb: the app's name and the tab's title, such as "Ash / Dinner from what's in the fridge". With two or more tabs, the lane shows a tab strip. Hover over a tab to preview it. Click **+** after the breadcrumb or tab strip to open a [new tab](#launcher).

- Click a tab to select it.
- Click **×** to close a tab. In a strip, **×** appears on the active tab and on the tab you hover over. With one tab, the **×** is at the end of the breadcrumb. **Ctrl+W** closes the tab in front, and **Delete** closes the tab that has the keyboard focus.
- When a tile's last tab closes, the tile closes too. In the only tile of the window, a new tab takes its place. A lone new tab in the last tile has no **×**.
- Double-click the title of a conversation's tab or an app's tab to rename it. Press **Enter** to keep the new name, or **Escape** to keep the old one. Renaming a conversation's tab renames the conversation. Settings, Help and other built-in pages cannot be renamed.
- Drag a tab to another place in the strip, or onto another tile to move it there. While fewer than four tiles are open, drop the tab near the edge of a tile to open it in a new tile on that side. **Escape** cancels a drag.
- A tab controlled by an agent shows a dot in the strip with the tooltip **An agent is driving this tab**.

As the strip fills, tab titles shorten, then only icons remain, and finally the strip scrolls.

## Open a new tab {#launcher}

A new tab offers these options:

- **Search or enter an address** opens a web page in your [browser app](/docs/app/use/browser). Words that are not an address search Google.
- **New page** opens an empty page of your browser app.
- **More tools** lists the screens your apps can open in a tab, such as Files, Diff or Terminal. The current app's screens appear first, followed by **From other apps**.

**New page** appears when a browser app is selected. **More tools** appears when an app offers a screen for a tab.

With a new tab selected, click an app's rail button or open Settings to use that tab for the app or page. If it is already open elsewhere, Hearthscale switches to the existing tab.

With no app on the rail, the new tab shows "No apps yet" and a **Marketplace** button.

:::figure{caption="A new tab beside Ash: the address field, New page and the tools of your apps."}
![A new tab in the right tile with the field Search or enter an address, the New page row with Ctrl+T, and More tools open with Browser, Diff, Files and Terminal under From other apps.](/docs/images/launcher-light.jpg)
:::

## Split a tile {#split}

Click **Split** in the lane to open a new tile with a new tab. It appears to the right if the current tile is wide enough, or below it otherwise. Choose an app on the rail or a tool under **More tools** for the new tile.

The tile menu splits in each direction: **Split right**, **Split left**, **Split up** and **Split down**. **Ctrl+\\** splits to the right.

A window can contain at most four tiles. Splitting never closes existing work to make room. With four tiles, or in a tile too small to halve, Split opens the new tab in the next tile in that direction. If no tile lies that way, the new tab opens in this tile.

## The tile menu {#menu}

**More**, the last button in the lane, opens the tile menu. The menu stays open as you move the pointer from the button into it.

| Item                                              | What it does                                                                         |
| ------------------------------------------------- | ------------------------------------------------------------------------------------ |
| **Split right, Split left, Split up, Split down** | Opens a new tile on that side, as [Split](#split) does.                              |
| **Swap left, Swap right, Swap up, Swap down**     | Changes places with the tile on that side. Shows only when a tile lies on that side. |
| **Maximize or Restore**                           | Maximizes a tile or restores the earlier layout. See [Maximize](#maximize).          |
| **Rename tab**                                    | Renames the tab in front, as a double-click on its title does.                       |
| **Close tile**                                    | Closes the tile and every tab in it.                                                 |

Swapping preserves each tile's tabs and active tab without reloading any pages.

:::figure{caption="The tile menu of the Browser's tile in a layout of four: the tiles to its left and below it can swap with it."}
![The tile menu open from the More button of the top-right tile, listing Split right, Split left, Split up, Split down, Swap left, Swap down, Maximize, Rename tab and Close tile.](/docs/images/tile-menu-light.jpg)
:::

## Maximize and restore {#maximize}

With two or more tiles, click **Maximize** in the lane or press **Ctrl+Shift+M** to fill the workspace with the active tile. Other tiles' tabs move to the end of its strip. Nothing closes or reloads.

The button changes to **Restore**. Click it to return the tabs and tiles to their original positions. Tabs opened while maximized stay in that tile; closed tabs stay closed.

If you split a maximized tile, or open something beside it, such as an app, a web link or a changed file, Hearthscale starts a new layout: the maximized tile, with every tab it gathered, and the new tile beside it. This replaces the earlier layout, so **Restore** is no longer available.

:::figure{caption="A maximized tile: the tabs of the other tiles joined its strip, and Restore puts them back."}
![Ash's tile filling the workspace, with the tabs of the Browser, Files and Terminal in its strip after Ash's own, and the Restore button in its lane.](/docs/images/maximized-light.jpg)
:::

## Resize tiles {#resize}

Hover over the gap between two tiles until the resize arrows appear, then drag to resize. Double-click the gap to share the space evenly. With the keyboard, move to the gap with **Tab** and use the arrow keys. A tile never gets smaller than its minimum size.

## Open Settings, Help, the Marketplace and Account {#pages}

Settings, Help and docs, the Marketplace and Account open as tabs in the tile you work in. Each has one tab at most: if it is already open, its tab comes to the front. In a narrow tile, the list of Settings pages folds to icons, and the documentation shows only the page. Close the tab, or press **Ctrl+W**, when you are done.

**Help and docs** opens this documentation at the page about what is in front:

- with a Settings page in front, the documentation of that Settings page;
- with the Marketplace in front, the Marketplace's page;
- otherwise, the start page.

The tab takes the name of the page it shows. At the top right of a page, **Ask in** and an app's name, such as **Ask in Ash**, starts a new conversation in that app with the page ready in the composer, so you can ask about it. With more than one app that has an agent, **Ask in…** lists them.

## What stays after a restart {#restart}

Hearthscale restores the following after a restart:

- your tiles, their tabs, the tab in front, the tile sizes and a maximized tile;
- the order of the rail and the folded Settings list;
- the address of each web page;
- the drafts of the last 100 conversations you used.

A tab of an app you removed closes. The tab of a conversation you archived or deleted becomes a new conversation.
