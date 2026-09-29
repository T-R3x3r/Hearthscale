---
title: Build a page
description: Draw the app's own main view and panels in its realm, with the standard chat inside them.
---

Use the `chat` main view when the app is mainly a conversation: Hearthscale draws it. Give the app a page of its own for an `own` main view or a panel. The page runs in the app's realm: a `<webview>` guest inside the Hearthscale window, under the browser's sandbox, with storage of its own, loading your `ui.js` with the design system's stylesheet and the client it reaches Hearthscale through. The guest takes part in the window's layout, so Hearthscale's menus, tooltips and approval cards draw over it.

## Declare what the page draws

```json title="app.json"
"contributes": {
  "main": { "kind": "own", "title": "Notebook" },
  "panels": [{ "id": "greetings", "title": "Greetings" }]
}
```

`main.kind` is `chat` or `own`; with `own`, your page draws the main view. A panel opens as a tab of the right panel beside a conversation, from the launcher the person opens or from your page. A panel's `icon`, a picture from the package, shows beside its title in the launcher. `corePanels` names the built-in panels the app's window offers as well, `files`, `diff`, `terminal` and `browser`, and the window offers no built-in panel the app does not name.

## Register renderers at once

Hearthscale draws one surface at a time in the realm: the main view, or one panel. Register a renderer for each surface in `ui.js`'s default export, before it returns, with `client.view(renderer)` for the main view and `client.panel(id, renderer)` for a panel:

```javascript title="ui.js"
export default function activate(client) {
  client.view((element) => {
    element.textContent = 'Hello from ' + client.app.name;
    return () => {
      element.textContent = '';
    };
  });
}
```

The renderer receives the element to draw into and the slot, `{ kind: 'main' | 'panel', id?, key?, session? }`, and returns a function that undoes it. Stop listeners and unmount React there, so reopening a panel does not multiply subscriptions. `client.slot(listener)` hears the slot as it stands and each time the shell restates it; on the main view, `session` is the conversation of your app the person picked in the sidebar, or `null` for none.

The main view stays loaded while the person looks at another app, and shows again as they left it.

A panel with `instances: "many"` opens one tab per key:

```javascript
await client.panels.open({ id: 'report', key: 'weekly-summary', title: 'Weekly summary' });
```

The renderer finds the key in `slot.key`. Opening a key that is already open focuses its tab; `client.panels.close({ id, key })` closes it.

## Mount the standard chat

An `own` main view can hold the same transcript and composer Hearthscale draws for a `chat` app, inside your own layout:

```javascript title="ui.js"
export default function activate(client) {
  client.view((element) => {
    element.innerHTML =
      '<div class="nb"><div class="nb-chat"></div><aside class="nb-side"></aside></div>';
    const chat = client.chat(element.querySelector('.nb-chat'), {
      greeting: 'A notebook with a chat',
      onSession: (id) => console.log('now in', id),
    });
    return () => chat.dispose();
  });
}
```

`client.chat(element, options)` fills the element with the chat and answers `{ open(session), dispose() }`: open a conversation by id, or `null` for the opening screen. The chat runs this app's conversations, on its agent, with its views rendered inline. The approval cards stay the shell's: the shell docks them on the chat's composer, in its own look, and your page cannot press them. The level control in the chat's composer opens the shell's level menu; your page cannot change the level.

The chat's draft, the files waiting to be sent and where the person was reading are kept by the shell for each conversation, not in your page's storage, so they come back when the page loads again.

The chat takes files from the person: a file dropped or pasted into it, or one chosen in the picker its **+** opens. The chat runs in your page's document, so your page's code can reach its calls too: it can open the picker and attach pictures and sounds it made; see [the realm bridge](/docs/developers/reference/bridge). A file a message names by its path must lie inside the conversation's folders.

A page that draws a composer of its own tells the shell where it is with `client.asks.anchor(element)`. The cards of your app's conversation on screen then dock on that element the same way, and a press in the first half second after a card appears or moves is ignored. The call answers a function that stops following the element. Without an anchor, a card floats over the window. The standard chat anchors its composer by itself.

