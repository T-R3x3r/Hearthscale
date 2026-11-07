---
title: Port an OpenAI app
description: Turn an app built for ChatGPT or Codex into a Hearthscale app with one command, and see what each OpenAI key becomes.
---

Import an OpenAI package to create its Hearthscale `app.json`. MCP Apps views
and compatible MCP servers can share their code between hosts. Bundled
servers must work with Hearthscale's [confined Node APIs](/docs/developers/apps/mcp#bundled).

## Import the app

Run this on the built package:

```sh
hearthscale import ./bits-and-bolts
```

The command reads `plugin.json` or `.codex-plugin/plugin.json`, plus servers
listed in `mcpServers`, `mcp.json` or `.mcp.json`. It queries each server for
its tools, views and entrypoints.

Local servers run once in Hearthscale's sandbox, with access to the package
and a temporary home folder. They have no network or declared environment
secrets. Import stops if a server needs either to list its tools. The
temporary home is deleted afterwards. Remote servers are contacted at their URL.

## What the import writes

Import writes `app.json` and validates its fields and referenced files. It
leaves all other files unchanged and refuses to overwrite an existing manifest.

1. Fix the reported validation errors and unmapped fields. The manifest is
   written even when validation fails.
2. Add any network hosts the bundled server needs under `environment.network`.
3. Try the app with [`hearthscale dev`](/docs/developers/start/workflow).
4. Add listing fields, including `license` and `payment`, before
   [publishing](/docs/developers/publish). Packaging also checks bundled
   imports and archive limits.

Each imported surface opens the server's `ui://` view through its tool, with
`{}` for rail and tab entrypoints or the opened file for file entrypoints.
Surface IDs use lowercase dashes: `cad.library` becomes `cad-library`, and
`trail.openTrack` becomes `trail-open-track`.

## OpenAI key mappings {#the-key-map}

"Read at run time" means the key needs no entry in `app.json`. Users see the
access an app declares under **Access** when they enable it.

### OpenAI manifest keys {#openais-manifest}

