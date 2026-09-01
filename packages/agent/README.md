# @hearthscale/agent — the engine

The agent engine (`docs/PLATFORM.md` §12): the loop, the session store,
compaction and the core tools. No listener, no identity, no consent
decisions — who may do what is decided in `@hearthscale/platform`, behind
the `ToolGate` seam this package defines.

## What it holds

| File                | Holds                                                                                                                              |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `src/loop.ts`       | `runTurn`: send the conversation, stream the reply, run the tool calls it proposes through the gate, feed the results back, repeat |
| `src/types.ts`      | `Tool` (with `mutating` and `outbound`), `Harness`, `ToolGate`, `InferenceProvider`, `ImageProvider`                               |
| `src/store.ts`      | the session store: one JSON file per session (replaced by the append-only log in Slice 2)                                          |
| `src/compaction.ts` | `maybeCompact` and `contextMessages`: the summary the model sees once history outgrows the window                                  |
| `src/tools/`        | `read`, `write`, `edit`, `bash`, `create_image`; `edit-match.ts` is the edit tool's matcher                                        |

## Non-negotiables carried here

- A model's tool-call proposal is output format, never authority; every call
  passes the gate before its body runs.
- One line can outgrow the caps: `read` cuts inside an oversized line and
  `bash` keeps an oversized line's tail — neither ever returns a whole 5 MB
  line or nothing.
- Inference is reached only through the provider seam; the loop cannot tell
  local from paired-remote inference apart.
