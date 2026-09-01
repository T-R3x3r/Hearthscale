# @hearthscale/harness — the agent runtime

The TypeScript agent runtime, today hosted in the desktop app's main process
and consumed by `apps/desktop`. It becomes the `hearthp` daemon: `docs/PLATFORM.md`
§13 splits it into `packages/agent` (the loop, prompt composition, the session
log, tools, readers, compaction) and `packages/platform` (identity, grants, the
consent broker, the app and connector supervisors, the sandbox seam, the Hono
app, the event log, the transport worker) in Slice 1.

## What it holds

| File                             | Holds                                                                                                                                                 |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/loop.ts`                    | `runTurn`: send the conversation, stream the reply, run the tool calls it proposes through the policy, feed the results back, repeat                  |
| `src/types.ts`                   | `Tool`, `Harness`, `PermissionPolicy`, `ConsentRequest`, `InferenceProvider`, `ImageProvider`                                                         |
| `src/events.ts`                  | the turn event vocabulary the SSE stream carries; Node-free so the renderer imports it                                                                |
| `src/provider.ts`                | `LoopbackProvider`: the inference contract spoken to `hearthd` on loopback                                                                            |
| `src/policy.ts`, `src/grants.ts` | silent reads, consented mutations; durable folder grants for `write` and `edit`                                                                       |
| `src/store.ts`                   | the session store: one JSON file per session (replaced by the append-only log in Slice 2)                                                             |
| `src/server.ts`                  | the session API: Hono on loopback, one bearer token, sessions, consent, grants, plugins, files, SSE                                                   |
| `src/plugins.ts`                 | the plugin host: scans `<shared>/plugins/<id>/`, loads each enabled plugin's harness half in-process (replaced by one forked host per app in Slice 3) |
| `src/mcp.ts`                     | local MCP servers from `mcp.json`, joined into the tool set (replaced by the connector supervisor in Slice 4)                                         |
| `src/tools/`                     | `read`, `write`, `edit`, `bash`, `create_image`                                                                                                       |
| `dev/serve.ts`                   | the dev runner: the session server on a fixed port with the token `dev`                                                                               |

## Non-negotiables carried here

- Silent reads, consented mutations; every mutating or outbound action asks
  unless a user-created durable grant covers it.
- Inference is reached only through `@hearthscale/contract`'s provider seam;
  swapping local for paired-remote inference changes nothing else.
- A model's tool-call proposal is output format, never authority.

## Traps

- `packages/harness/src/events.ts` must stay free of Node imports; the
  renderer imports it directly.
- The dev runner and the desktop app share the same data root
  (`%LOCALAPPDATA%\Hearthscale\desktop`); never run both against it at once.
