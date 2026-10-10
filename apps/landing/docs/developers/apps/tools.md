---
title: Build useful tools
description: Declare clear inputs, report progress and answer results the agent can use.
---

A tool is a named operation a model can request. Declare it in `app.json` with its input schema and effects, then export its body from the backend. The [first app](/docs/developers/start/first-app) contains a complete example.

## Describe one action

Choose a specific name and description. Explain when the tool should be used and what it answers. Prefer a small operation with a clear result to a tool that takes free-form instructions and does unrelated work.

The names `read`, `write`, `edit`, `find`, `grep`, `bash`, `bash_wait`, `exec`, `exec_wait`, `generate`, `spawn_agent`, `message_agent`, `wait_agents`, `stop_agent`, `finish`, `ask`, `memory`, `tool_search`, `tool_call` and `workspace_open` belong to Hearthscale's [core tools](/docs/developers/apps/agent#tools); an app's tool cannot take one. Other apps see an offered tool as `<app id>_<name>`, so that name cannot be a core tool's either.

## Define the input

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

The model sees the schema, and Hearthscale checks every call against it before the body runs. A call that does not fit is refused with what is wrong and the tool's definition as it is now, so the model can fix the call; the body only receives input that fits. Describe each field, since the description is what the model reads.

`output` is the object schema of the tool's structured result:

```json
"output": {
  "type": "object",
  "properties": { "hits": { "type": "array", "items": { "type": "string" } } },
  "required": ["hits"]
}
```

A tool that declares it answers one object that matches it, and an answer that does not match is refused. The model sees the result's type in the tool's definition, a [program](/docs/developers/apps/agent#programs) reads its fields directly, and a [view](/docs/developers/views) or another app reads the object.

## Declare effects honestly

`mutating` says whether the tool changes anything. `outbound` says whether it sends data off this computer. Both live in the manifest, and the person agrees to them when the app is enabled; the body cannot lower them. A body that reaches out through `ctx.net`, `ctx.oauth.login`, `ctx.peers.send` or a `ctx.surface.command` other than `show` must belong to a tool declared `outbound`, and a body that calls `ctx.fs.write`, `edit` or `export`, `ctx.exec.run`, or `ctx.sessions.create` or `send` must belong to a tool declared `mutating`; any other is refused with words that name the missing flag.

The flags declare what a body does, for the permission level and for the person; they are not a fence around your backend: `activate`, timers and a body's requests after its call has ended run with no flag, and `ctx.oauth.token` and `ctx.oauth.logout` may reach the service from any body, for a refresh and for a revocation.

They decide when a person is asked. Under the **Supervised** permission level, a tool that neither changes anything nor sends anything runs without a card, and any other tool asks first. **Auto** never asks: it runs a tool that only reads with no review, and sends any other tool to a review, which runs it or refuses it with a reason the model reads. **Full access** runs every tool. When another app calls a tool you offer, the person can allow it always on its card; it then runs with no card and no review at every level. A tool that sends a message must not call itself a read-only lookup. See [the permission levels](/docs/developers/apps/permissions#levels).

## Write the body

`backend.js` exports one body per declared tool. A body receives the input the model sent and the run:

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

`ctx` is what `activate(ctx)` received; keep it in a module variable. A body that needs no context, like the first app's, can leave `activate` out. See [the backend API](/docs/developers/reference/context) for everything `ctx` offers.

| Property             | What it is                                                                                                                                           |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `run.callId`         | This call's id.                                                                                                                                      |
| `run.context`        | Who is calling and from where: the principal, the origin, its chain, the session, the turn and the call.                                             |
| `run.signal`         | Aborts when the person stops the turn. A call that times out fails for the model without it: a body that awaits something runs on, outside the call. |
| `run.progress(text)` | Shows a line of progress on the tool call in the transcript; each call replaces the line before.                                                     |

Check the signal before slow work and pass it to APIs that take one. Report real stages, not simulated progress. A [job](/docs/developers/apps/jobs) the body submits shows how far it got on the same call. A call may run for 120 seconds unless the manifest sets `timeoutMs`; the time a card it raised waits for the person does not count.

## Answer a useful result

A body answers text, content, a structured object, or content with more:

| Answer                            | What it means                                                                                                                                                                  |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A string                          | Text for the model.                                                                                                                                                            |
| `Content[]`                       | Parts: `{ kind: 'text', text }`, `{ kind: 'asset', asset, mediaType, name? }`, `{ kind: 'resource_link', uri, name? }`.                                                        |
| An object                         | The structured result alone. The model reads it as JSON. An object with an array `content` is read as the next form, so answer such a result as `{ content: [], structured }`. |
| `{ content, structured?, view? }` | Content, the structured result beside it, and the declared view that renders it.                                                                                               |

A picture or a file goes into the asset store with `ctx.assets.put` and is answered as an asset part, so the transcript shows it and the model can refer to it. Answer data that a view, a program or another app reads as the structured result, and declare its `output`. A part of another kind, or a structured result that is not one object, is refused. The transcript keeps the content readable whether or not a view renders it.

Throw an error when the operation failed, rather than reporting success because part of it worked. The model reads the message and can react to it. Keep credentials and unrelated private data out of results and logs.

## Tools for your views {#visibility}

`visibility`, as MCP Apps names it, says who may call a tool: `model`, the agents, and `app`, your app's own views. Without it, both may: your agent names the tool in `agent.tools`, and a view calls it with `tools/call`. `["app"]` makes it a tool for your views alone: no agent sees it, and no other app can be offered it. This is how a view asks the backend for anything it computes for the view alone. `["model"]` keeps a tool from your views, so a quick action, a settings button or `mentions` cannot name it either.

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

A tool for your views that changes something or reaches out runs on the person's click inside a view that fills a tab, at every level, because the person accepted it with the app; see [Call a tool](/docs/developers/views#tools). The `@` list runs its tool at every level too. A [quick action](/docs/developers/apps/surfaces#quick-actions) and a [settings button](/docs/developers/apps/settings) are the person's own act as well: they run a tool for your views at every level in the same way, and any other tool at the app's level: one that changes something or reaches out runs at Full access and Auto, asks once at Supervised, and in an app with no agent runs only when the person allowed it always.

## Offer it to other apps

Every declared tool is one the app's own agents may name, unless only its views may call it. To let other apps call it, list it under `capabilities.tools`; see [the capability bus](/docs/developers/apps/capabilities).
