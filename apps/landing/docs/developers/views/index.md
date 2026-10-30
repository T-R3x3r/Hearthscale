---
title: Build a view
description: Build your app's UI with MCP Apps, use Hearthscale's UI kit, and call the view bridge.
---

A view is your app's UI in a sandboxed frame. Use
`@modelcontextprotocol/ext-apps` to connect it through MCP Apps. Hearthscale
supports OpenAI's `openai/*` extension keys and adds `hearthscale/*` APIs.

## Declare a view in app.json {#declare-it}

```json title="app.json"
"environment": { "kind": "process" },
"surfaces": [
  { "id": "inbox", "kind": "view", "title": "Inbox", "entry": "views/inbox.js", "placements": ["rail", "tab"] }
]
```

A local view needs an `environment`. Use `rail` or `tab` for a full tab,
`inline` for a [tool result](/docs/developers/views/display#result), `modal`
over its tile, `overlay` over other programs, or `popover` at the tray icon.
See [Surfaces](/docs/developers/apps/surfaces).

## Write the entry module {#write-the-entry}

Build a single JavaScript module into `views/`. Hearthscale embeds it in an
HTML document with the [UI kit](/docs/developers/views/kit), icons and the
user's theme and fonts. Theme changes apply automatically.

Leave `@modelcontextprotocol/ext-apps` external; Hearthscale provides version
1.7.5. Bundle everything else, including styles and small images. The inline
module has no URL for resolving package files: put larger files, such as
sounds or an AudioWorklet module, in `assets/` and
[load them by their address](/docs/developers/views/context#assets). See the
[React build example](/docs/developers/views/kit#draw-with-react).

`hearthscale dev` and `pack` copy view files without building them. The frame
uses `hs-view://<app id>.view`, inside `hs-view://proxy.<app id>.view`.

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

Disable `autoResize` for tab views; leave it enabled under tool results.
Use `call` for extensions without a library method. The result schema
preserves all response fields.

Rejected requests throw `McpError` with `MCP error <code>: <reason>`.
Show the reason to the user.

A view that reloads itself with `location.reload()` connects again as a new
document: what the old one started, such as completions, terminal streams and
file watches, ends, and the new one starts with no slots, uncovered, with the
tool's input and result and the state it saved last. When your app changes,
from a `hearthscale dev` rebuild, an update or a reinstall, Hearthscale loads
each open view again in its place.

## Match Hearthscale's appearance {#look}

Use the kit's `hs-*` classes and tokens. App settings are available in
`hostContext['hearthscale/settings']`.

For portable views, apply MCP Apps host styles:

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

Server-hosted `ui://` views receive these styles but no UI kit. Avoid
hardcoded colours that become unreadable in another colour scheme.

## Use the view bridge {#call-the-platform}

The [bridge reference](/docs/developers/reference/bridge) lists methods and
required `uses` entries. It covers files, model context, messages, slots,
modals, tab state and platform APIs.

Requests run as your app. Views receive no platform credential and cannot
read another app's data or call its tools. `hearthscale/surfaces/open` can
open another app's UI.

## Requests that need a click {#clicks}

These requests require a real click or key press in the view within about
five seconds:

- Mutating or outbound tools.
- Sending `ui/message`, `ui/download-file` and `ui/open-link`.
- `hearthscale/ui/focus-slot`, `open-modal` and `select-files`.
- `sessions/create` with a message, `sessions/send`, `sessions/delete`,
  `sessions/projects/delete`, `roots/request`, `surfaces/open`,
  `openai/files/open`, `peers/create` and `peers/join`.
- `models/discover`, `models/repository` and `models/install`.
- Web methods that print, open tabs, clear data, or change passwords,
  downloads or browser settings.

Other requests, including `ui/message` with `send: false`, need no click.
Browser activation cannot be faked by view code.

Work that takes longer than five seconds, such as a long song to save,
takes two clicks: the first starts the work, and a **Save** button that
shows once it is done saves it. Get the bytes ready before you show the
button, so the second click sends them at once:

```javascript
import { McpUiMessageResultSchema } from '@modelcontextprotocol/ext-apps';

const call = (method, params = {}) => app.request({ method, params }, McpUiMessageResultSchema);
const make = document.querySelector('.make');
const save = document.querySelector('.save');
let making = null;
let song = null;

make.onclick = async () => {
  save.hidden = true;
  const input = { prompt: 'Calm piano', seconds: 240 };
  making = (await call('hearthscale/jobs/submit', { kind: 'music', input })).job.id;
};
app.fallbackNotificationHandler = async ({ method, params }) => {
  const { job } = params;
  if (method !== 'hearthscale/jobs/progress' || job.id !== making || job.status !== 'completed')
    return;
  const bytes = app.getHostContext()['hearthscale/assetBytes'].url;
  song = await (await fetch(bytes + job.outputs[0].asset)).blob();
  save.hidden = false;
};
save.onclick = () =>
  call('ui/download-file', {
    contents: [
      {
        type: 'resource',
        resource: { uri: 'file:///song.wav', mimeType: 'audio/wav', blob: song },
      },
    ],
  });
```

`app` is connected as in [Connect to Hearthscale](#connect). The view needs
`jobs` in `uses`.

So a view cannot refresh data from the network on its own. Let the backend
fetch it, on a [trigger](/docs/developers/apps/triggers) or in a service
backend, and keep it; the view reads what the backend kept with a read-only
tool.

## Call a tool from a view {#tools}

```javascript
const result = await app.callServerTool({
  name: 'send',
  arguments: { to: 'Morgan', text: 'Thanks!' },
  _meta: { 'hearthscale/label': 'Send thanks' },
});
```

Views call their app's manifest and MCP tools, except tools restricted to
`["model"]`. Read-only tools with no outbound effects run without a click.
Other tools need one and follow [view permissions](/docs/developers/apps/permissions#a-click-in-a-view).

In a tab, use the clicked control's label as `hearthscale/label`. Approval
cards quote up to 200 characters beside the tool's own title.

:::figure{caption="A click in a view under Supervised: the card names the tool and quotes the label the view sent."}
![The Board view with its sidebar of buttons, and a card docked on the composer of its chat slot: Remember?, The button said: Remember, the argument text Water the tomatoes, and More, Not now and Allow once.](/docs/images/dev-view-card.jpg)
:::

Results provide `structuredContent` for structured data and `content` for
text and assets. See [Tool results](/docs/developers/apps/tools#answer-a-useful-result).

## Read files and assets {#resources}

`resources/read` accepts:

- `hearthscale-asset://<id>`: base64 bytes and media type, the whole asset
  in one answer. Result views can read their conversation's assets; tab
  views, their app's assets. For a long song, a recording or a video,
  [stream the asset](/docs/developers/views/context#asset-bytes) instead,
  whole or by range.
- Files opened in the app or selected by the user. See [Files](/docs/developers/apps/files).
- Resources served by the app's MCP servers.

## Open a link {#links}

On a click, `ui/open-link` (`app.openLink`) opens `https:` URLs in the chosen
browser and `hearthscale:` [deep links](/docs/developers/apps/files#links)
inside Hearthscale. Other schemes are refused.

## View restrictions {#what-a-view-cannot-do}

Views cannot reach undeclared hosts, run `eval` or `new Function`, read slot
keystrokes, or cover or click approval cards. WebAssembly and `blob:` workers
are allowed. Forms submit: your `submit` handler runs, and the frame never
navigates, so handle the form in the handler, such as React's `onSubmit`. See
[Network and devices](/docs/developers/views/context).
