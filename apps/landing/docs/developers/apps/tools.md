---
title: Build useful tools
description: Declare clear inputs, report progress and answer results the agent can use.
---

A tool is a named operation a model can request. Declare it in `app.json` with its input schema and effects, then export its body from the backend. The [first app](/docs/developers/start/first-app) contains a complete example.

## Describe one action

Choose a specific name and description. Explain when the tool should be used and what it answers. Prefer a small operation with a clear result to a tool that takes free-form instructions and does unrelated work.

The names `read`, `write`, `edit`, `find`, `grep`, `bash`, `generate`, `delegate`, `tool_search`, `tool_describe` and `tool_call` belong to Hearthscale's core tools; an app's tool cannot take one. Other apps see an offered tool as `<app id>_<name>`, so that name cannot be a core tool's either.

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

The model sees the schema; the platform does not check the input against it. Check it in the body, and throw a clear error when a field is missing or wrong. Keep string fields required, or put an optional string last: the local runtime's tool-call sampling mishandles an optional string followed by other fields.

`output` declares the shape of a JSON answer, for a tool whose result a [view](/docs/developers/apps/views) or another app reads.

## Declare effects honestly

`mutating` says whether the tool changes anything. `outbound` says whether it sends data off this computer. Both live in the manifest, and the person agrees to them when the app is enabled; the body cannot lower them, and a body that reaches out through `ctx.net` or the browser must belong to a tool declared `outbound`.

They decide when a person is asked. Under the **Supervised** permission level, a tool that neither changes anything nor sends anything runs without a card, and any other tool asks first. **Auto** never asks: it sends a tool that changes something to a review, which runs it or refuses it with a reason the model reads, and runs a tool that only sends data out. **Full access** runs every tool. A tool that sends a message must not call itself a read-only lookup. See [the permission levels](/docs/developers/apps/permissions#levels).

## Write the body

`backend.js` exports one body per declared tool. A body receives the input the model sent and the run:

```javascript title="backend.js"
'use strict';

module.exports = {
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

`ctx` is what `activate(ctx)` received; keep it in a module variable. A body that needs no context, like the first app's, can leave `activate` out.

| Property             | What it is                                                                     |
| -------------------- | ------------------------------------------------------------------------------ |
| `run.callId`         | This call's id.                                                                |
| `run.context`        | Who is calling and from where: the principal, its chain, the session and turn. |
| `run.signal`         | Aborts when the person stops the turn or the call times out.                   |
| `run.progress(text)` | Shows a line of progress on the tool call in the transcript.                   |

Check the signal before slow work and pass it to APIs that take one. Report real stages, not simulated progress. A [job](/docs/developers/apps/jobs) the body submits shows how far it got on the same call. A call may run for 120 seconds unless the manifest sets `timeoutMs`; the time a card it raised waits for the person does not count.

## Answer a useful result

A body answers text, content, or content with more:

| Answer               | What it means                                                                                                                                     |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| A string             | Text for the model.                                                                                                                               |
| `Content[]`          | Parts: `{ kind: 'text', text }`, `{ kind: 'json', json }`, `{ kind: 'asset', asset, mediaType, name? }`, `{ kind: 'resource_link', uri, name? }`. |
| `{ content, view? }` | Content, and the declared view that renders it.                                                                                                   |

A picture or a file goes into the asset store with `ctx.assets.put` and is answered as an asset part, so the transcript shows it and the model can refer to it. Answer JSON as a `json` part when a view or another app reads it. The transcript keeps the content readable whether or not a view renders it.

Throw an error when the operation failed, rather than reporting success because part of it worked. The model reads the message and can react to it. Keep credentials and unrelated private data out of results and logs.

## Offer it to other apps

Every declared tool is one the app's own agents may name. To let other apps call it, list it under `capabilities.tools`; see [the capability bus](/docs/developers/apps/capabilities).