| OpenAI key                                                                                                    | Hearthscale key       | What changes                                                                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`                                                                                                        | `id`                  | Must use lowercase letters, digits and dashes. Rename invalid IDs after import.                                                                                                             |
| `version`                                                                                                     | `version`             | Unchanged. A release tag must match it.                                                                                                                                                     |
| `interface.displayName`                                                                                       | `name`                | Without it, `name` is used.                                                                                                                                                                 |
| `interface.shortDescription`                                                                                  | `description`         | Without it, `description` is used.                                                                                                                                                          |
| `interface.developerName`                                                                                     | `author`              | Otherwise `author.name`, or a string `author`.                                                                                                                                              |
| `license`                                                                                                     | `license`             | Unchanged. A listing needs one.                                                                                                                                                             |
| `interface.category`                                                                                          | `categories`          | Matches a category key or label; "Developer Tools" becomes `coding`. Replace unrecognised values with a supported [category](/docs/developers/publish/packaging#app).                       |
| `interface.logo`, `interface.logoDark`                                                                        | `icon`                | `{ "light": logo, "dark": logoDark }` when different; otherwise the `logo` path. Only `icon.svg`, `icon.png` and files under `assets/` are allowed. Invalid paths are reported and omitted. |
| `interface.defaultPrompt`                                                                                     | `examples`            | A string becomes a one-item array. Lists stay unchanged. Examples appear on the Marketplace page.                                                                                           |
| `skills`, or the `skills/` folder                                                                             | `capabilities.skills` | Available to other apps' agents.                                                                                                                                                            |
| `mcpServers`, `mcp.json`, `.mcp.json`                                                                         | `mcp`                 | See [MCP server keys](#mcp-servers).                                                                                                                                                        |
| `extensions["com.openai"].onboardingSkill`                                                                    | none                  | No install-time execution; the skill remains available. Use [onboarding cards](/docs/developers/apps/manifest#onboarding) for an introduction.                                              |
| `interface.longDescription`                                                                                   | none                  | The Marketplace shows the repository's `README.md`.                                                                                                                                         |
| `interface.screenshots`                                                                                       | none                  | The Marketplace shows the pictures in the repository's `screenshots/` folder.                                                                                                               |
| `homepage`, `repository`, `interface.websiteURL`, `interface.privacyPolicyURL`, `interface.termsOfServiceURL` | none                  | The Marketplace links the repository a release comes from.                                                                                                                                  |
| `keywords`                                                                                                    | none                  | Users find a listing by its name, its description and its categories.                                                                                                                       |
| `interface.capabilities`                                                                                      | none                  | Hearthscale derives what the app asks for from `app.json`, and the user agrees to it.                                                                                                       |
| `interface.composerIcon`                                                                                      | none                  | The composer shows no app's icon.                                                                                                                                                           |
| `interface.brandColor`                                                                                        | none                  | An app follows the user's theme and colourway.                                                                                                                                              |
| `apps` (`.app.json`)                                                                                          | none                  | It maps connectors registered with ChatGPT. An app reaches MCP servers only through `mcp`.                                                                                                  |
| `hooks`                                                                                                       | none                  | Hearthscale runs no lifecycle hooks of a package.                                                                                                                                           |
| none                                                                                                          | `payment`             | OpenAI's manifest has no price. A listing needs `free`, `optional` or `paid`.                                                                                                               |

### MCP server keys {#mcp-servers}

| OpenAI key                                        | Hearthscale key                        | What changes                                                                                                                                                                                                            |
| ------------------------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `command: "node"`, `args: ["./dist/server.js"]`   | `mcp: [{ "entry": "dist/server.js" }]` | Runs a packaged `.js`, `.cjs` or `.mjs` file with [confined Node APIs](/docs/developers/apps/mcp#bundled). The server can read its package and write its data folder, which is also its home. It cannot start programs. |
| any other `command`, or more than one argument    | none                                   | A local server is one JavaScript file of the package. Bundle a TypeScript server with esbuild for `platform: "node"`. A Python server cannot be ported this way.                                                        |
| `cwd`                                             | none                                   | Resolves the entry from `cwd` and `args`. At runtime, the working folder is the app's data folder. Read package files with `new URL("./app.html", import.meta.url)`.                                                    |
| `env`                                             | `env`                                  | The import keeps the names, not the values. The server reads each value from the app's [secrets](/docs/developers/apps/mcp#secrets).                                                                                    |
| `url`, with `type: "streamable-http"` or `"http"` | `mcp: [{ "url" }]`                     | An `https:` address, or `http:` on this device. The enable card lists the address.                                                                                                                                      |
| `headers`                                         | none                                   | Hearthscale sends none of your headers. Publish a remote server that needs a sign-in as a [connector](/docs/developers/extensions/connectors), which the user signs in to.                                              |
| `type: "sse"`                                     | none                                   | Hearthscale reaches remote servers over Streamable HTTP.                                                                                                                                                                |
| none                                              | `environment.network`                  | Add the hosts your bundled server needs. OpenAI's package does not declare them. Users review each host before enabling.                                                                                                |

`hearthscale pack` includes the entry's whole folder, such as `dist/`, and
the nearest parent `package.json`. Keep view files beside the entry; set
`"type": "module"` for a `.js` ES module.

### Tool and entrypoint keys {#tools-and-entrypoints}

| OpenAI key                                           | Hearthscale key                           | What changes                                                                                                                                                                                                                                  |
| ---------------------------------------------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `_meta["openai/ui"].entrypoints`, `global`           | a surface placed in the `rail`            | One surface of an app takes the rail. A second `global` entrypoint is placed in a tab.                                                                                                                                                        |
| `global` entrypoint `quickAction`                    | `quickActions`                            | `{ "title", "tool", "args" }` from its `title` and its `target`. A quick action has no icon.                                                                                                                                                  |
| `thread` entrypoint                                  | a surface placed in a `tab`               | A new tab lists it under **More tools**.                                                                                                                                                                                                      |
| `file` entrypoint                                    | a surface placed in a `tab`, with `opens` | One surface opens each file extension. The view reads, watches and writes the file through `openai/resource`, as in ChatGPT.                                                                                                                  |
| `settings` entrypoint                                | a surface placed in a `tab`               | Opens from **More tools**. To open it from the app's settings, declare a button in `app.json`.                                                                                                                                                |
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

Models see names prefixed with the app ID; characters outside letters,
digits, `_` and `-` become underscores. For example, `cad.library` becomes
`bits-and-bolts_cad_library`. Names over 64 characters are truncated with a
hash; collisions also get a hash. Servers receive the original tool name.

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

These MCP Apps calls keep their OpenAI names.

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

Views using `window.openai` must move to `@modelcontextprotocol/ext-apps`.
Hearthscale does not provide the older object.
