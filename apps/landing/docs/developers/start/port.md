---
title: Port an OpenAI app
description: Turn an app built for ChatGPT or Codex into a Hearthscale app with one command, and see what each OpenAI key becomes.
---

An app built with OpenAI's Apps SDK and MCP extensions is an MCP server with views in the MCP Apps format. Hearthscale runs both as they are: the server becomes the app's bundled or remote [MCP server](/docs/developers/apps/mcp), and its `ui://` views become the app's surfaces. `hearthscale import` reads OpenAI's package and writes the `app.json` that says so. It changes no other file in the folder, so the package you ship to ChatGPT and the app you ship to Hearthscale are the same files.

## Import the app

Run the command on the folder you distribute: the built package, with its manifest, its MCP server configuration and the server's built code.

```sh
hearthscale import ./bits-and-bolts
```

```text
wrote C:\Users\you\bits-and-bolts\app.json from .codex-plugin/plugin.json
  4 surfaces, 1 MCP server, 20 tools
not carried:
  onboardingSkill: Hearthscale runs no skill when an app is installed; the skill stays one of the skills the app offers
  interface.longDescription: the Marketplace shows the repository's README.md as the long text
  interface.capabilities: the consent facts of the app say what it does
  interface.composerIcon: the composer shows no app's icon
  mcpServers.bits-and-bolts.cwd: the platform starts a bundled server in the app's data folder, so the server reads its own files relative to its entry
  mcpServers.bits-and-bolts: the server reaches only the hosts "environment.network" names, and OpenAI's package names none for it
  capabilities["openai/settings"] (bits-and-bolts): the server keeps its own settings, and Hearthscale's settings page shows the settings an app.json declares; the OpenAI app's settings stay in its own views
  _meta["openai/iconStyle"] (cad.library, cad.tray, cad.settings, cad.view, cad.configureView, cad.open, cad.pickFile): the rail shows the app's icon as it is
  quickAction.icons (cad.library): a quick action is a row of the rail button's menu, which shows no icon
  settings entrypoint (cad.settings): the settings page opens an app's view only from a button among the settings its app.json declares; the view opens from the launcher
a Marketplace listing also needs "license", "payment"
```

