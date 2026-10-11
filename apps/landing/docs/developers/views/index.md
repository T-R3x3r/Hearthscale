---
title: Build a view
description: Write your app's screens as MCP Apps views, match Hearthscale's look, and call Hearthscale through the view bridge.
---

A view is a screen of your app. It fills the app's rail tab or a tab of a tile, shows under a tool result, or opens in a modal over its tile. A view is a document that runs in a sandboxed frame and uses the [MCP Apps](https://modelcontextprotocol.io/) standard, through the `@modelcontextprotocol/ext-apps` library.

A view written for ChatGPT runs here too. Hearthscale supports OpenAI's `openai/*` keys under the same names, and adds `hearthscale/*` extensions only where OpenAI has none.

## Declare a view in app.json {#declare-it}

A view that fills a tab is a surface of kind `view`:

```json title="app.json"
"environment": { "kind": "process" },
"surfaces": [
  { "id": "inbox", "kind": "view", "title": "Inbox", "entry": "views/inbox.js", "placements": ["rail", "tab"] }
]
```

To show a tool's result in a view, place a view surface `inline`. See [Views under a result](/docs/developers/views/display#result). Every view needs an `environment`. [Surfaces](/docs/developers/apps/surfaces) lists the placements.

## Write the entry module {#write-the-entry}

The `entry` is one JavaScript module. Hearthscale builds the view's document around it and puts the module's text inline:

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

Your view starts with the [UI kit](/docs/developers/views/kit) loaded, in the user's colour scheme, theme, colourway and fonts. It follows each change the user makes.

The document runs in a sandboxed frame on your app's origin, `hs-view://<app id>.view`. That frame sits inside a proxy frame of Hearthscale on `hs-view://proxy.<app id>.view`.

`@modelcontextprotocol/ext-apps` resolves to Hearthscale's copy of the library, version 1.7.5. It is the only import that resolves. The module has no address, so it cannot import another file of your package. Bundle your other modules, your styles and your small pictures into it with esbuild or any bundler, and leave `@modelcontextprotocol/ext-apps` out of the bundle. [Draw with React](/docs/developers/views/kit#draw-with-react) has a build script.

`hearthscale dev` and `hearthscale pack` copy the `views/` folder and every entry the manifest names without changes. Build your bundle into `views/` before you link the app.

## Connect to Hearthscale {#connect}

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

A view that fills a tab takes the size of its tab, so turn the library's `autoResize` off. A view under a result keeps `autoResize` on, so it grows with its content.

`call` sends a request that the library has no method for, such as an extension. It returns the whole result, because `McpUiMessageResultSchema` keeps every field.

If Hearthscale refuses a request, the promise rejects with the MCP SDK's `McpError`. Its message is `MCP error <code>: ` and then Hearthscale's reason, such as `MCP error -32603: the app does not name "store" in "uses"`. Show the user the text after that prefix.

## Match Hearthscale's look {#look}

Draw with the kit's `hs-*` classes and tokens, and your view matches the window around it. If your app declares settings, a view reads their values from the host context as `hearthscale/settings`. See [Settings](/docs/developers/apps/settings).

A view written for any MCP Apps host can use the standard host context instead:

- `theme`: `light` or `dark`.
- `styles.variables`: the standard variables, such as `--color-background-primary` and `--color-text-primary`.
- `styles.css.fonts`: the font faces.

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

A `ui://` view that an MCP server serves gets no kit, so it takes the look this way. A view that sets its colours itself keeps them in both schemes, and may be unreadable in one of them.

## Use the view bridge {#call-the-platform}

A view reaches nothing outside its frame except through the bridge. With the bridge, a view can:

