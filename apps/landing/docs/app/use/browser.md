---
title: Browse the web
description: Browse in a tab of your own, let an agent research the web, and choose where web links open.
---

The **Browser** app is a web browser in Hearthscale's tabs. You browse in it yourself, and an app's agent, such as Ash, uses the same browser to search the web, read pages and act on them in front of you. Install it from the [Marketplace](/docs/marketplace); Ash recommends it when you install Ash.

:::figure{caption="The Browser in a tile beside Ash: the toolbar, the address resting as the site's name, and the page."}
![Hearthscale with an Ash conversation in the left tile and the Browser in the right tile, showing a web page about tomatoes under the Browser's toolbar with back, forward, reload, the site's name, the annotate button and the menu.](/docs/images/browser-light.jpg)
:::

## Open a page {#open}

Click the Browser's button on the rail, or press **Ctrl+T** for a new page in the tile you work in. In a [new tab](/docs/app/use/workspace#launcher), type an address in **Search or enter an address** and press **Enter**: an address opens as you typed it, and any other words search Google.

When a page does not load, because the address does not exist or the site does not answer, the tab says so in place of the page, with **Try again**.

Links you click in a reply or in an app's screen open in a new Browser tab beside the conversation, as long as the Browser is your browser app ([Choose where web links open](#links)). A link in the [Terminal](/docs/app/use/coding#terminal) opens in your system's browser.

## The toolbar {#toolbar}

The buttons before the address go back, forward and reload; the back and forward buttons of your mouse work too. The address rests as the site's name. Point at it for the site button on its left, which says whether the connection is encrypted, and the arrow on its right, which opens an `https` page in your own browser. Click the address to see and edit it whole; **Escape** puts it back.

The **⋯** menu holds:

- **Find in page**, **Print…** and the zoom.
- **Show device toolbar**, which draws the page at the size of a phone, a tablet or a laptop, and **Take a screenshot**, which saves a picture of the visible page.
- **Passwords and autofill**, **Downloads**, **History** and **Browser settings**, each of which opens as a page in a new tab. **Clear browsing data** opens Browser settings.
- **Open in your browser** and **New tab**.

The items that act on a page show while a page is open. After a page starts a download, a **Downloads** button joins the toolbar.

:::figure{caption="The Browser's menu."}
![The Browser's menu open over a web page, with Find in page, Print…, the zoom, Show device toolbar, Take a screenshot, Passwords and autofill, Downloads, History, Clear browsing data, Browser settings, Open in your browser and New tab.](/docs/images/browser-menu-light.jpg)
:::

A page that tries to open a new window opens as a new Browser tab in the same tile. A site cannot use your camera, microphone or location, show notifications or write to your clipboard.

## Show an agent what you mean {#annotate}

Press **Annotate for the agent**, the markup button in the toolbar, then click any part of the page and write a note about it. Each note gets a number. **Add to chat** puts your notes, and a screenshot with the noted parts marked, above the composer as [context](/docs/app/use/composer#app-context), and they go with your next message.

## Browser settings {#settings}

Open **⋯ → Browser settings**:

| Setting                           | What it does                                                                                       |
| --------------------------------- | -------------------------------------------------------------------------------------------------- |
| Let the agent control the browser | On by default. Off, every tool the Browser gives agents refuses, and the agent answers without it. |
| Offer to save passwords           | Offers to keep the password of a sign-in form you send.                                            |
| Show full URLs                    | Shows the whole address in the toolbar, not only the site's name.                                  |
| Add a screenshot to annotations   | Sends a screenshot with your notes.                                                                |
| Ask where to save each file       | Asks where to save each download; otherwise files go to your Downloads folder.                     |
| Download history                  | **Clear** empties the list of downloads.                                                           |
| History                           | **Clear** empties the browsing history.                                                            |
| Cookies and site data             | **Clear** signs you out of sites and removes what they stored.                                     |
| Cached files                      | **Clear** removes the copies of pages and pictures kept to load them faster.                       |
| Dark web pages                    | Draws web pages dark. A site that has its own dark look uses it; other pages are darkened.         |
| Block ads                         | On by default. Blocks ads and the requests that load them, with the EasyList filter list.          |

**Dark web pages** and **Block ads** show only while the Browser is your browser app, and they act only on its pages: your other apps and Hearthscale itself keep their look.

:::figure{caption="Browser settings opens in a tab of its own."}
![The Browser settings page in a Browser tab beside Ash, with the Downloads, Browsing data, Appearance and Ads sections, the switches Dark web pages and Block ads among them.](/docs/images/browser-settings-light.jpg)
:::

## Passwords {#passwords}

When you sign in on a site, the Browser offers to save the password: **Save** or **Not now**. A saved password goes to your operating system's keychain, never to a file. It fills the sign-in form of that same site when you click into the form's field or move there with **Tab**, never on a page's own move. **Passwords and autofill** lists the sites and accounts with **Remove**, and **Import** reads a passwords export file (CSV) from another browser. The page reading an agent gets hides the values of password fields, and the keychain gives no saved password to an agent.

## Choose where web links open {#links}

Open **Settings → General** and choose under **Open web links in**: the Browser, another browser app you installed, or your **System browser**. With one browser app installed and no choice made, links open there. With the system browser, web links leave Hearthscale, and **Ctrl+T** does nothing.

## Browse with an agent {#agent}

Give the agent a question and the kind of evidence you need.

> Find the official documentation for this library's timeout option. Explain what it controls and include the source link.

The agent searches with Google unless you ask for another search engine. Its steps show in the transcript in plain words, such as "Search the web", "Go to a page" and "Click on the page". It reads pages in a tab you do not see, with the sound off, until you ask to see the page: then **Show the page** puts that tab beside the conversation, exactly as the agent left it. A tab an agent drives shows a dot, "An agent is driving this tab", so a page never changes without a sign.

When you ask about a page you have open in the Browser, the agent can take that tab and work in it from then on. What you do there, such as filling in a field, is what the agent reads next.

At **Supervised**, a browser tool that reaches the web asks you before it runs: **Allow once**, or **Always allow** that tool under **More**. At **Auto** nothing asks, and each of those steps is reviewed first. At **Full access** nothing asks and nothing is reviewed ([Permission levels](/docs/app/settings/permissions#level)).

## Signed-in websites {#sign-in}

The agent browses as you: it uses the sign-ins of your Browser tabs. It never types a password and never solves a check for you. When a page asks you to sign in, or looks like a check only a person can pass, the agent shows you the tab with a request, "The page needs you to sign in" or "The page needs a human". Sign in or solve the check in the tab yourself, then press **Done**, and the agent goes on. **Cancel** lets it go on with the page as it is.

Read any request for an action that changes something or sends data to a site.

## If browsing is unavailable

Check that the Browser is installed and enabled: its page under **Settings → Apps** says why when it cannot run. The Browser reaches the web only where the [fence](/docs/app/settings/permissions#sandbox) is enforced; on Windows, set it up under **Settings → Permissions**. If the agent says the browser is turned off, switch on **Let the agent control the browser** in the Browser's settings.
