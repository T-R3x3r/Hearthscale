---
title: Build a tool
description: Declare a tool's input and effects, write its function, report progress and return a result the agent can use.
---

A tool is a named action the model can request. Declare it in `app.json` with its input schema and effects, then export its function from the backend. The [first app](/docs/developers/start/first-app) has a complete example.

## Name and describe the tool {#describe-one-action}

Choose a specific name and description. Say when the model should use the tool and what it returns. Prefer a small action with a clear result to a tool that takes free-form instructions and does unrelated work.

These names belong to Hearthscale's [core tools](/docs/developers/apps/agent#tools), and your app's tool cannot take one: `read`, `write`, `edit`, `find`, `grep`, `bash`, `bash_wait`, `exec`, `exec_wait`, `generate`, `spawn_agent`, `message_agent`, `wait_agents`, `stop_agent`, `finish`, `ask`, `memory`, `tool_search`, `tool_call` and `workspace_open`. The check stops with an error such as `tool "read" takes a core tool's name`.

Other apps see an offered tool as `<app id>_<name>`, so that full name cannot be a core tool's name either.

## Define the input and output {#define-the-input}

`input` is the JSON Schema the model sees:

```json
"input": {
  "type": "object",
  "properties": {
    "query": { "type": "string", "description": "Words to look for in the local index." },
    "limit": { "type": "number", "description": "How many results at most." }
  },
  "required": ["query"]
}
```

Hearthscale checks every call against the schema before the function runs. If the input does not match, Hearthscale returns an error and the current tool definition so the model can correct the call. Your function receives only validated input. Describe each field, because the model reads the descriptions.

`output` is the object schema of the tool's structured result:

```json
"output": {
  "type": "object",
  "properties": { "hits": { "type": "array", "items": { "type": "string" } } },
  "required": ["hits"]
}
```

