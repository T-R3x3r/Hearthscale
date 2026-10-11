---
title: Port an OpenAI app
description: Turn an app built for ChatGPT or Codex into a Hearthscale app with one command, and see what each OpenAI key becomes.
---

An app built with OpenAI's Apps SDK and MCP extensions is an MCP server with views in the MCP Apps format. Hearthscale runs both unchanged. The server becomes the app's bundled or remote [MCP server](/docs/developers/apps/mcp), and its `ui://` views become the app's surfaces. `hearthscale import` reads OpenAI's package and writes an `app.json` for it. It changes no other file in the folder, so you ship the same files to ChatGPT and to Hearthscale.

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

The command reads:

- OpenAI's manifest, `plugin.json` or `.codex-plugin/plugin.json`.
- The MCP servers the manifest names in `mcpServers`, or in `mcp.json` or `.mcp.json`.

Entrypoints, views and their metadata come from the server. The command starts each local server once to read its tools and views, using Hearthscale's JavaScript engine and the [confined Node APIs](/docs/developers/apps/mcp#bundled) available to bundled servers. The server can read the package and write to a temporary home folder, which the command deletes afterwards. This is the same runtime used by Hearthscale, so import exposes runtime failures before you link the app and prints the server's messages.

The server starts with no network and without the variables its `env` names, because the user has entered no secret yet. If the server needs either before it lists its tools, the import stops. The command reaches a remote server at its address.

The command then writes `app.json` and checks the manifest and its referenced files, as development linking does. Packaging adds checks for bundled server imports and archive limits. For each OpenAI key it cannot map, the import prints the key and a reason; it doesn't substitute a value. If validation fails, the file is still written, followed by the problems and an error exit. For a package named `Trail.Notes`, it prints:

```text
app.json needs these fixed before it links:
  "id" must be lowercase kebab-case without an underscore
```

Fix the reported fields in `app.json`. The import won't overwrite an existing `app.json`; remove that file if you want to import again.

Try the app with [`hearthscale dev`](/docs/developers/start/workflow), which links the folder into the running daemon. To list it in the Marketplace, add the listing fields OpenAI's manifest does not hold, such as `payment`. Then [publish](/docs/developers/publish) it.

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

The example shows two of the four surfaces. The thread and settings entrypoints become two more surfaces, placed in a tab. Each surface opens a `ui://` view of the server by calling its tool, with `{}` for the rail and a tab, or with the file the surface opens. A surface's `id` is its tool's name in lowercase with dashes: `cad.library` becomes `cad-library`, and `trail.openTrack` becomes `trail-open-track`.

## OpenAI key mappings {#the-key-map}

Each table lists an OpenAI key, the Hearthscale key it becomes, and what changes. "Read at run time" means that Hearthscale reads the key from the server or the view while they run, so `app.json` needs nothing for it.

Several keys declare access your app needs. Users review this access under **Would allow** when enabling the app.

### OpenAI manifest keys {#openais-manifest}

