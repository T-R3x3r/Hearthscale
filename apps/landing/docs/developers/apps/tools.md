---
title: Build useful tools
description: Define clear inputs, report progress and return results the agent can use.
---

A tool is a named operation the model can request. Declare it in `app.json`, then register its argument schema and body in the backend. The [first app](/docs/developers/start/first-app) contains a complete example.

## Describe one action

Choose a specific name and description. Explain when the tool should be used and what it returns. Prefer a small operation with a clear result to a tool that takes free-form instructions and does unrelated work.

The names `read`, `write`, `edit`, `find`, `bash` and `create_image` belong to Hearthscale's core tools. An app with an agent cannot use them.

## Define the arguments

The `p` helpers produce ordinary JSON Schema:

```javascript
parameters: p.object(
  {
    query: p.string('Words to look for in the local index.'),
    limit: p.number('Maximum number of results.'),
  },
  ['query'],
);
```

There are helpers for `string`, `number`, `boolean`, `array` and `object`. For anything else, such as an `enum` or an `integer`, write the JSON Schema yourself.

The model sees the schema, but the platform does not check the arguments against it. Check them in the body, and throw a clear error when one is missing or wrong.

## Declare effects honestly

`mutating` says whether the tool changes anything. `outbound` says whether it sends data off this computer. Both live in the manifest, and the person agrees to them when the app is enabled; registration cannot lower them.

They decide when a person is asked. Under the **Supervised** permission level, a tool that neither changes anything nor sends anything runs without a card, and any other tool asks first. **Auto** and **Full access** never ask. A tool that sends a message must not call itself a read-only lookup.

## Use the run context

The second argument to `execute(args, run)` describes the call:

```javascript
async execute(args, run) {
  run.signal.throwIfAborted();
  run.progress('Preparing the report…');
  const contents = new TextEncoder().encode('Report for ' + args.name);
  const file = await run.file(contents, 'txt');
  return 'Created ' + file.name + ': ' + file.token;
}
```

| Property               | What it is                                                                      |
| ---------------------- | ------------------------------------------------------------------------------- |
| `run.sessionId`        | The conversation the call belongs to.                                           |
| `run.callId`           | This call's ID.                                                                 |
| `run.signal`           | Aborts when the person stops the turn or the call times out.                    |
| `run.progress(text)`   | Shows a line of progress on the tool call in the transcript.                    |
| `run.file(bytes, ext)` | Saves a file into the conversation and answers `{ name, token }`.               |
| `run.artifact(path)`   | Shows one `.html` file the caller can read as a document in the Artifact panel. |

Check the signal before slow work and pass it to APIs that take one. Report real stages, not simulated progress.

## Return a useful result

Return a string the agent can use: what happened, what came out, and the file token when you made a file, so the model can refer to it. Any other value is turned into JSON.

Throw an error when the operation failed, rather than reporting success because part of it worked. The model reads the message and can react to it. Keep credentials and unrelated private data out of results and logs.

A call may run for 120 seconds unless the manifest sets `timeoutMs`.

## Offer it to the agent

Every registered tool is offered to the app's own agent. To offer it to other apps as well, publish it as a [connector](/docs/developers/extensions/plugins).
