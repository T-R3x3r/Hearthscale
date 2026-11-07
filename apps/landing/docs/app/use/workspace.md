---
title: Tiles, tabs and the rail
description: Open apps from the rail, put up to four tiles side by side, and move tabs between them.
---

The **rail** holds your apps. The **workspace** beside it holds one to four
**tiles**, each with tabs for conversations, app screens, web pages or Settings.

:::figure{caption="Four tiles: Ash, the Browser, Files and Terminal. Each tile has its own lane, with its tabs and buttons, above its panel."}
![The Hearthscale window with the rail on the left and four tiles: an Ash conversation, a web page about tomatoes in the Browser, the Files app showing a garden plan, and the Terminal app with the output of git status.](/docs/images/tiles-light.jpg)
:::

## Open an app from the rail {#rail}

Click an app to open it in the active tile, or switch to the app's existing tab.
Drag rail buttons to reorder them. Right-click one for quick actions and
**App settings**.

At the bottom, **System** opens the Server, Help and docs, Account and
Settings buttons. An **Update** button appears when an update is available.
The last button opens the **Marketplace**.

A dot beside **System** shows that something waits for you. A dot on
**Server** means a runtime has a newer build you have not seen, or the Server
is older than Hearthscale. Move the pointer onto **Server** to see which, and
choose it to open the Server, on the **Runtime** page for a newer build. See
[Runtimes](/docs/server/runtime).

:::figure{caption="The buttons above System, unfolded: Server, Help and docs, Account and Settings."}
![The lower part of the rail with the buttons unfolded above the system button: Server, Help and docs with its tip, Account and Settings, and Marketplace below.](/docs/images/ladder-light.jpg)
:::

## Tiles and their lanes {#tiles}

The bar above each tile is its **lane**. It holds tabs, **+**, **Maximize**,
**Split** and **More**. Drag an empty part of a top lane to move the window.

The last tile you clicked is active. New tabs and keyboard shortcuts use it.
Controls for an app's content, such as Ash's sidebar, belong inside the app.

## Close, rename and move tabs {#tabs}

One tab appears as a breadcrumb; several appear as a tab strip.

- Click a tab to select it, or **×** to close it. **Ctrl+W** closes the active
  tab; **Delete** closes the tab with keyboard focus.
- Double-click a conversation or app tab's title to rename it. **Enter**
  saves; **Escape** cancels. Renaming a conversation tab renames the conversation.
- Drag a tab to reorder it or move it to another tile. Drop it near a tile's
  edge to make a new tile, up to the four-tile limit. **Escape** cancels.

Closing a tile's last tab closes that tile. The window's last tile stays
open with a new tab. A dot marks a tab an agent is controlling.

## Open a new tab {#launcher}

Click **+** in the lane, then choose:

- **Search or enter an address** to browse or search Google.
- **New page** for an empty page in your selected browser app.
- **More tools** for screens offered by your apps, such as Files or Terminal.

You can also choose an app from the rail. If it is already open, Hearthscale
switches to its tab. With no apps installed, choose **Marketplace**.

:::figure{caption="A new tab beside Ash: the address field, New page and the tools of your apps."}
![A new tab in the right tile with the field Search or enter an address, the New page row with Ctrl+T, and More tools open with Browser, Diff, Files and Terminal under From other apps.](/docs/images/launcher-light.jpg)
:::

## Split a tile {#split}

Click **Split** to open a tile on the right, or below if the tile is too
narrow. Choose an app or tool for the new tile. `Ctrl+\` splits right.

The tile menu offers all four split directions. At four tiles, or when a
tile is too small to split, the new tab opens in the next tile in that
direction, or in the current tile if there is none. Existing work stays open.

## The tile menu {#menu}

Open **More** in the lane to split, swap with a neighbouring tile, maximize,
rename the active tab or close the tile and all its tabs. Swapping tiles
keeps their tabs without reloading pages.

:::figure{caption="The tile menu of the Browser's tile in a layout of four: the tiles to its left and below it can swap with it."}
![The tile menu open from the More button of the top-right tile, listing New tab, Split right, Split left, Split up, Split down, Swap left, Swap down, Maximize, Rename tab and Close tile.](/docs/images/tile-menu-light.jpg)
:::

## Maximize and restore {#maximize}

With multiple tiles open, click **Maximize** or press **Ctrl+Shift+M**. The
other tiles' tabs join the active tile without closing or reloading.

**Restore** puts the tiles back. Tabs opened while maximized stay in that
tile; closed tabs stay closed. Splitting or opening something beside a
maximized tile starts a new layout and removes the earlier restore point.

:::figure{caption="A maximized tile: the tabs of the other tiles joined its strip, and Restore puts them back."}
![Ash's tile filling the workspace, with the tabs of the Browser, Files and Terminal in its strip after Ash's own, and the Restore button in its lane.](/docs/images/maximized-light.jpg)
:::

## Resize tiles {#resize}

Drag the gap between tiles to resize them. Double-click it to share the space
evenly. With keyboard focus on the gap, use the arrow keys.

## Open Settings, Help, the Marketplace and Account {#pages}

These pages open as tabs. Each has at most one tab; opening it again switches
to that tab. **Ctrl+W** closes it.

**Help and docs** opens the guide for the active Settings page or Marketplace,
or the documentation start page otherwise. **Ask in Ash** at the top of a
page starts a conversation with that page attached. With multiple agent apps,
**Ask in…** lets you choose one.

## What stays after a restart {#restart}

Hearthscale restores the layout, tabs, tile sizes, maximized state, rail order,
web addresses, folded Settings list and the last 100 conversation drafts.
Removed apps' tabs close. Archived or deleted conversations' tabs become
new conversations.
