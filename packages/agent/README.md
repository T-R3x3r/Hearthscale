# @hearthscale/agent — the engine

The agent engine (`docs/archive/PLATFORM.md` §12): the loop, the session log,
compaction and the core tools. No listener, no identity, no consent
decisions — who may do what is decided in `@hearthscale/platform`, behind
the `ToolGate` seam this package defines.

## What it holds

| File                | Holds                                                                                                                                                                                             |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/loop.ts`       | `runTurn`: send the conversation, stream the reply, run the tool calls it proposes through the gate, yield steps the caller logs                                                                  |
| `src/types.ts`      | `Tool` (with `mutating`, `outbound` and the publishing `connector`), `ToolRun` (with the `consent` seam a tool body records through), `Harness`, `ToolGate`, `InferenceProvider`, `ImageProvider` |
| `src/session/`      | the append-only log: ids, the global sequence, the JSONL file with its tail scan, the disposable index, the store with repairs and fork                                                           |
| `src/compaction.ts` | `maybeCompact`: a compaction entry once the leaf path outgrows the window; the stored transcript never shrinks                                                                                    |
| `src/tools/`        | `read` (paths and `file:` tokens), `write`, `edit`, `bash` (spills through `run.file`), `create_image`; `edit-match.ts` is edit's matcher                                                         |

## Non-negotiables carried here

- A model's tool-call proposal is output format, never authority; every call
  passes the gate before its body runs.
- A decision a tool body makes is recorded too: `run.consent` yields a
  `consent` step for the call, so a card the level answered inside a body is
  in the log beside the gate's own decisions.
- Nothing rewrites history: rewind is a `leaf` entry, edit and regenerate are
  rewinds plus a new branch, and the abandoned branch stays in the file.
- One line can outgrow the caps: `read` cuts inside an oversized line and
  `bash` keeps an oversized line's tail — neither ever returns a whole 5 MB
  line or nothing.
- Inference is reached only through the provider seam; the loop cannot tell
  local from paired-remote inference apart.
