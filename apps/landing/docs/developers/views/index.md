---
title: Build a view
description: Write an app's screens as MCP Apps views, wear the person's theme, and call the platform through the bridge.
---

A view is a screen of your app: the whole panel of its rail tab, a tab of a tile, a result under a tool call, or a modal over its tile. It is a document that runs in a sandboxed frame and speaks the [MCP Apps](https://modelcontextprotocol.io/) standard, through the `@modelcontextprotocol/ext-apps` library. A view written for ChatGPT runs here too: Hearthscale answers OpenAI's `openai/*` keys under their own names, and adds `hearthscale/*` extensions only where OpenAI has none.

## Declare it

A view that fills a tab is a surface of kind `view`:

```json title="app.json"
"environment": { "kind": "process" },
"surfaces": [
  { "id": "inbox", "kind": "view", "title": "Inbox", "entry": "views/inbox.js", "placements": ["rail", "tab"] }
]
```

A view that renders a tool's result is declared under `capabilities.views` instead; see [Views under a result](/docs/developers/views/display#result). Both need an `environment`. See [Surfaces](/docs/developers/apps/surfaces) for the placements.

## Write the entry

The entry is one JavaScript module. Hearthscale builds the view's document around it, and puts the module's text into it:

```html
<html class="hs-shell hs-view" data-theme="dark">
  <head>
    <link rel="stylesheet" href="…/ui/ui.css" />
    <link rel="stylesheet" href="…/ui/remixicon/remixicon.css" />
    <script type="importmap">
      { "imports": { "@modelcontextprotocol/ext-apps": "…/ui/mcp-apps.js" } }
    </script>
  </head>
  <body>
    <script type="module">
      /* your module */
    </script>
  </body>
</html>
```

So your view starts with the [UI kit](/docs/developers/views/kit) loaded, in the person's colour scheme, theme, colourway and fonts, and follows each change they make. `@modelcontextprotocol/ext-apps` resolves to Hearthscale's copy of the library, version 1.7.5, and is the one import that resolves. The module has no address of its own, so it cannot import a second file of your package: bundle your other modules, your styles and your small pictures into it, with esbuild or any bundler, and leave `@modelcontextprotocol/ext-apps` out of the bundle. See [Draw with React](/docs/developers/views/kit#draw-with-react) for a build script.

`hearthscale dev` and `hearthscale pack` copy the `views/` folder and every entry the manifest names as they are. Build your bundle into `views/` before you link.

## Connect

```javascript
import {
  App,
  McpUiMessageResultSchema,
  PostMessageTransport,
} from '@modelcontextprotocol/ext-apps';

const app = new App({ name: 'Inbox', version: '1.0.0' }, {}, { autoResize: false });
const call = (method, params = {}) => app.request({ method, params }, McpUiMessageResultSchema);

app.ontoolresult = (result) => render(result.structuredContent);
app.fallbackNotificationHandler = async ({ method, params }) => {
  // hearthscale/* notifications arrive here.
};

await app.connect(new PostMessageTransport(window.parent, window.parent));
```

A view that fills a tab takes the size of its tab, so turn the library's `autoResize` off; a view under a result keeps it on, so it grows with its content. `call` sends a request the library has no method of its own for, such as an extension, and returns its result whole: `McpUiMessageResultSchema` keeps every field of it. A refused request rejects with Hearthscale's words, such as `the app does not name "store" in "uses"`.

## Wear the host's look {#look}

Draw with the kit's `hs-*` classes and tokens, and your view matches the window around it. A view whose app names settings reads their values from the host context as `hearthscale/settings`; see [Settings](/docs/developers/apps/settings).

A view written for any MCP Apps host can wear the look the standard way instead: the host context carries `theme`, `light` or `dark`, the standard variables in `styles.variables`, such as `--color-background-primary` and `--color-text-primary`, and the font faces in `styles.css.fonts`.

```javascript
import {
  applyDocumentTheme,
  applyHostFonts,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';

const wear = (context) => {
  if (context.theme) applyDocumentTheme(context.theme);
  if (context.styles?.variables) applyHostStyleVariables(context.styles.variables);
  if (context.styles?.css?.fonts) applyHostFonts(context.styles.css.fonts);
};
app.onhostcontextchanged = wear;
await app.connect(new PostMessageTransport(window.parent, window.parent));
wear(app.getHostContext() ?? {});
```

A `ui://` view that an MCP server serves comes as the server writes it, with no kit, and wears the look this way. A view that sets its own colours keeps them in both schemes, and may be unreadable in one of them.

## Call the platform

A view reaches nothing outside its frame but the bridge. Through it, the view:

- calls its app's tools with `tools/call`, the library's `callServerTool`; see [Call a tool](#tools);
- reads files and assets with `resources/read`; see [Read a resource](#resources);
- shows chips above the composer with `ui/update-model-context` and sends messages with `ui/message`; see [Context and messages](/docs/developers/views/context);
- reserves slots for the chat, the composer, the cards, the terminal and its web page; see [Host slots](/docs/developers/views/slots);
- names its tab, opens modals and keeps its state; see [Where a view shows](/docs/developers/views/display);
- calls the `hearthscale/*` extensions and `openai/files/open`, each only when the app names its entry in `uses`; see [the view bridge](/docs/developers/reference/bridge).

A view acts as its app. What it reads and changes is its app's own, and the platform's log names the app for each act. It holds no token and no credential, and it cannot reach another app.

## The click rule {#clicks}

A request that sends the person's words, deletes what cannot come back, opens something on the person's screen or reaches out runs only on a click inside the view: right after the person's own click or key press in it. Without one, it is refused in words, such as `hearthscale/sessions/send runs only on a click inside the view`. Hearthscale reads the click from the browser engine itself, so a view cannot claim one.

These need a click: a tool that changes something or reaches out, `ui/message`, `ui/download-file`, a `hearthscale:` link, `hearthscale/ui/focus-slot`, `open-modal` and `select-files`, the extensions `sessions/create` with a message, `sessions/send`, `sessions/delete`, `sessions/projects/delete`, `roots/request`, `surfaces/open`, `openai/files/open`, `peers/create` and `peers/join`, and the `hearthscale/web/*` methods that print, open a tab, clear, change a password, a download or a browser setting. Everything else answers without one.

## Call a tool {#tools}

```javascript
const result = await app.callServerTool({
  name: 'send',
  arguments: { to: 'Morgan', text: 'Thanks!' },
  _meta: { 'hearthscale/label': 'Send thanks' },
});
```

A view calls these tools of its own app: the tools it offers other apps under `capabilities.tools`, the tools for its views alone, declared with `"visibility": ["app"]`, and the tools of its MCP servers. Any other tool, also a tool of its agent that it does not offer, and another app's tool, answer that the app offers no such tool.

A tool that neither changes anything nor reaches out runs at once, also with no click. Any other tool runs only on a click, and then, for a view that fills a tab:

- A tool only its views may call runs at every level, inside the consent fact the person accepted for it, and so does a tool of the app's bundled MCP server.
- Any other tool is decided at the app's [permission level](/docs/developers/apps/permissions#levels): **Full access** runs it, **Auto** runs it on the click, and **Supervised** asks the person with a card. An app with no agent runs only what the person granted it.

For a view under a result, the tool runs in that conversation at the level of the conversation's app, and while the turn that drew the view still runs, the click counts for nothing: the call is decided like any call of the turn.

The card names the act by the tool's `title` and quotes the label your view sends in `_meta["hearthscale/label"]`, up to 200 characters: "The button said: Send thanks". The label is your view's own words, so the card never shows it as the act itself. Name the control the person pressed.

:::figure{caption="A click in a view under Supervised: the card names the tool and quotes the label the view sent."}
![The Board view with its sidebar of buttons, and a card docked on the composer of its chat slot: Remember?, The button said: Remember, the argument text Water the tomatoes, and More, Not now and Allow once.](/docs/images/dev-view-card.jpg)
:::

A tool's [structured result](/docs/developers/apps/tools#answer-a-useful-result) arrives as `structuredContent`, its text and assets as `content`.

## Read a resource {#resources}

`resources/read` reads:

- an asset by `hearthscale-asset://<id>`, as base64 with its media type: an asset of the conversation a result's view belongs to, or of the app for a view in a tab, such as a tool result's picture or a file the view uploaded;
- a file the person opened in your app, or picked in your view; see [Open files and links](/docs/developers/apps/files);
- any other address from your app's MCP servers.

## Links

`ui/open-link`, the library's `openLink`, opens an `https:` address in the person's browser, with no click needed: in a tab of the browser app the person picked, else in the system's browser. A `hearthscale:` link, such as `hearthscale://open?app=<id>&surface=<id>&path=<address>`, needs a click; see [Deep links](/docs/developers/apps/files#links). Any other scheme is refused.

## What a view cannot do

- Reach the network beyond the hosts its app declares; see [the network of a view](/docs/developers/views/context#network).
- Run code built from text: its policy allows WebAssembly and workers from `blob:` addresses, and never `eval` or `new Function`.
- Keep browser storage: its frame has an origin of its own that no other document shares, so `localStorage` and IndexedDB refuse it. Keep state with [widget state](/docs/developers/views/display#state), the app's [store](/docs/developers/apps/storage), or the backend. A view whose app declares the camera or the microphone is the exception; see [Devices](/docs/developers/views/context#devices).
- Read what the person types into a slot, press an approval card or draw over one.