A tool that declares `output` returns one object that matches it, and Hearthscale refuses a result that does not match. The model sees the result's type in the tool's definition. A [program](/docs/developers/apps/agent#programs) reads its fields directly, and a [view](/docs/developers/views) or another app reads the object.

## Declare tool effects (`mutating`, `outbound`) {#declare-effects-honestly}

```json
"mutating": false,
"outbound": true
```

`mutating` says whether the tool changes anything. `outbound` says whether it sends data off this computer. Both live in the manifest, and the user agrees to them when they enable the app. The function cannot override these declarations.

Hearthscale checks these flags for calls made inside the function:

- Reaching out through `ctx.net`, `ctx.oauth.login`, `ctx.peers.send`, or a `ctx.surface.command` other than `show`, needs the tool declared `outbound`.
- Calling `ctx.fs.write`, `edit` or `export`, `ctx.exec.run`, or `ctx.sessions.create` or `send`, needs the tool declared `mutating`.

If the tool lacks the flag, Hearthscale refuses the call with an error that names it, such as `capability.denied: this tool is not declared outbound`.

These flags describe the tool's effects for permission decisions and for the user. They apply while a tool call is active, rather than to the whole backend. Requests from `activate`, timers or a function whose call has ended are not subject to a tool's flags. `ctx.oauth.token` and `ctx.oauth.logout` may reach the service from any function, to refresh and to revoke a sign-in.

The flags decide when the user is asked:

- Under **Supervised**, a tool that neither changes anything nor sends anything runs without a card. Any other tool asks first.
- **Auto** never asks. It runs tools with both flags set to `false` without review. It sends any other tool to a review, which runs it or refuses it with a reason the model reads.
- **Full access** runs every tool.

When another app calls a tool you offer, the user can allow it always on its card. It then runs with no card and no review at every level. A tool that sends a message must not call itself a read-only lookup. See [Permission levels](/docs/developers/apps/permissions#levels).

## Write the tool's function {#write-the-body}

Export a default object from `backend.js` with one function per declared tool under `tools`. Each function receives validated input and a `run` object:

```javascript title="backend.js"
let ctx;

export default {
  activate(context) {
    ctx = context;
  },
  tools: {
    async report(input, run) {
      run.signal.throwIfAborted();
      run.progress('Preparing the report…');
      const text = 'Report for ' + input.name;
      const asset = await ctx.assets.put(text, 'text/plain', 'report.txt');
      return [
        { kind: 'text', text: 'Wrote the report.' },
        { kind: 'asset', asset, mediaType: 'text/plain', name: 'report.txt' },
      ];
    },
  },
};
```

`ctx` is what `activate(ctx)` received. Keep it in a module variable. A function that needs no context, like the first app's, can leave `activate` out. See [the backend API](/docs/developers/reference/context) for everything `ctx` offers.

| Property             | What it is                                                                                                                                                             |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `run.callId`         | This call's id.                                                                                                                                                        |
| `run.context`        | Who calls and from where: the principal, the origin, its chain, the session, the turn and the call.                                                                    |
| `run.signal`         | Aborts when the user stops the turn. A timeout returns an error to the model but does not abort this signal, so an awaiting function can continue after its call ends. |
| `run.progress(text)` | Shows a line of progress on the tool call in the transcript. Each call replaces the line before.                                                                       |

Check the signal before slow work, and pass it to APIs that take one. Report real stages, not made-up progress. A [job](/docs/developers/apps/jobs) the function submits shows its progress on the same call.

A call may run for 120 seconds unless the manifest sets `timeoutMs`. The time a card it raised waits for the user does not count.

## Return a result {#answer-a-useful-result}

Your function can return text, content parts, a structured object, or a combination:

| Return value                      | What it means                                                                                                                                                                  |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A string                          | Text for the model.                                                                                                                                                            |
| `Content[]`                       | Parts: `{ kind: 'text', text }`, `{ kind: 'asset', asset, mediaType, name? }`, `{ kind: 'resource_link', uri, name? }`.                                                        |
| An object                         | The structured result alone. The model reads it as JSON. An object with an array `content` is read as the next form, so return such a result as `{ content: [], structured }`. |
| `{ content, structured?, view? }` | Content parts, an optional structured result, and the declared view used to render it.                                                                                         |

Put a picture or a file in the asset store with `ctx.assets.put`, and return it as an asset part. The transcript then shows it, and the model can refer to it. Return data that a view, a program or another app reads as the structured result, and declare its `output`.

Hearthscale rejects unsupported content kinds and structured results that are not objects. The transcript keeps the content readable whether or not a view renders it.

Throw an error when the action failed, rather than report success because part of it worked. The model reads the message and can react to it. Keep credentials and unrelated private data out of results and logs.

## Choose who may call the tool (`visibility`) {#visibility}

```json
{
  "name": "listing",
  "title": "List the schedules",
  "description": "The schedules the view shows.",
  "input": { "type": "object" },
  "mutating": false,
  "outbound": false,
  "visibility": ["app"]
}
```

`visibility` uses MCP Apps values: `model` for agents and `app` for your app's views. If omitted, both can call the tool. Your agent names the tool in `agent.tools`, and a view calls it with `tools/call`.

- `["app"]` makes it a tool for your views alone. No agent sees it, and no other app can be offered it. Use it for backend operations needed only by your UI.
- `["model"]` keeps the tool from your views, so a quick action, a settings button or `mentions` cannot name it either.

A view-only tool that changes something or sends data out runs at every level on the user's click inside a view that fills a tab, because the user accepted it with the app. See [Call a tool](/docs/developers/views#tools). The `@` list runs its tool at every level too.

A [quick action](/docs/developers/apps/surfaces#quick-actions) and a [settings button](/docs/developers/apps/settings) are the user's own act as well. They run view-only tools at every level in the same way. They run any other tool at the app's level. A tool that changes something or sends data out runs at Full access and Auto. Supervised asks for each call unless a lasting grant covers it. In an app with no agent, the tool runs only with a lasting grant.

## Offer the tool to other apps {#offer-it-to-other-apps}

```json
"capabilities": { "tools": ["report"] }
```

Your app's agents may name every tool you declare, unless only its views may call the tool. To let other apps call a tool, list it under `capabilities.tools`. See [Share tools with other apps](/docs/developers/apps/capabilities).
