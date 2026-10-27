---
title: Show web pages
description: Display websites, control them from views and tools, and register your app as a browser.
---

Show a website as a `web` surface, or put a `web` slot inside a view to add
your own controls. Both share the app's browser storage and declared network
hosts. Tools control them through [surface commands](/docs/developers/reference/surface).

## Show a website in a tab (`web` surface) {#a-web-surface}

```json title="app.json"
"environment": { "kind": "process", "network": ["excalidraw.com", "*.excalidraw.com"] },
"surfaces": [
  { "id": "board", "kind": "web", "title": "Board", "entry": "https://excalidraw.com/", "placements": ["rail", "tab"] }
]
```

`entry` accepts HTTPS, or HTTP on this computer. Declare its host in
`environment.network`. Pages restore their last URL, otherwise `entry`.
Web surfaces support only `rail` and `tab` placements. Ordinary tabs use
the page title and icon; rail tabs keep the app's identity.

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

`storage` writes string values on the entry's origin before scripts run on
each load. Omitted keys stay unchanged. Pages also receive the window's
`prefers-color-scheme` and its changes.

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

`hearthscale/web/page` reports URL, title, icon, loading state, back/forward
availability and zoom at startup, after slot updates and on changes. Page
titles and icons update the tab. Removing the web slot hides the page without
unloading it.

To draw a menu above it, call `hearthscale/ui/cover` with `{ covered: true }`.
The page remains visible through transparent areas but receives no pointer
events. See [Draw over a slot](/docs/developers/views/slots#cover).

The [web bridge reference](/docs/developers/reference/bridge#web) lists
navigation, search, zoom, capture, emulation, tabs, printing, keys,
downloads, password and contact methods. Device dimensions and scale must be positive; oversized
viewports scale to fit. `open-tab` requires a click, `tab` placement, a
declared host and state of at most 65,536 UTF-16 code units.

### When the page loads {#page-loads}

A page loads once it has a URL from navigation, a link, `open-tab` or restored
state. Before that, page methods fail with `the tab has loaded no page`.

Only views in their own rail or tab placement have pages. Result views,
moved results, quick-action views and modals do not.

### Links, popups and keys {#links-popups-keys}

Links targeting a new window open another tab of the same surface. This
requires `tab` placement and a declared host. A popup the page opens with a
size of its own, as a sign-in does, opens as a window that keeps the page as
its opener, on the same partition and network rules. Hearthscale builds that
window: of the page's window features only the width and height count, kept
on the screen, and the title names the site. A page has one popup at a time,
and the popup closes with it.

While the page has the keyboard, it receives every key except the shell's
bindings and the keys the app's views name with `hearthscale/web/keys`, such
as `Control+F` or `Meta+L`. A named key holds Control, Alt or Meta, or is a
function key: typing stays the page's. Each call replaces the list before. A
named key reaches the view of the page's tab as `hearthscale/web/key` instead.

### Downloads, passwords and contact details {#downloads-passwords-contacts}

Downloads go to the system downloads folder, or to a folder the user picks
through `set-downloads-folder` on a click, unless the view requested a save
picker. A picked folder that is gone asks where to save. All the app's view
tabs receive `hearthscale/web/download`.

Password APIs never return password values. A submitted sign-in form produces
`hearthscale/web/password` unless that password is already saved. The view
can offer `password-save` on a click; offers expire after ten minutes.
Autofill requires the same origin and a user click or Tab into a form field.

The view reads and keeps the user's contact details with `contact` and
`set-contact`, in the system keychain, at most 1,000 characters in all. A
click or Tab into a field whose `autocomplete` names a detail, in the page's
top frame and in a form with no password field, fills that form's empty
fields that name one and that the user can see.

## Network and device access {#the-network-and-the-devices}

Every HTTP, HTTPS, WebSocket and top-level request must match
`environment.network`. `*` declares general web access. Devices follow the
manifest's `permissions`, accepted when enabling the app; pages show no
additional device prompt.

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

An enabled, available view surface with `tab` placement and `https:` or
`http:` in `opens` becomes a browser choice under **Settings → General →
Open web links in**. With no available selection, a single eligible app is
chosen; otherwise links use the system browser.

Links from replies and other views open browser tabs. Links from the browser's
own view use the system browser.

Only the selected browser can read or change ad blocking and dark pages with
`hearthscale/web/ad-blocking`, `set-ad-blocking`, `dark-pages` and
`set-dark-pages`. Other apps read `{ enabled: null }`; their setters do nothing.

## Persistence {#what-lasts}

URLs, cookies and site data persist. Site data also survives app removal
until the user deletes retained data. Navigation history, find state, page
cover and device emulation do not persist.