| OpenAI key                                                                                                    | Hearthscale key       | What changes                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`                                                                                                        | `id`                  | Lowercase letters, digits and dashes. The import lists a name with a dot or a capital among the problems of `app.json`, and you rename the app.                                                                                                                               |
| `version`                                                                                                     | `version`             | Unchanged. A release tag must match it.                                                                                                                                                                                                                                       |
| `interface.displayName`                                                                                       | `name`                | Without it, `name` is used.                                                                                                                                                                                                                                                   |
| `interface.shortDescription`                                                                                  | `description`         | Without it, `description` is used.                                                                                                                                                                                                                                            |
| `interface.developerName`                                                                                     | `author`              | Without it, the import uses `author.name`, or `author` when it is a string.                                                                                                                                                                                                   |
| `license`                                                                                                     | `license`             | Unchanged. A listing needs one.                                                                                                                                                                                                                                               |
| `interface.category`                                                                                          | `categories`          | The category whose key or label matches: "Developer Tools" becomes `coding`, "Coding and developer tools". The import prints any other name, and you pick one of the [categories](/docs/developers/publish/packaging#app).                                                    |
| `interface.logo`, `interface.logoDark`                                                                        | `icon`                | `{ "light": logo, "dark": logoDark }` when the two differ, otherwise the `logo` path alone. An app shows pictures only from `icon.svg`, `icon.png` or `assets/`. The import prints a logo in another place and leaves it out. Without an allowed `logo`, it writes no `icon`. |
| `interface.defaultPrompt`                                                                                     | `examples`            | The prompt text is preserved. A single string becomes a one-item array; a list stays a list. The app's Marketplace page shows these examples.                                                                                                                                 |
| `skills`, or the `skills/` folder                                                                             | `capabilities.skills` | The skills are offered to the agents of other apps, as ChatGPT offers them to its model.                                                                                                                                                                                      |
| `mcpServers`, `mcp.json`, `.mcp.json`                                                                         | `mcp`                 | See [MCP server keys](#mcp-servers).                                                                                                                                                                                                                                          |
| `extensions["com.openai"].onboardingSkill`                                                                    | none                  | Hearthscale runs no skill when an app is installed. The skill stays one of the app's skills. For an introduction, declare [cards](/docs/developers/apps/manifest#onboarding) in `app.json`.                                                                                   |
| `interface.longDescription`                                                                                   | none                  | The Marketplace shows the repository's `README.md`.                                                                                                                                                                                                                           |
| `interface.screenshots`                                                                                       | none                  | The Marketplace shows the pictures in the repository's `screenshots/` folder.                                                                                                                                                                                                 |
| `homepage`, `repository`, `interface.websiteURL`, `interface.privacyPolicyURL`, `interface.termsOfServiceURL` | none                  | The Marketplace links the repository a release comes from.                                                                                                                                                                                                                    |
| `keywords`                                                                                                    | none                  | Users find a listing by its name, its description and its categories.                                                                                                                                                                                                         |
| `interface.capabilities`                                                                                      | none                  | Hearthscale derives what the app asks for from `app.json`, and the user agrees to it.                                                                                                                                                                                         |
| `interface.composerIcon`                                                                                      | none                  | The composer shows no app's icon.                                                                                                                                                                                                                                             |
| `interface.brandColor`                                                                                        | none                  | An app follows the user's theme and colourway.                                                                                                                                                                                                                                |
| `apps` (`.app.json`)                                                                                          | none                  | It maps connectors registered with ChatGPT. An app reaches MCP servers only through `mcp`.                                                                                                                                                                                    |
| `hooks`                                                                                                       | none                  | Hearthscale runs no lifecycle hooks of a package.                                                                                                                                                                                                                             |
| none                                                                                                          | `payment`             | OpenAI's manifest has no price. A listing needs `free`, `optional` or `paid`.                                                                                                                                                                                                 |

### MCP server keys {#mcp-servers}

| OpenAI key                                        | Hearthscale key                        | What changes                                                                                                                                                                                                                                                                                           |
| ------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `command: "node"`, `args: ["./dist/server.js"]`   | `mcp: [{ "entry": "dist/server.js" }]` | Hearthscale runs the file, a `.js`, `.cjs` or `.mjs` file of the package, in its built-in JavaScript engine, with a [confined part of Node](/docs/developers/apps/mcp#bundled), in the sandbox. The server reads its package and writes its data folder, which is also its home. It starts no program. |
| any other `command`, or more than one argument    | none                                   | A local server is one JavaScript file of the package. Bundle a TypeScript server with esbuild for `platform: "node"`. A Python server cannot be ported this way.                                                                                                                                       |
| `cwd`                                             | none                                   | The import reads the entry's path from `cwd` and `args`, and the server starts in the app's data folder. Read your files relative to the entry, with `new URL("./app.html", import.meta.url)`, not relative to the working folder.                                                                     |
| `env`                                             | `env`                                  | The import keeps the names, not the values. The server reads each value from the app's [secrets](/docs/developers/apps/mcp#secrets).                                                                                                                                                                   |
| `url`, with `type: "streamable-http"` or `"http"` | `mcp: [{ "url" }]`                     | An `https:` address, or `http:` on this computer. The enable card lists the address.                                                                                                                                                                                                                   |
| `headers`                                         | none                                   | Hearthscale sends none of your headers. Publish a remote server that needs a sign-in as a [connector](/docs/developers/extensions/connectors), which the user signs in to.                                                                                                                             |
| `type: "sse"`                                     | none                                   | Hearthscale reaches remote servers over Streamable HTTP.                                                                                                                                                                                                                                               |
| none                                              | `environment.network`                  | A bundled server reaches only the hosts this list names, and the enable card lists each one. OpenAI's package cannot say which hosts its server calls, so add them yourself.                                                                                                                           |

The package carries the server's whole folder. `hearthscale pack` copies the folder that holds the entry, such as `dist/`, so the view documents and data the server reads beside the entry come along. It also copies the `package.json` nearest above the entry, whose `"type": "module"` keeps a `.js` server an ES module.

### Tool and entrypoint keys {#tools-and-entrypoints}

| OpenAI key                                           | Hearthscale key                           | What changes                                                                                                                                                                                                                                  |
| ---------------------------------------------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `_meta["openai/ui"].entrypoints`, `global`           | a surface placed in the `rail`            | One surface of an app takes the rail. A second `global` entrypoint is placed in a tab.                                                                                                                                                        |
| `global` entrypoint `quickAction`                    | `quickActions`                            | `{ "title", "tool", "args" }` from its `title` and its `target`. A quick action has no icon.                                                                                                                                                  |
| `thread` entrypoint                                  | a surface placed in a `tab`               | A new tab lists it under **More tools**.                                                                                                                                                                                                      |
| `file` entrypoint                                    | a surface placed in a `tab`, with `opens` | One surface opens each file extension. The view reads, watches and writes the file through `openai/resource`, as in ChatGPT.                                                                                                                  |
| `settings` entrypoint                                | a surface placed in a `tab`               | An app's settings page opens a view only from a button among the settings `app.json` declares. So this view opens from **More tools** in a new tab.                                                                                           |
| `settings` entrypoint `searchTerms`                  | none                                      | Hearthscale has no counterpart.                                                                                                                                                                                                               |
| `icons` of an entrypoint tool                        | none                                      | A surface's icon is a file of the package. Without one, the surface shows the app's icon.                                                                                                                                                     |
| `_meta["openai/iconStyle"]`                          | none                                      | The rail shows the app's icon as it is.                                                                                                                                                                                                       |
| `_meta["openai/ui"].preferredModelDisplayMode`       | none                                      | A view the model opens shows inline first. The user or the view moves it into a tab.                                                                                                                                                          |
| `_meta["openai/extensions"]["mentions/search"]`      | `mentions`                                | `{ "tool": "<name>" }`. The `@` list in the composer shows its items.                                                                                                                                                                         |
| server capability `openai/settings`                  | none                                      | The server keeps its settings, and Hearthscale keeps the app's settings separately. The server's settings stay in its views, such as its settings entrypoint.                                                                                 |
| `_meta.ui.resourceUri`                               | read at run time                          | The result shows in the view, under the tool call.                                                                                                                                                                                            |
| `_meta.ui.visibility`                                | read at run time                          | A tool for `["app"]` alone is hidden from every agent. The app's views can still call it.                                                                                                                                                     |
| `annotations.readOnlyHint`, `openWorldHint`          | read at run time                          | A read-only tool that reaches nothing outside (`openWorldHint: false`) runs from the app's view with no click. Any other tool runs from a click inside the view, as the [permission levels](/docs/developers/apps/permissions#levels) decide. |
| `annotations.destructiveHint`                        | none                                      | Approval follows the permission levels, not this flag.                                                                                                                                                                                        |
| `openai/elicitation/create` and `elicitation/create` | read at run time                          | The form shows as a card for the user to fill in.                                                                                                                                                                                             |

Hearthscale converts tool names to a form that model APIs accept: the app's ID, an underscore, then the tool's name with each character other than a letter, digit, `_` or `-` replaced by an underscore. For example, `cad.library` becomes `bits-and-bolts_cad_library`. Names longer than 64 characters are truncated and end with a short hash. A hash also distinguishes names that would otherwise collide. The server still receives the original name, `cad.library`.

### View keys {#views}

| OpenAI key                                                       | Hearthscale key       | What changes                                                                                                                                                                                                                                                                                                              |
| ---------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `_meta.ui.csp.connectDomains`, `resourceDomains`, `frameDomains` | `environment.network` | The enable card lists each host. `https://cdn.example.com` becomes `cdn.example.com`. A port other than the scheme's stays: `tiles.example.org:8443`. At run time, a view reaches a host for connections, resources or frames only if its `_meta.ui.csp` names the host for that use and `environment.network` covers it. |
| `_meta.ui.permissions`                                           | `permissions`         | `camera`, `microphone` and `geolocation` stay, and `clipboardWrite` becomes `clipboard-write`. The enable card lists each one.                                                                                                                                                                                            |
| `_meta.ui.domain`                                                | none                  | Every view of the app runs on the app's origin, `hs-view://<app id>.view`.                                                                                                                                                                                                                                                |
| `_meta.ui.csp.baseUriDomains`                                    | none                  | A host it names gives a view no access, so the enable card does not list it.                                                                                                                                                                                                                                              |
| `_meta.ui.prefersBorder`                                         | read at run time      | `false` draws the view with no plate and no border.                                                                                                                                                                                                                                                                       |
| `_meta["openai/ui"].availableDisplayModes`                       | read at run time      | With `fullscreen`, a view under a result can move into a tab of a tile or a modal. Hearthscale offers no `pip`.                                                                                                                                                                                                           |
| `_meta["openai/ui"].preferredDisplayMode`                        | none                  | A view the model opens shows inline first.                                                                                                                                                                                                                                                                                |

