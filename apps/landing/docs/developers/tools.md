---
title: Build useful tools
description: Define clear inputs, report progress and return results the agent can use.
---

A tool is a named operation the model can request. Declare it in **app.json**, register its schema and body in the backend, then add it to the app's agent or publish it through a connector.

The [first app](/docs/developers/first-app) contains a complete example.

## Describe one action

Choose a specific name and description. Explain when the tool should be used and what it returns. Prefer a small operation with a clear result to a tool that accepts arbitrary instructions and does unrelated work.

Names **read**, **write**, **edit**, **find**, **bash** and **create_image** are reserved core tools.

## Define the arguments

The **p** helpers produce ordinary JSON Schema:

```javascript
parameters: p.object(
  {
    query: p.string('Words to look for in the local index.'),
    limit: p.number('Maximum number of results.'),
  },
  ['query'],
);
```

Make required inputs explicit. Use JSON Schema constraints when a string or number has a narrower valid range. The platform validates tool arguments before execution.

## Declare effects honestly

**mutating** describes whether the tool changes something. **outbound** describes whether it sends data outside the app's local operation.

These flags participate in permission handling. Registration cannot lower the effects declared by the manifest. A tool that sends a message must not describe itself as a read-only lookup.

## Use the run context

The second argument to **execute(args, run)** includes the session ID, call ID, cancellation signal and progress reporting.

```javascript
async execute(args, run) {
  run.signal.throwIfAborted();
  run.progress('Preparing the report…');
  const contents = new TextEncoder().encode('Report for ' + args.name);
  const file = await run.file(contents, 'txt');
  return 'Created ' + file.name + ': ' + file.token;
}
```

This fragment belongs inside a declared tool. It assumes the schema requires **name**. Declare the tool's effects to match its complete operation.

Check cancellation before expensive work and pass the signal to APIs that support it. Report useful stages, not simulated progress.

## Return a useful result

Return a string the agent can use. Identify the output, summarize what happened and include a file token when you created a file. Throw an error when the operation failed; do not report success because part of it worked.

Keep credentials and unrelated private data out of tool results and logs.

## Compose the agent

Inside **ctx.agent**, use **agent.tools.add('tool_name')** for a registered app tool. Prompt layers can be **static**, **session** or **turn**, depending on when their contents change.

Registering a tool alone does not add it to an agent. Publishing a connector and composing an app's own agent are separate choices.
