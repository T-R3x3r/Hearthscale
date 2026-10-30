---
title: Build a tool
description: Declare a tool's input and effects, write its function, report progress and return a result the agent can use.
---

Declare each tool's schema and effects in `app.json`, then export its backend
function. See [Build your first app](/docs/developers/start/first-app) for a
complete example.

## Name and describe the tool {#describe-one-action}

Give each tool one clear purpose. Describe when to call it and what it returns.
Names, including the shared `<app id>_<name>`, must not collide with
[core tools](/docs/developers/apps/agent#tools).

## Define the input and output {#define-the-input}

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

Input is validated before execution. Invalid calls return an error and the
current definition. Describe fields so the model knows what to supply.

```json
"output": {
  "type": "object",
  "properties": { "hits": { "type": "array", "items": { "type": "string" } } },
  "required": ["hits"]
}
```

Structured results must be objects matching `output` when declared. The
schema appears in the model's tool definition; programs, views and other
apps can read the returned fields.

## Declare tool effects (`mutating`, `outbound`) {#declare-effects-honestly}

```json
"mutating": false,
"outbound": true
```

`mutating` declares changes; `outbound` declares data sent off this computer.
Users approve these effects when enabling the app. The
[backend reference](/docs/developers/reference/context#inside-a-tool-body)
lists which APIs require each flag.

Flags apply during active tool calls, not activation, timers or work continuing
after a call ends. The refresh of a sign-in's token, such as in
`ctx.accounts.credential`, can reach the service from any function.

Read-only, non-outbound calls run without review. Other calls follow
[permission levels](/docs/developers/apps/permissions#levels), with lasting
grants honoured at every level. Declare actual effects: sending a message
is not a read-only lookup.

## Write the tool's function {#write-the-body}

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

Keep the context from `activate(ctx)` in a module variable. Omit activation
if no context is needed. Export one function per manifest tool.

| Property             | What it is                                                                                                                                                             |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `run.callId`         | This call's id.                                                                                                                                                        |
| `run.context`        | Who calls and from where: the principal, the origin, its chain, the session, the turn and the call.                                                                    |
| `run.signal`         | Aborts when the user stops the turn. A timeout returns an error to the model but does not abort this signal, so an awaiting function can continue after its call ends. |
| `run.progress(text)` | Shows a line of progress on the tool call in the transcript. Each call replaces the line before.                                                                       |

Pass `run.signal` to cancellable APIs and report real progress. Submitted
[jobs](/docs/developers/apps/jobs) report on the same call. Calls time out
after 120 seconds unless `timeoutMs` overrides it; card waiting time is excluded.

## Return a result {#answer-a-useful-result}

| Return value                      | What it means                                                                                                                                                                  |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A string                          | Text for the model.                                                                                                                                                            |
| `Content[]`                       | Parts: `{ kind: 'text', text }`, `{ kind: 'asset', asset, mediaType, name? }`, `{ kind: 'resource_link', uri, name? }`.                                                        |
| An object                         | The structured result alone. The model reads it as JSON. An object with an array `content` is read as the next form, so return such a result as `{ content: [], structured }`. |
| `{ content, structured?, view? }` | Content parts, an optional structured result, and the declared view used to render it.                                                                                         |

Store files with `ctx.assets.put` and return asset parts. Return data for
views or callers as structured objects. Unsupported content kinds and
non-object structured values are rejected. Text remains readable without a view.

Throw on failure so the model receives the reason. Exclude credentials and
unrelated private data from results and logs.

## Choose who may call the tool (`visibility`) {#visibility}

- Omitted: agents and the app's views.
- `["app"]`: views only; cannot be offered to other apps.
- `["model"]`: agents only; unavailable to views, quick actions, settings
  buttons and `mentions`.
- `["person"]`: only a call that a person's press or key started, in a view
  of any app or in a window, through apps' own code and with no agent on
  its way. Use it for a tool that sends, answers, pays or deletes for the
  person. Offer it in `capabilities.tools` so another app's view can call it
  through that app's backend; no agent sees it.

Agents name tools in `agent.tools`; views use `tools/call`.
View-only tools run on a user click at every level in a full-tab view.
The `@` tool also runs at every level. Other UI calls follow the app's level:
Auto and Full access allow, Supervised asks unless granted. Apps without
agents require lasting grants for mutating or outbound calls.
See [View calls](/docs/developers/views#tools).

## Offer the tool to other apps {#offer-it-to-other-apps}

```json
"capabilities": { "tools": ["report"] }
```

List shared tools in `capabilities.tools`. Unlisted tools stay within the app.
See [Share tools](/docs/developers/apps/capabilities).