A view's policy allows WebAssembly (`'wasm-unsafe-eval'`) and workers from `blob:`, and never `'unsafe-eval'`. Code that calls `eval` or `new Function` fails in a view. `localStorage` and IndexedDB work on the app's origin, which all the app's views share. See [Browser storage](/docs/developers/views/display#storage).

### Methods a view calls {#what-the-view-calls}

The view keeps OpenAI's names, and Hearthscale answers them, so the view's code does not change.

| The view calls                                                      | In Hearthscale                                                                                                                                                                                                                                                         |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ui/update-model-context`, `hostContext["openai/modelContext"]`     | Each block shows as a chip above the composer. The user can remove it, and otherwise it goes with their next message.                                                                                                                                                  |
| `ui/message` with `_meta["openai/message"]`                         | A message is sent only from a click inside the view. `send: false` fills the composer and needs no click, and `target: "new"` starts a new conversation. See [Messages](/docs/developers/views/context#messages).                                                      |
| `resources/read`, `resources/subscribe`, `openai/resources/write`   | On a file the user opened, with its `etag` and `writable`. `resources/read` of a `hearthscale-asset://` address reads an asset of the view's conversation or app. Any other address goes to the app's MCP server. Subscribing and writing work only on an opened file. |
| `_meta["openai/resource"].path`                                     | A tool call from the view of an opened file carries the file's path to the server. A bundled server reads only its package and its data folder, so it cannot open that path.                                                                                           |
| `openai/files/open`                                                 | The view gets `openai/files` when the app names `files.open` in `uses`. The import adds it when the view's document names `openai/files/open`. It opens a file on a click inside the view.                                                                             |
| `ui/download-file`                                                  | From a click inside the view. The user picks where to save the file.                                                                                                                                                                                                   |
| `hostContext["openai/deepLink"]`                                    | `{ url }`: the path within the app, starting with `/`, that a `hearthscale://open` link or `hearthscale/surfaces/open` opened the surface on. See [Deep links](/docs/developers/apps/files#links).                                                                     |
| `hostContext["openai/interactionCursor"]`, `openai/skillsDeepLinks` | Not given.                                                                                                                                                                                                                                                             |

In `ui/message`, text and images go into the message. Other blocks, and text or images with a `_meta["openai/title"]`, become chips above the composer. With `send: false`, images become chips too, and only the text fills the composer.

Hearthscale has no `window.openai` object, so a view written for that earlier Apps SDK does not work. It needs the MCP Apps library, `@modelcontextprotocol/ext-apps`, which OpenAI's MCP extensions build on.
