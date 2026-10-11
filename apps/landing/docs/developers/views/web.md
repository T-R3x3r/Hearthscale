---
title: Show web pages
description: Display websites, control them from views and tools, and register your app as a browser.
---

Your app can display its own website, a service it integrates with, or pages the user browses. Pages share your app's browser storage, including cookies and site data. Network access is limited to the hosts in `environment.network`.

There are two ways to show a page:

- A **`web` surface** is the page alone, filling its tab. Use it to bring a website into Hearthscale unchanged.
- A **view with a `web` slot** draws its own controls around the page, such as an address bar or a toolbar, and drives the page through the bridge.

Your app's tools can control either kind of page with [surface commands](/docs/developers/reference/surface).

## Show a website in a tab (`web` surface) {#a-web-surface}

```json title="app.json"
"environment": { "kind": "process", "network": ["excalidraw.com", "*.excalidraw.com"] },
"surfaces": [
  { "id": "board", "kind": "web", "title": "Board", "entry": "https://excalidraw.com/", "placements": ["rail", "tab"] }
]
```

Set `entry` to an `https:` URL, or an `http:` URL on the local computer, and include its host in `environment.network`. The page opens at its last URL, or at `entry` if none is saved.

A web surface with a `tab` placement uses the page's title and icon for its tab. This doesn't apply to the app's rail tab. Web surfaces support `rail` and `tab` placements, but not `inline` or `modal`.

### Set a site's local storage {#storage}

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

Use `storage` to set a site's local storage values, such as its theme. Hearthscale writes the keys on the origin of `entry` before page scripts run on each load. Values must be strings. Keys you leave out retain the values written by the page.

Pages receive the window's colour scheme through `prefers-color-scheme`. A site that follows the system theme therefore follows the window's light or dark scheme, including when the user changes it.

## Show a web page in a view {#a-view-with-a-web-page}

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

A view that fills a tab can host a web page. Hearthscale displays it over the view's `web` slot.

`hearthscale/web/page` tells your view the page's address, title, icon, whether it is loading, whether it can go back or forward, and its zoom. The notification arrives when the view starts, whenever you update the slot list, and whenever the page state changes. The page's title and icon also update your tab. Without a `web` slot, the page stays loaded but hidden.

To display a menu or another element over the page, move the page below your view with `hearthscale/web/cover` (`{ covered: true }`). The page remains visible through transparent areas of your view, but receives no pointer events until you uncover it.

| Method                                                                              | What it does                                                                                                                                                                 |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hearthscale/web/navigate`                                                          | Loads an `https:` or `http:` address. Hearthscale refuses a host the app does not declare before the request leaves the computer.                                            |
| `hearthscale/web/go`                                                                | `{ to }`: `back`, `forward`, `reload` or `stop`.                                                                                                                             |
| `hearthscale/web/find`                                                              | Finds text in the page. `next: true` finds the next match, and `forward: false` searches backwards. The matches arrive as `hearthscale/web/found`. Empty text ends the find. |
| `hearthscale/web/zoom`                                                              | Sets the zoom factor, from 0.25 to 5. A value outside that range is clamped.                                                                                                 |
| `hearthscale/web/capture`                                                           | Returns a screenshot of the visible page as a base64 PNG.                                                                                                                    |
| `hearthscale/web/cover`                                                             | Puts the page under the view, or back over its slot.                                                                                                                         |
| `hearthscale/web/device`                                                            | Emulates a phone or tablet screen (`mobile: false` uses a desktop viewport). Pass `null` to use the slot's size.                                                             |
| `hearthscale/web/inspect`                                                           | Returns the element of the page at a point of the slot.                                                                                                                      |
| `hearthscale/web/open-tab`                                                          | Opens a new tab of your view's surface after this one, with its page on `url` and its view starting from `state`. Needs a click.                                             |
| `hearthscale/web/print`                                                             | Opens the system's print dialog for the page. Needs a click.                                                                                                                 |
| `hearthscale/web/clear`                                                             | Clears the cookies and site storage (`cookies`), or the cached files (`cache`), of the app's pages. Needs a click.                                                           |
| `hearthscale/web/downloads`, `hearthscale/web/download`                             | Whether a download asks where to save it; opens, shows or cancels one. The second needs a click.                                                                             |
| `hearthscale/web/passwords`, `password-save`, `password-remove`, `passwords-import` | The passwords the system's keychain keeps for the app's pages. All but the first need a click.                                                                               |

See [the view bridge](/docs/developers/reference/bridge#web) for each method's parameters. Some limits:

- If the emulated device is larger than the slot, Hearthscale scales it down to fit. Width, height and scale must all be greater than zero.
- `open-tab` fails with `"<id>" is not placed in a tab` if the surface has no `tab` placement, and with `<app name> does not declare the host of "<url>"` for an undeclared host. Serialized `state` is limited to 65,536 UTF-16 code units.

### When the page loads {#page-loads}

The page loads when it has a URL. Your view can supply one, or your app's tools can navigate with a [surface command](/docs/developers/reference/surface). A tab can also open with an address: from `open-tab` with a `url`, from a web link, from a link the page opens in a new window, or with the address it kept through a restart. Until then, a call that needs the page fails with `the tab has loaded no page`.

A view under a tool result, a result's view moved into a tab, a view in a modal, and a view in a quick action's tab have no page. Their calls fail with `only a view that fills a tab has a web page`.

### Links, downloads and passwords {#links-downloads-passwords}

If the view's page opens a link in a new window, Hearthscale opens a new tab of the same surface on the link's address. This works if the surface is placed in a `tab` and the app declares the link's host.

A download goes to the system's downloads folder, or asks where to save it while your view has asked for that. Every view tab of the app gets `hearthscale/web/download`.

The password-management API never returns password values to a view, backend or agent:

- When a page sends a password with a sign-in form, your view gets `hearthscale/web/password` and may offer to keep it. `password-save` keeps it, on a click.
- Your view gets no offer when the keychain already holds that password. An offer expires after 10 minutes. After that, `password-save` fails with `no such password is waiting`.
- Hearthscale fills a sign-in form with a kept password only for the page's own origin, and only when the user clicks one of the form's fields or moves into one with Tab.

## Network and device access {#the-network-and-the-devices}

Hearthscale checks every request of an app's page, the top document included. The page reaches `http:`, `https:`, `ws:` and `wss:` addresses only on the hosts of `environment.network`. `*` alone covers every host, which a browser needs.

A page gets exactly the devices the manifest's `permissions` declare, such as the camera or the microphone. The browser shows no prompt for them, because the user accepted them on the enable card.

## Build a browser {#browser}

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

Your app appears as a browser choice when it is enabled, available, and has a view surface with a `tab` placement that opens `https:`, `http:` or both.

The user picks the browser with **Open web links in** under **Settings → General**, which also offers **System browser**. If the user picked no app, or the picked app no longer qualifies, and exactly one app qualifies, that app is the browser.

Web links from replies and from views then open in a new tab of the browser, as the address of the tab's page. A link from the browser app's own view opens in the system's browser.

Only the user's browser may read and set the two browser settings Hearthscale keeps for its pages:

- Ad blocking, with `hearthscale/web/ad-blocking` and `set-ad-blocking`.
- Dark pages, with `hearthscale/web/dark-pages` and `set-dark-pages`.

For other apps, the read methods return `{ enabled: null }` and the setters make no changes.

## Persistence {#what-lasts}

A tab saves its page's URL and reloads it after a restart. Cookies and site data persist in the app's browser storage, including after app removal, until the user deletes the app's remaining data. Navigation history, find state, page cover and device emulation do not persist.
