---
title: Web pages
description: Show a website in a tab, drive it from your view and from your tools, and build a browser.
---

An app can show web pages: a site of its own, a service it works with, or every page the person browses. Each page runs on the app's own browser storage, with its own cookies and site data, and reaches only the hosts the app's `environment.network` declares.

There are two ways to show one:

- A **`web` surface** is the page alone, filling its tab. Use it to bring a website into Hearthscale as it is.
- A **view with a `web` slot** draws its own controls around the page, such as an address bar or a toolbar, and drives the page through the bridge.

Your app's tools drive the page in either case, with [surface commands](/docs/developers/reference/surface).

## A web surface

```json title="app.json"
"environment": { "kind": "process", "network": ["excalidraw.com", "*.excalidraw.com"] },
"surfaces": [
  { "id": "board", "kind": "web", "title": "Board", "entry": "https://excalidraw.com/", "placements": ["rail", "tab"] }
]
```

`entry` is an `https:` address, or `http:` on this computer, and `environment.network` must cover its host. The page opens on the address it showed last, else on `entry`. In a tab it names the tab with its own title and icon. A web surface takes the `rail` and `tab` placements, never `inline` or `modal`.

### A site's own settings {#storage}

Many sites keep a setting of their own in local storage, such as their theme. `storage` sets such keys on the origin of `entry` each time the page loads, before the page's own scripts run, so the setting is your app's:

```json title="app.json"
{
  "id": "board",
  "kind": "web",
  "title": "Board",
  "entry": "https://excalidraw.com/",
  "placements": ["rail", "tab"],
  "storage": { "excalidraw-theme": "system" }
}
```

Every page sees the window's scheme as the system's, through `prefers-color-scheme`, so a site whose theme follows the system follows the window, in dark and light looks and when the person changes the look. Values are text, and a key not named keeps what the page wrote.

## A view with a web page

A view that fills a tab has a web page of its tab. The page loads its first address when your view asks for one, and lies over your view's `web` slot:

```javascript
app.fallbackNotificationHandler = async ({ method, params }) => {
  if (method === 'hearthscale/web/page') showAddress(params.url, params.title, params.loading);
};
await app.connect(new PostMessageTransport(window.parent, window.parent));

await call('hearthscale/web/navigate', { url: 'https://example.com/' });

const bar = 48;
await call('hearthscale/ui/slots', {
  slots: [{ id: 'page', kind: 'web', insets: { left: 0, top: bar, right: 0, bottom: 0 } }],
});
```

`hearthscale/web/page` tells your view the page's address, title, icon, whether it loads, whether it can go back or forward, and its zoom: once when the view starts, at every report of your slots and at every change. The page also names your tab with its title and icon. A view with no `web` slot keeps its page loaded and hidden.

While your view shows a menu or a mark over the slot, lay the page under the view with `hearthscale/web/cover` (`{ covered: true }`): the page shows through where your view draws nothing, and takes no pointer, until you uncover it.

| Method                                                                              | What it does                                                                                                                                                        |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hearthscale/web/navigate`                                                          | Loads an `https:` or `http:` address. A host the app does not declare is refused before it leaves the computer.                                                     |
| `hearthscale/web/go`                                                                | `{ to }`: `back`, `forward`, `reload` or `stop`.                                                                                                                    |
| `hearthscale/web/find`                                                              | Finds text in the page, the next match with `next: true`, backwards with `forward: false`; the matches arrive as `hearthscale/web/found`. Empty text ends the find. |
| `hearthscale/web/zoom`                                                              | Sets the zoom factor, from 0.25 to 5.                                                                                                                               |
| `hearthscale/web/capture`                                                           | A picture of the page as it shows, a PNG in base64.                                                                                                                 |
| `hearthscale/web/cover`                                                             | Lays the page under the view, or back over its slot.                                                                                                                |
| `hearthscale/web/device`                                                            | Draws the page as a phone's or a tablet's screen draws it, or at the slot's own size with `null`.                                                                   |
| `hearthscale/web/inspect`                                                           | The element of the page at a point of the slot.                                                                                                                     |
| `hearthscale/web/open-tab`                                                          | Opens a new tab of your view's surface, with its page on `url`, its view starting from `state`. Needs a click.                                                      |
| `hearthscale/web/print`                                                             | The system's print dialog for the page. Needs a click.                                                                                                              |
| `hearthscale/web/clear`                                                             | Clears the cookies, site storage or cached files of the app's pages. Needs a click.                                                                                 |
| `hearthscale/web/downloads`, `hearthscale/web/download`                             | Whether a download asks where to save it; opens, shows or cancels one. The second needs a click.                                                                    |
| `hearthscale/web/passwords`, `password-save`, `password-remove`, `passwords-import` | The passwords the system's keychain keeps for the app's pages. All but the first need a click.                                                                      |

The page loads only after your view, or a [surface command](/docs/developers/reference/surface) of your app's tools, asks for an address; until then, a call that needs the page fails with the words that the tab has loaded no page. A view under a tool result, in a modal or in a quick action's tab has no page. See [the view bridge](/docs/developers/reference/bridge#web) for each method's parameters.

A link the page opens in a new window opens a new tab of the same surface, on the link's address, when the surface is placed in a `tab` and the app declares the link's host. A download goes to the system's downloads folder, or asks where to save it while your view has asked for that, and every view tab of the app hears `hearthscale/web/download`.

No view, backend or agent reads a password. When a page sends a password with a sign-in form, your view hears `hearthscale/web/password` and may offer to keep it, which `password-save` does, on a click. Hearthscale fills a sign-in form with a kept password only for the page's own origin, and only when the person clicks one of the form's fields or moves into one with Tab.

## The network and the devices

Every request of an app's page is checked, the top document included: the page reaches `http:`, `https:`, `ws:` and `wss:` addresses only on the hosts of `environment.network`. `*` alone covers every host, which a browser needs. A page gets exactly the devices the manifest's `permissions` declare, such as the camera or the microphone, with no prompt of its own, because the person accepted them on the enable card.

## Build a browser {#browser}

An app whose view surface is placed in a tab and opens `https:` or `http:`, one of them or both, is a browser the person may pick:

```json title="app.json"
"environment": { "kind": "process", "network": ["*"] },
"surfaces": [
  {
    "id": "browser",
    "kind": "view",
    "title": "Browser",
    "entry": "views/browser.js",
    "placements": ["rail", "tab"],
    "opens": ["https:", "http:"]
  }
]
```

The person picks it under **Settings → General**, in **Open web links in**; with one such app and no pick, that app is the browser. Web links from replies and from views then open in a new tab of it, each as the address of the tab's page. Only the person's browser may read and set the two browser settings Hearthscale keeps for its pages: ad blocking, with `hearthscale/web/ad-blocking` and `set-ad-blocking`, and dark pages, with `hearthscale/web/dark-pages` and `set-dark-pages`. For any other app the two readers answer `null`, and the two setters change nothing.

## What lasts

A tab keeps its page's address through a restart and loads it again, and the app's cookies and site storage last on its own storage, through the app's removal, until the person deletes what the app left behind. The page's history, a find, the cover and a device's screen do not.
