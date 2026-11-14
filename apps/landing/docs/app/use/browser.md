---
title: Browse the web
description: Browse in a Hearthscale tab, let an agent research the web, and choose where web links open.
---

Install **Browser** from the [Marketplace](/docs/marketplace) to browse in
Hearthscale and let agents search, read and interact with pages.

:::figure{caption="The Browser in a tile beside Ash: the toolbar, the address showing the site's name, and the page."}
![Hearthscale with an Ash conversation in the left tile and the Browser in the right tile, showing a web page about tomatoes under the Browser's toolbar with back, forward, reload, the site's name, the annotate button and the menu.](/docs/images/browser-light.jpg)
:::

## Open a page {#open}

Click Browser on the rail or press **Ctrl+T**. Enter an address to open it,
or words to search Google. If a page fails, choose **Try again**.

Links from conversations and app screens use your selected browser app.
Terminal links open in your system browser.

## Use the toolbar and menu {#toolbar}

Use the back, forward and reload buttons to navigate. To edit the full URL,
click the address or press **Ctrl+L**. Hover over it for the connection
status and a button to open HTTPS pages in your system browser. **Ctrl+F**
finds in the page. Both keys work while the page has the keyboard.

The **⋯** menu contains page search, printing, zoom, a device-size preview,
screenshots, passwords, downloads, history and settings. Links that open a
new window open as tabs. A pop-up that sets its own size, such as a sign-in,
opens in a separate window that stays linked to the page that opened it and
closes with it. Sites cannot use the camera,
microphone, location, notifications or clipboard writing.

:::figure{caption="The Browser's menu."}
![The Browser's menu open over a web page, with Find in page, Print…, the zoom, Show device toolbar, Take a screenshot, Passwords and autofill, Downloads, History, Clear browsing data, Browser settings, Open in your browser and New tab.](/docs/images/browser-menu-light.jpg)
:::

## Add notes on a page for the agent {#annotate}

1. Click **Annotate for the agent** in the toolbar.
2. Click parts of the page and write notes.
3. Choose **Add to chat**. The notes accompany your next message as
   [context chips](/docs/app/use/composer#app-context).

**Add a screenshot to annotations** includes the marked-up page with the notes.

## Browser settings {#settings}

Open **⋯ → Browser settings** to control agent access, password saving, full
URLs, annotation screenshots and download locations. Under **Downloads**,
**Change** picks the folder your downloads go to, and **Use Downloads** goes
back to your system's Downloads folder. Turn off **Let the agent control the
browser** to disable all Browser tools.

You can clear download history, browsing history, cookies and site data, or
cached files separately. Clearing cookies and site data signs you out of sites.

When Browser is your selected browser app, **Dark web pages** and **Block ads**
apply to the pages in Browser. Ad blocking is on by default.

:::figure{caption="Browser settings opens in a separate tab."}
![The Browser settings page in a Browser tab beside Ash, with the Downloads, Browsing data, Appearance and Ads sections, the switches Dark web pages and Block ads among them.](/docs/images/browser-settings-light.jpg)
:::

## Save and fill passwords and contact details {#passwords}

Browser can save passwords in the operating system's keychain. It fills them
only on the same site after you click or focus a sign-in field; a page cannot
trigger autofill itself.

Use **Passwords and autofill** to remove entries or import a browser's CSV
export. Agents cannot retrieve saved passwords, and page reads hide password fields.

Under **Contact details** on the same page, enter your name, email, phone,
organization and address, then choose **Save**. They are kept in the keychain
too. Browser fills only fields that the page marks as one of these details.
When you click or Tab into such a field, Browser fills the empty marked
fields of that form that you can see. Sign-in forms, fields hidden from you
and forms inside a frame are left alone. **Remove** beside **All contact
details** forgets all of them.

## Choose where web links open {#links}

Choose **Settings → General → Open web links in**. Select a browser app or
**System browser**. With one available browser app and no explicit choice,
Hearthscale uses that app. Selecting System browser also disables **Ctrl+T**.

## Let an agent browse for you {#agent}

> Find the official documentation for this library's timeout option. Explain
> what it controls and include the source link.

The agent starts in a hidden, muted tab. Ask to see it to open the same page
beside the conversation. A dot marks tabs an agent controls. The agent can
also use an existing Browser tab when you ask about that page.

A search runs on Google in the agent's tab while you see that tab, and on
DuckDuckGo without a tab otherwise. To read pages quickly, the agent can
also fetch up to five at once without a tab. Such a read runs no page
scripts and uses none of your sign-ins. For a page that needs either, the
agent opens the page in its tab. The agent's clicks, typing and keys reach a page the way yours do.

Browser tools follow the app's
[permission level](/docs/app/settings/permissions#level). Their actions appear
in the transcript.

## Websites that need a sign-in {#sign-in}

Agents use the same website sign-ins as your tabs. When a page needs sign-in
or human verification, Hearthscale shows it for you. Complete the step, then
choose **Done**. **Cancel** continues with the page as it is.

## If browsing does not work {#if-browsing-is-unavailable}

- Check Browser is installed and enabled in **Settings → Apps**.
- Check the [sandbox](/docs/app/settings/permissions#sandbox) is enforced;
  Browser needs it for web access.
- Turn on **Let the agent control the browser** in Browser settings.