- Call its app's tools with `tools/call`, the library's `callServerTool`. See [Call a tool from a view](#tools).
- Read files and assets with `resources/read`. See [Read files and assets](#resources).
- Show chips above the composer with `ui/update-model-context`, and send messages with `ui/message`. See [Network, devices and context](/docs/developers/views/context).
- Reserve slots for the chat, the composer, the cards, the terminal and its web page. See [Host slots](/docs/developers/views/slots).
- Name its tab, open modals and keep its state. See [Where a view shows](/docs/developers/views/display).
- Call the `hearthscale/*` extensions and `openai/files/open`, each only if the app names its entry in `uses`. See [the view bridge](/docs/developers/reference/bridge).

A view acts as its app. It reads and changes only what belongs to its app, and Hearthscale's log names the app for each act. A view holds no token and no credential, and it cannot reach another app.

## Requests that need a click {#clicks}

Some requests run only right after the user clicks or presses a key inside the view. The browser engine counts that activation for about five seconds. These are the requests that send the user's words, delete what cannot come back, open something on the user's screen, or reach out.

Without a click, Hearthscale refuses the request with an error such as `hearthscale/sessions/send runs only on a click inside the view`. Hearthscale reads the click from the browser engine, so a view cannot fake one.

These need a click:

- A tool that changes something or reaches out.
- `ui/message`, `ui/download-file` and `ui/open-link`.
- `hearthscale/ui/focus-slot`, `open-modal` and `select-files`.
- The extensions `sessions/create` with a message, `sessions/send`, `sessions/delete`, `sessions/projects/delete`, `roots/request`, `surfaces/open`, `openai/files/open`, `peers/create` and `peers/join`.
- The `hearthscale/web/*` methods that print, open a tab, clear, or change a password, a download or a browser setting.

Every other request runs without a click.

## Call a tool from a view {#tools}

```javascript
const result = await app.callServerTool({
  name: 'send',
  arguments: { to: 'Morgan', text: 'Thanks!' },
  _meta: { 'hearthscale/label': 'Send thanks' },
});
```

A view calls the tools of its app: every tool its manifest declares, and every tool of its MCP servers. It cannot call a tool whose `visibility` is `["model"]`, which only agents see. A call to another app's tool fails with `<your app id> offers no tool <name>`.

A tool that neither changes anything nor reaches out runs at once, without a click. Any other tool runs only on a click. Without one, it fails with `<name> changes something or reaches out; it runs on a click inside the view`.

After the click, in a view that fills a tab:

- A tool that only your views may call runs at every level, within what the user accepted for it on the enable card. So does a tool of the app's bundled MCP server.
- Any other tool follows the app's [permission level](/docs/developers/apps/permissions#levels). **Full access** runs it, **Auto** runs it on the click, and **Supervised** asks the user with a card. An app with no agent runs only what the user granted it.

In a view under a result, the tool runs in that conversation, at the level of the conversation's app, like any other call there. The click is still needed. **Full access** and **Auto** run the tool, and **Supervised** asks with the conversation's card.

In a view that fills a tab, the card names the act by the tool's `title`. It also quotes the label your view sends in `_meta["hearthscale/label"]`, up to 200 characters: "The button said: Send thanks". The label comes from your view, so the card shows it only as a quote, never as the act itself. Use the name of the control the user clicked.

:::figure{caption="A click in a view under Supervised: the card names the tool and quotes the label the view sent."}
![The Board view with its sidebar of buttons, and a card docked on the composer of its chat slot: Remember?, The button said: Remember, the argument text Water the tomatoes, and More, Not now and Allow once.](/docs/images/dev-view-card.jpg)
:::

A tool's [structured result](/docs/developers/apps/tools#answer-a-useful-result) arrives as `structuredContent`, and its text and assets as `content`.

## Read files and assets {#resources}

`resources/read` reads:

- An asset, by `hearthscale-asset://<id>`, as base64 with its media type. A view under a result reads the assets of its conversation. A view in a tab reads the assets of its app. An asset is, for example, a picture in a tool result or a file the view uploaded.
- A file the user opened in your app, or picked in your view. See [Open files and links](/docs/developers/apps/files).
- Any other address that your app's MCP servers serve.

## Open a link {#links}

`ui/open-link`, the library's `openLink`, opens an `https:` address in the user's browser, on a click inside the view. The address opens in a tab of the browser app the user picked, or else in the system's browser.

A `hearthscale:` link, such as `hearthscale://open?app=<id>&surface=<id>&path=<address>`, opens what it names, also on a click. See [Deep links](/docs/developers/apps/files#links).

Any other scheme fails with `only an https: or a hearthscale: link opens`.

## Limits of a view {#what-a-view-cannot-do}

A view cannot:

- Reach the network beyond the hosts its app declares. See [Network](/docs/developers/views/context#network).
- Run code built from text. Its policy allows WebAssembly and workers from `blob:` addresses, and never `eval` or `new Function`.
- Read what the user types into a slot, click an approval card, or draw over one.