The command reads OpenAI's manifest, `plugin.json` or `.codex-plugin/plugin.json`, and the MCP servers it names in `mcpServers`, or in `mcp.json` or `.mcp.json`. Entrypoints, views and their metadata live in the server, not in the manifest, so the command starts each local server once and reads its tool list and its views. It starts the server the way Hearthscale does: in Hearthscale's own JavaScript engine, with the [confined part of Node](/docs/developers/apps/mcp#bundled) a bundled server gets, able to read the package and to write a home folder of its own that the command deletes afterwards. A server that fails there fails in Hearthscale too, and the command prints what the server wrote. The server starts with no network and with none of the variables its `env` names, because the person has entered no secret yet, so a server that needs either before it lists its tools stops the import. A remote server is reached at its address.

Then it writes `app.json`, checks it as `hearthscale dev` and `hearthscale pack` check a manifest, and prints every OpenAI key it could not carry, with the reason. Nothing stands in for a key that has no counterpart. When the check finds a problem, the command still writes the file, lists the problems and ends with an error. For a package named `Trail.Notes`, it prints:

```text
app.json needs these fixed before it links:
  "id" must be lowercase kebab-case without an underscore
```

Fix the file by hand. An `app.json` already in the folder stops the command; remove it to import again.

Try the app with [`hearthscale dev`](/docs/developers/start/workflow), which links the folder into the running daemon. To list it in the Marketplace, add what a listing needs and OpenAI's manifest does not hold, such as `payment`, then [publish](/docs/developers/publish) it.

## What the import writes

This is the `app.json` of Bits & Bolts, OpenAI's sample app:

```json title="app.json"
{
  "id": "bits-and-bolts",
  "name": "Bits & Bolts",
  "version": "0.1.11",
  "api": 6,
  "description": "Browse, inspect, and pick CAD parts",
  "author": "OpenAI",
  "categories": ["coding"],
  "icon": { "light": "assets/icon.svg", "dark": "assets/icon-dark.svg" },
  "environment": { "kind": "process" },
  "mcp": [{ "entry": "dist/server.js" }],
  "surfaces": [
    {
      "id": "cad-library",
      "kind": "view",
      "title": "Bits & Bolts",
      "entry": "ui://bits-and-bolts/app-v14",
      "tool": "cad.library",
      "placements": ["rail"],
      "quickActions": [{ "title": "Part reference", "tool": "cad.reference" }]
    },
    {
      "id": "cad-open",
      "kind": "view",
      "title": "Bits & Bolts CAD viewer",
      "entry": "ui://bits-and-bolts/app-v14",
      "tool": "cad.open",
      "placements": ["tab"],
      "opens": [".stl", ".3mf", ".step", ".stp"]
    }
  ],
  "mentions": { "tool": "search_mentions" },
  "uses": ["files.open"],
  "capabilities": { "skills": ["skills"] },
  "examples": ["@Bits & Bolts open the Parts Library."]
}
```

Two of its four surfaces are shown here; the thread and settings entrypoints become two more surfaces placed in a tab. Each surface opens a `ui://` view of the server with a call of its tool, `{}` for the rail and a tab, or the file it opens. A surface's `id` is its tool's name in lowercase with dashes: `cad.library` is `cad-library`, and `trail.openTrack` is `trail-open-track`.

## The key map

Each table lists an OpenAI key, the Hearthscale key it becomes, and what changes on the way. "Read at run time" means Hearthscale reads the key from the server or the view as they run, so `app.json` needs nothing for it.

### OpenAI's manifest

| OpenAI key                                                                                                    | Hearthscale key       | What changes                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `name`                                                                                                        | `id`                  | Lowercase letters, digits and dashes. A name with a dot or a capital is listed among the problems of `app.json`, and you rename the app.                                                                     |
| `version`                                                                                                     | `version`             | Unchanged. A release tag must match it.                                                                                                                                                                      |
| `interface.displayName`                                                                                       | `name`                | Without it, `name` is used.                                                                                                                                                                                  |
| `interface.shortDescription`                                                                                  | `description`         | Without it, `description` is used.                                                                                                                                                                           |
| `interface.developerName`                                                                                     | `author`              | Without it, `author.name` is used.                                                                                                                                                                           |
| `license`                                                                                                     | `license`             | Unchanged. A listing needs one.                                                                                                                                                                              |
| `interface.category`                                                                                          | `categories`          | The category whose key or words name it: "Developer Tools" is `coding`, "Coding and developer tools". Another name is printed, and you pick one of the [categories](/docs/developers/publish/packaging#app). |
| `interface.logo`, `interface.logoDark`                                                                        | `icon`                | `{ "light": logo, "dark": logoDark }`. An app shows pictures only from `icon.svg`, `icon.png` or `assets/`, so a logo elsewhere is printed and left out.                                                     |
| `interface.defaultPrompt`                                                                                     | `examples`            | Unchanged; the app's Marketplace page shows them.                                                                                                                                                            |
| `skills`, or the `skills/` folder                                                                             | `capabilities.skills` | The skills are offered to the agents of other apps, as ChatGPT offers them to its model.                                                                                                                     |
| `mcpServers`, `mcp.json`, `.mcp.json`                                                                         | `mcp`                 | See [MCP servers](#mcp-servers).                                                                                                                                                                             |
| `extensions["com.openai"].onboardingSkill`                                                                    | none                  | Nothing runs a skill when an app is installed. The skill stays one of the app's skills. An introduction is [cards](/docs/developers/apps/manifest#onboarding) in `app.json`.                                 |
| `interface.longDescription`                                                                                   | none                  | The Marketplace shows the repository's `README.md`.                                                                                                                                                          |
| `interface.screenshots`                                                                                       | none                  | The Marketplace shows the pictures in the repository's `screenshots/` folder.                                                                                                                                |
| `homepage`, `repository`, `interface.websiteURL`, `interface.privacyPolicyURL`, `interface.termsOfServiceURL` | none                  | The Marketplace links the repository a release comes from.                                                                                                                                                   |
| `keywords`                                                                                                    | none                  | A listing is found by its name, its description and its categories.                                                                                                                                          |
| `interface.capabilities`                                                                                      | none                  | The consent facts of `app.json` say what the app does, and the person agrees to them.                                                                                                                        |
| `interface.composerIcon`                                                                                      | none                  | The composer shows no app's icon.                                                                                                                                                                            |
| `interface.brandColor`                                                                                        | none                  | An app wears the person's theme and colourway.                                                                                                                                                               |
| `apps` (`.app.json`)                                                                                          | none                  | It maps connectors registered with ChatGPT; an app reaches MCP servers through `mcp` alone.                                                                                                                  |
| `hooks`                                                                                                       | none                  | Hearthscale runs no lifecycle hooks of a package.                                                                                                                                                            |
| none                                                                                                          | `payment`             | OpenAI's manifest has no price. A listing needs `free`, `optional` or `paid`.                                                                                                                                |

### MCP servers

| OpenAI key                                        | Hearthscale key                        | What changes                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `command: "node"`, `args: ["./dist/server.js"]`   | `mcp: [{ "entry": "dist/server.js" }]` | Hearthscale runs the file, a `.js`, `.cjs` or `.mjs` file of the package, in its own JavaScript engine, with a [confined part of Node](/docs/developers/apps/mcp#bundled), inside the sandbox. The server reads its package and writes its data folder, which is also its home. It starts no program. |
| any other `command`, or more than one argument    | none                                   | A local server is one JavaScript file of the package. Bundle a TypeScript server with esbuild for `platform: "node"`; a Python server cannot be ported this way.                                                                                                                                      |
| `cwd`                                             | none                                   | The import reads the entry's path from `cwd` and `args`, and the server starts in the app's data folder. Read your own files relative to the entry, with `new URL("./app.html", import.meta.url)`, not relative to the working folder.                                                                |
| `env`                                             | `env`                                  | The names are kept and the values are not: the server reads each one from the app's [secrets](/docs/developers/apps/mcp#secrets).                                                                                                                                                                     |
| `url`, with `type: "streamable-http"` or `"http"` | `mcp: [{ "url" }]`                     | An `https:` address, or `http:` on this computer. The address is a consent fact.                                                                                                                                                                                                                      |
| `headers`                                         | none                                   | Hearthscale sends no headers of yours. A remote server that needs a sign-in is published as a [connector](/docs/developers/extensions/connectors), which the person signs in to.                                                                                                                      |
| `type: "sse"`                                     | none                                   | Hearthscale reaches remote servers over Streamable HTTP.                                                                                                                                                                                                                                              |
| none                                              | `environment.network`                  | A bundled server reaches only the hosts this list names, each a consent fact. OpenAI's package cannot say which hosts its server calls, so add them yourself.                                                                                                                                         |

The package carries the server's whole folder: `hearthscale pack` copies the folder that holds the entry, such as `dist/`, so the view documents and data the server reads beside it come along, and the `package.json` nearest above the entry, whose `"type": "module"` keeps a `.js` server an ES module.

### Tools and entrypoints

| OpenAI key                                           | Hearthscale key                           | What changes                                                                                                                                                                                                                             |
| ---------------------------------------------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `_meta["openai/ui"].entrypoints`, `global`           | a surface placed in the `rail`            | One surface of an app takes the rail. A second `global` entrypoint is placed in a tab.                                                                                                                                                   |
| `global` entrypoint `quickAction`                    | `quickActions`                            | `{ "title", "tool", "args" }` from its `title` and its `target`. A quick action has no icon.                                                                                                                                             |
| `thread` entrypoint                                  | a surface placed in a `tab`               | The launcher offers it as a tab of a tile.                                                                                                                                                                                               |
| `file` entrypoint                                    | a surface placed in a `tab`, with `opens` | One surface opens each extension. The view reads, watches and writes the file through `openai/resource` as in ChatGPT.                                                                                                                   |
| `settings` entrypoint                                | a surface placed in a `tab`               | The settings page opens an app's view only from a button among the settings `app.json` declares, so the view opens from the launcher.                                                                                                    |
| `settings` entrypoint `searchTerms`                  | none                                      | Hearthscale has no counterpart.                                                                                                                                                                                                          |
| `icons` of an entrypoint tool                        | none                                      | A surface's icon is a file of the package; without one it shows the app's icon.                                                                                                                                                          |
| `_meta["openai/iconStyle"]`                          | none                                      | The rail shows the app's icon as it is.                                                                                                                                                                                                  |
| `_meta["openai/ui"].preferredModelDisplayMode`       | none                                      | A view the model opens shows inline first, and the person or the view moves it into a tab.                                                                                                                                               |
| `_meta["openai/extensions"]["mentions/search"]`      | `mentions`                                | `{ "tool": "<name>" }`. The person's `@` list in the composer shows its items.                                                                                                                                                           |
| server capability `openai/settings`                  | none                                      | The server keeps its settings and Hearthscale keeps an app's settings itself, so the two never meet. The server's settings stay in its own views, such as its settings entrypoint.                                                       |
| `_meta.ui.resourceUri`                               | read at run time                          | The result renders in the view, under the tool call.                                                                                                                                                                                     |
| `_meta.ui.visibility`                                | read at run time                          | A tool for `["app"]` alone is hidden from every agent; the app's views still call it.                                                                                                                                                    |
| `annotations.readOnlyHint`, `openWorldHint`          | read at run time                          | A read-only tool that reaches nothing outside, `openWorldHint: false`, runs from the app's view with no click. Any other runs from a click inside the view, as the [permission levels](/docs/developers/apps/permissions#levels) decide. |
| `annotations.destructiveHint`                        | none                                      | What needs a yes follows the permission levels, not a flag.                                                                                                                                                                              |
| `openai/elicitation/create` and `elicitation/create` | read at run time                          | The form shows as a card for the person to fill.                                                                                                                                                                                         |

An agent calls a tool by a name that model APIs accept: the app's id, an underscore, and the tool's name with each character other than a letter, a digit, `_` or `-` as an underscore, so `cad.library` is `bits-and-bolts_cad_library`. A name longer than 64 characters is cut and ends in a short hash. The server still receives `cad.library`.

### Views

| OpenAI key                                                       | Hearthscale key       | What changes                                                                                                                                                                                                                                                                                                                               |
| ---------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `_meta.ui.csp.connectDomains`, `resourceDomains`, `frameDomains` | `environment.network` | Each host is a consent fact. `https://cdn.example.com` becomes `cdn.example.com`, and a port other than the scheme's stays: `tiles.example.org:8443`. As the view runs, it reaches a host for connections, resources or frames only when its own `_meta.ui.csp` names the host for that use and the app's `environment.network` covers it. |
| `_meta.ui.permissions`                                           | `permissions`         | `camera`, `microphone`, `geolocation`; `clipboardWrite` becomes `clipboard-write`. Each is a consent fact.                                                                                                                                                                                                                                 |
| `_meta.ui.domain`                                                | none                  | Every view of the app runs on the app's own origin, `hs-view://<app id>.view`.                                                                                                                                                                                                                                                             |
| `_meta.ui.csp.baseUriDomains`                                    | none                  | A host it names gives a view no reach, so it is not a consent fact.                                                                                                                                                                                                                                                                        |
| `_meta.ui.prefersBorder`                                         | read at run time      | `false` draws the view with no plate and no border.                                                                                                                                                                                                                                                                                        |
| `_meta["openai/ui"].availableDisplayModes`                       | read at run time      | With `fullscreen`, a view under a result may move into a tab of a tile or a modal. Hearthscale offers no `pip`.                                                                                                                                                                                                                            |
| `_meta["openai/ui"].preferredDisplayMode`                        | none                  | A view the model opens shows inline first.                                                                                                                                                                                                                                                                                                 |

A view's policy allows WebAssembly (`'wasm-unsafe-eval'`) and workers from `blob:`, and never `'unsafe-eval'`: code that calls `eval` or `new Function` fails in a view. `localStorage` and IndexedDB work, on the app's origin, which the app's views share; see [Browser storage](/docs/developers/views/display#storage).

### What the view calls

The view keeps OpenAI's names. Hearthscale answers them, so the view's code does not change.

| The view calls                                                      | In Hearthscale                                                                                                                                                                                                                                                           |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ui/update-model-context`, `hostContext["openai/modelContext"]`     | Each block shows as a chip above the composer, which the person can remove, and rides with their next message.                                                                                                                                                           |
| `ui/message` with `_meta["openai/message"]`                         | A message is sent only from a click inside the view; `send: false` fills the composer and needs no click. `target: "new"` starts a new conversation. Text and pictures are kept, and other blocks become chips. See [Messages](/docs/developers/views/context#messages). |
| `resources/read`, `resources/subscribe`, `openai/resources/write`   | On a file the person opened, with its `etag` and `writable`. `resources/read` of any other address goes to the app's MCP server; subscribing and writing work only on an opened file.                                                                                    |
| `_meta["openai/resource"].path`                                     | A tool call from the view of an opened file carries the file's path to the server. A bundled server reads only its package and its data folder, so it cannot open that path.                                                                                             |
| `openai/files/open`                                                 | The view gets `openai/files` when the app names `files.open` in `uses`; the import adds it when the view's document names `openai/files/open`. It opens a file on a click inside the view.                                                                               |
| `ui/download-file`                                                  | From a click inside the view; the person picks where to save the file.                                                                                                                                                                                                   |
| `hostContext["openai/deepLink"]`                                    | `{ url }`, the path within the app, starting with `/`, that a `hearthscale://open` link or `hearthscale/surfaces/open` opened the surface on. See [Deep links](/docs/developers/apps/files#links).                                                                       |
| `hostContext["openai/interactionCursor"]`, `openai/skillsDeepLinks` | Not given.                                                                                                                                                                                                                                                               |

A view written for `window.openai`, the earlier Apps SDK, finds no such object: it needs the MCP Apps library, `@modelcontextprotocol/ext-apps`, which OpenAI's MCP extensions build on.
