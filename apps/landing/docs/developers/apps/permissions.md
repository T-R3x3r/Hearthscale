---
title: Permissions for extensions
description: Ask for the capabilities and resources your extension actually needs.
---

Hearthscale separates what an app declares from what a person grants it. The manifest's capabilities and disclosures are shown [when the app is enabled](/docs/developers/apps#from-folder-to-running-app); files, connectors and risky tool calls are granted as the app uses them. Keep both narrow enough to explain in plain language.

## Declare capabilities

List a capability in `uses` before you call its part of `ctx`; a capability you do not list is absent from `ctx`.

| Capability       | Gives the app                                             | On the enable card                           |
| ---------------- | --------------------------------------------------------- | -------------------------------------------- |
| `roots`          | `ctx.roots`: ask the person for a folder or file.         |                                              |
| `tools.file`     | `ctx.tools.file(root)`: read, write, edit and find tools. |                                              |
| `tools.image`    | `ctx.tools.image()`: the `create_image` tool.             |                                              |
| `exec`           | `ctx.tools.shell(root)` and `ctx.sandbox`: run programs.  | Runs programs on this computer               |
| `secrets`        | `ctx.secrets`, stored in the system keychain.             | Keeps its own secrets in the system keychain |
| `memory.session` | `ctx.store.sessionGet` and `sessionSet`.                  |                                              |
| `sessions`       | `ctx.sessions`: its own conversations.                    | Reads and continues its own sessions         |
| `sessions.spawn` | Child conversations, in this app or another.              | Starts sessions in another app               |
| `scheduler`      | `ctx.schedule`: its own schedules.                        | Runs on a schedule                           |
| `scheduler.all`  | `ctx.schedules`: every app's schedules.                   | Sees and changes every app's schedules       |
| `notifications`  | `ctx.notify`.                                             | Sends notifications                          |
| `readers`        | `ctx.readers`: read file formats for every app.           | Reads file formats for other apps            |
| `addons`         | Native Node addons in the backend.                        | Loads native code                            |
| `worker`         | Worker threads in the backend.                            | Runs worker threads                          |

Broad capabilities belong in the app they are for. `scheduler.all` suits a schedule manager, not every app that wants a timer.

## Disclose network and files

`disclosures.network` lists the hosts your code talks to. Your interface can connect only to these hosts, the Marketplace scan checks your code against them, and commands run in the sandbox can reach only them.

`disclosures.pathsOutsideDataRoot` lists the only places outside Hearthscale's data the app may reach. Enabling the app gives it read access to each of them.

## Ask for a folder

To write files, or to let the person choose, ask for a root. The answer is an opaque ID, not a path:

```javascript
const root = await ctx.roots.request(
  'Reference documents',
  'Read the documents used to answer questions.',
  'read',
  'folder',
);
if (root === null) return;

const files = await ctx.tools.file(root);
await ctx.agent((agent) => agent.tools.use(...files));
```

This needs `roots` and `tools.file` in `uses`. The person sees a card asking for a folder to read, and picks one. The pick must be inside the app's own data folder or inside a disclosed path; anything else is refused.

Handle `null` as a refusal: the person said no, closed the card, or no window was open to ask. Do not substitute another folder. Ask after activation, from `ctx.onReady` or a tool call, rather than waiting for a person inside the 5-second activation limit.

## Asks while the app runs

Some decisions are made the first time they happen:

- **A tool call.** Under **Supervised**, every tool that changes something or sends data out asks first. **Auto** and **Full access** never ask; Auto reviews commands and file access outside the granted folders and refuses what fails the review.
- **A connector.** The first time an app calls a connector's tool, the person allows that connector for the app, once for all its tools.
- **Your own questions.** Declare a kind under `contributes.askKinds`, then call `ctx.ask({ kind, facts })`. The answer is `{ allow }`.

:::figure{caption="A connector's first use. The yes covers every tool of that connector for this app."}
![A permission card in a conversation: ash wants to use greeting-tools_greet from the greeting-tools connector, with Not now and Allow.](/docs/images/dev-connector-card.jpg)
:::

## Respect the decision

The platform decides consent. A refusal, a cancellation or a missing capability is a real outcome your app must handle.

Keep secrets and the platform token out of `ui.js`: the interface reaches its backend through `AppClient`, which carries the app's identity. A path mentioned in a prompt is not proof that the app may read it. A permission level controls conversation actions; it never lets an extension enable another app, attach a connector or approve a Server connection.