While a card waits on your composer, `client.asks.docked(listener)` tells you what it is, at once and on every change: `question` when the agent asked the person something, `request` for any other card, such as a permission request, and `null` when nothing waits. A request is answered only with the buttons on its card, so hide or disable your composer while one waits. A question also takes the person's own words: send what they type with `client.asks.answer(text)` in place of a new message, as the standard chat does.

The chat and the sidebar show the same conversation. A conversation the person picks in the sidebar opens in every chat your page has mounted, and the conversation your chat opens, by `open` or by its first message, is selected in the sidebar and named in the window's header. `onSession` hears each change either way. The chat never selects a conversation of another app, and `client.open({ session })` opens a conversation of your app by its id; another app's id is refused in words.

The chat stays usable down to 360 pixels wide. When the panel beside it narrows your page, switch your own layout with a width media query in `ui.css`, for example by moving a side column under the chat.

## Draw with the design system

The realm already carries Hearthscale's stylesheet, theme and colourway, so light and dark mode, fonts and sizes reach your page, and follow each change the person makes. Use the `hs-*` classes of `@hearthscale/ui` rather than styling controls yourself; the class names are listed in `packages/ui/CLASSES.md` of your checkout. A page written in React imports the package's components and bundles them with `hearthscale dev`.

For a TypeScript page, save `ui.tsx` beside `app.json` and add the packages beside it:

```json title="package.json"
{
  "name": "hello-hearthscale",
  "private": true,
  "dependencies": {
    "@hearthscale/app": "workspace:*",
    "@hearthscale/ui": "workspace:*",
    "react": "^19.3.0",
    "react-dom": "^19.3.0"
  }
}
```

Keep the folder inside your checkout's workspace so those packages resolve; `hearthscale dev` bundles the page into one `ui.js`. Do not mount a `ThemeRoot` of your own.

## Talk to the backend

`client.invoke(method, params)` calls a handler the backend exports under `invoke`, and answers its value; an error it throws rejects the call with the same message. A handler may take 30 seconds.

```javascript title="backend.js"
module.exports = {
  invoke: {
    async greetings() {
      return (await ctx.store.get('greetings')) ?? [];
    },
  },
};
```

`client.events(name, listener)` hears what the backend sends with `ctx.events.emit({ name, data, durable: false })`, or every event with `'*'`. A durable event with a session is written into that conversation instead. Keep every value JSON.

## Open a terminal

`client.terminals.open({ id, cwd, cols, rows })` opens the person's own shell in a folder, outside every sandbox, and `write`, `resize`, `stream` and `close` drive it. Because the shell is the person's, both the open and what your page types into it follow the app's permission level. At **Full access** and **Bypass all permissions** the page opens the shell and types freely. At **Auto** the open goes to the review, and so does each line the page sends that the built-in check does not let through at once: the input is held until the line ends and reaches the shell only when it is allowed. At **Supervised** the open asks, and each line asks with the line as the command. Every line your page writes counts as the page's, including keys it passes on from a terminal it draws, and every one is written to the authority log. An app with no agent has no level of its own: its page opens a shell only in a folder the person granted it, and types into that shell with no card and no review.

## What a page may load

The realm is locked down:

- Scripts load only from the daemon, such as your `ui.js`. There is no `eval`, no inline script and no remote script.
- The page connects to nothing but the daemon; a request to a service goes through the backend and its `environment.network`.
- Images come from the daemon, `data:` or `blob:` addresses, and fonts from the daemon or `data:` addresses.
- Hearthscale serves only `ui.js`, `ui.css`, `icon.svg`, `icon.png` and files under `assets/`, at `/apps/<id>/ui/<file>`. Bundle everything else into `ui.js`. Another app's icon loads from the same address, with the file name `ctx.apps.list()` answers.
- An `https` link opens in the person's browser through `client.open({ url })`, right after the person's own click or key press; any other address is refused. A conversation of your app opens through `client.open({ session })`.

See [the realm bridge](/docs/developers/reference/bridge) for everything the client offers.
