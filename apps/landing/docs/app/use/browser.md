---
title: Browse the web
description: Browse in a Hearthscale tab, let an agent research the web, and choose where web links open.
---

The **Browser** app lets you browse the web in Hearthscale tabs. An agent such as Ash can use the same browser to search, read pages and interact with them. Its steps appear in the conversation.

Install Browser from the [Marketplace](/docs/marketplace). Ash recommends it when you install Ash.

:::figure{caption="The Browser in a tile beside Ash: the toolbar, the address showing the site's name, and the page."}
![Hearthscale with an Ash conversation in the left tile and the Browser in the right tile, showing a web page about tomatoes under the Browser's toolbar with back, forward, reload, the site's name, the annotate button and the menu.](/docs/images/browser-light.jpg)
:::

## Open a page {#open}

Click the Browser's rail button to open it, or press **Ctrl+T** for a new page in the active tile. You can also enter an address in **Search or enter an address** in a [new tab](/docs/app/use/workspace#launcher), then press **Enter**. Addresses open directly; other text searches Google.

If an address doesn't exist or a site doesn't respond, the tab shows an error in place of the page. Choose **Try again** to reload it.

Links you click in a reply or in an app's screen open in a new Browser tab beside the conversation, if the Browser is your browser app ([Choose where web links open](#links)). A link in the [Terminal](/docs/app/use/coding#terminal) opens in your system browser.

## Use the toolbar and menu {#toolbar}

Use the buttons before the address to go back, go forward or reload the page. The back and forward buttons of your mouse work too.

By default, the address field shows only the site's name. Hover over it to see the site button on the left, which reports whether the connection is encrypted, and the arrow on the right, which opens an `https` page in your system browser. Click the address to view and edit the full URL. Press **Escape** to cancel.

The **⋯** menu has:

- **Find in page**, **Print…** and the zoom.
- **Show device toolbar**, which shows the page at the size of a phone, a tablet or a laptop.
- **Take a screenshot**, which saves a picture of the visible part of the page.
- **Passwords and autofill**, **Downloads**, **History** and **Browser settings**. Each one opens as a page in a new tab. **Clear browsing data** opens Browser settings.
- **Open in your browser** and **New tab**.

Page actions appear only while a page is open. A **Downloads** button appears in the toolbar after a page starts a download.

:::figure{caption="The Browser's menu."}
![The Browser's menu open over a web page, with Find in page, Print…, the zoom, Show device toolbar, Take a screenshot, Passwords and autofill, Downloads, History, Clear browsing data, Browser settings, Open in your browser and New tab.](/docs/images/browser-menu-light.jpg)
:::

If a page tries to open a new window, it opens as a new Browser tab in the same tile. A site cannot use your camera, microphone or location, show notifications or write to your clipboard.

## Add notes on a page for the agent {#annotate}

1. Click **Annotate for the agent**, the markup button in the toolbar.
2. Click part of the page and write a note. Each note gets a number.
3. Choose **Add to chat** to add the notes as [context](/docs/app/use/composer#app-context) above the composer. They go with your next message.

If **Add a screenshot to annotations** is on, the notes include a screenshot with the annotated parts marked.

## Browser settings {#settings}

Open **⋯ → Browser settings**:

| Setting                               | What it does                                                                                            |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| **Let the agent control the browser** | On by default. When off, every Browser tool refuses to run, so the agent must work without the browser. |
| **Offer to save passwords**           | Offers to save passwords when you submit a sign-in form.                                                |
| **Show full URLs**                    | Shows the whole address in the toolbar, not only the site's name.                                       |
| **Add a screenshot to annotations**   | Sends a screenshot with your notes.                                                                     |
| **Ask where to save each file**       | Asks where to save each download. When it is off, files go to your Downloads folder.                    |
| **Download history**                  | **Clear** empties the list of downloads.                                                                |
| **History**                           | **Clear** empties the browsing history.                                                                 |
| **Cookies and site data**             | **Clear** signs you out of sites and removes what they stored.                                          |
| **Cached files**                      | **Clear** removes the saved copies of pages and pictures that make them load faster.                    |
| **Dark web pages**                    | Uses a site's dark mode when available and darkens other pages.                                         |
| **Block ads**                         | On by default. Blocks ads and the requests that load them, with the EasyList filter list.               |

**Dark web pages** and **Block ads** appear only when Browser is your selected browser app. They apply only to its web pages, not to other apps or Hearthscale itself.

:::figure{caption="Browser settings opens in its own tab."}
![The Browser settings page in a Browser tab beside Ash, with the Downloads, Browsing data, Appearance and Ads sections, the switches Dark web pages and Block ads among them.](/docs/images/browser-settings-light.jpg)
:::

## Save and fill passwords {#passwords}

When you sign in on a site, the Browser offers to save the password, with **Save** and **Not now**. Passwords are stored in your operating system's keychain, not in an app file.

The Browser fills saved passwords only on the same site, after you click a sign-in field or focus it with **Tab**. A page cannot trigger autofill on its own.

**Passwords and autofill** lists the sites and accounts, each with **Remove**. **Import** reads a passwords export file (CSV) from another browser.

When an agent reads a page, the values of password fields are hidden. The keychain gives no saved password to an agent.

## Choose where web links open {#links}

In **Settings → General → Open web links in**, choose Browser, another installed browser app, or **System browser**. If exactly one installed browser app is enabled and can run on this computer, links open there unless you choose otherwise. Choosing **System browser** opens web links outside Hearthscale and disables **Ctrl+T**.

## Let an agent browse for you {#agent}

Give the agent a question and say what kind of evidence you need.

> Find the official documentation for this library's timeout option. Explain what it controls and include the source link.

The agent searches with Google unless you ask for another search engine. Its steps show in the transcript in plain words, such as "Search the web", "Go to a page" and "Click on the page".

The agent starts in a hidden, muted tab. Ask to see the page, and its **Show the page** step opens that tab beside the conversation in its current state. A tab controlled by an agent has a dot in the tab strip with the tooltip **An agent is driving this tab**.

If you ask about a page already open in Browser, the agent can use that tab. Changes you make, such as filling in a field, appear the next time the agent reads the page.

At **Supervised**, a browser tool that reaches the web asks for permission unless you have already given it lasting permission. Choose **Allow once**, or **Always allow** followed by the tool's name under **More**. At **Auto**, actions that would need permission are reviewed automatically and run only if approved. Lasting permissions skip that review too. **Full access** runs these actions without asking or reviewing them. See [Permission levels](/docs/app/settings/permissions#level).

## Websites that need a sign-in {#sign-in}

The agent uses the same website sign-ins as your Browser tabs. It never types passwords or completes human verification checks for you.

When the agent detects a sign-in page or human verification check, it shows the tab with **The page needs you to sign in** or **The page needs a human**. Complete the step in the tab, then choose **Done** to let the agent continue. **Cancel** lets it continue with the page as it is.

Read every request for an action that changes something or sends data to a site.

## If browsing does not work {#if-browsing-is-unavailable}

- Check that the Browser is installed and enabled. If it cannot run, its page under **Settings → Apps** says why.
- The Browser needs an enforced [sandbox](/docs/app/settings/permissions#sandbox) to access the web. On Windows, set it up under **Settings → Permissions**.
- If the agent says the browser is turned off, switch on **Let the agent control the browser** in the Browser's settings.
