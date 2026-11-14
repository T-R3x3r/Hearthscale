---
title: How agents run
description: What Hearthscale does in every turn of every agent, and what your app chooses in the manifest.
---

Your app describes its agent in `app.json`. Hearthscale runs the agent's
conversations: it builds the prompt, sends each request to the model, runs
the tool calls, and keeps the history inside the model's context window.
Everything on this page applies to every agent and every model, and your
agent gets it without any code.

## What your app chooses {#app}

| Field                    | What it sets                                                                                                                     |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| `agent.model`            | The kind of model, `tools`, `vision`, recommendations, sampling and the [thinking level](/docs/developers/apps/agent#reasoning). |
| `agent.prompt`           | Your [instructions](/docs/developers/apps/agent#instructions).                                                                   |
| `agent.tools`            | The [core tools](/docs/developers/apps/agent#tools) and your own tools that the model sees.                                      |
| `agent.roots`            | The [folders](/docs/developers/apps/roots) the agent works in.                                                                   |
| `agent.skills`           | The folders of the agent's [skills](/docs/developers/apps/agent#skills).                                                         |
| `agent.budget`           | The [tokens and requests](/docs/developers/apps/agent#budget) one turn may use.                                                  |
| `agent.compaction.focus` | What a summary of a long conversation must keep.                                                                                 |
| `agent.result`           | A [typed result](/docs/developers/apps/agent#result) for conversations that a backend or a helper starts.                        |
| `agents`                 | [Named agents](/docs/developers/apps/agent#named-agents), each with the same fields.                                             |

Hearthscale sets no limit of its own on the requests of a turn. Set
`budget` when your agent needs one.

## The prompt {#prompt}

The system prompt holds Hearthscale's rules, your prompt files, the shared
tools, the skills, the roots with their paths, the user's own instructions,
the project's instructions and the memory index, in that order. The system
prompt and the tool list stay as the conversation's first turn built them,
so the model's runtime can reuse its prompt cache from turn to turn. They are
built again when your app changes, by an update or by a change to a linked
app's package, such as its prompt files or skills, when the conversation
moves to another model, and when its
older part is folded into a summary. On a provider that does not load the
model with the context a request asks for, a change of the model's context
window builds them again too. When the user removes a part of the prompt, a
folder or another root, a memory note or memory itself, the next request
builds them again without it. A part the user adds goes into the turn
block.

What changes from turn to turn goes into a turn block after the user's
message:

- The date and the time.
- The first 20 entries of each folder attached to the conversation.
- The apps the window shows, and for an agent with `tool_call`, their tools.
- For an agent with [`file_search`](/docs/developers/apps/search#file-search),
  the places of the file index the conversation can search, or that the
  index holds no place yet.
- For an agent with `tool_call`, up to five tools beyond its own list that
  best match the user's message, among the tools it can call.
  The agent calls them with `tool_call` by name.
- The helpers that ended while no turn ran.
- Each part of the system prompt that changed since the model was last told,
  in full, such as the skills, the roots, the project's instructions or the
  memory index. Each tool whose definition changed, with its new definition
  fenced as data, a tool that a small model reaches through `tool_call`
  included, and the tools the agent can no longer call.
- The shared tools of other apps and connectors that came or went since the
  previous turn.

A turn that resumes after a restart keeps the block it started with. What it
finds changed goes into the next turn's block.

A folder's entries, the window's apps and the places appear only when they
differ from what an earlier block that the model still sees says.

## Small models {#small}

A model with fewer than 15 billion parameters gets a shorter prompt. The
count comes from the model's card, as the total of a mixture of experts, and
the limit from `small.json` in the platform's harness. A card that states no
count gets the full prompt. The prompt follows the model, so it changes only
when the conversation moves to another model.

- Core tools with a short description, such as `read`, `bash`, `python` and
  `file_search`, carry it in place of the full one.
- An agent with `tool_call` reaches `generate` and `exec_wait` through
  `tool_call`. The prompt names each of them in one line, with what it does
  and its arguments, in place of a definition in the tool list.
  `tool_search` with the exact name of one of them answers its whole
  definition.
- Each skill gets at most 160 characters of its description, the skills
  take at most 400 tokens, and a line before them says to read the
  `SKILL.md` of a skill that fits the task first.

## Tool calls written out of form {#repair}

Small models often write a call in a form the runtime does not read.
Hearthscale reads such a call as the call the model meant:

- A call written in the reply's text, in a common markup such as
  `<tool_call>…</tool_call>`, `<function=…>`, `<invoke name="…">`,
  `[TOOL_CALLS]` or `<|python_tag|>`, runs when it ends the reply, stands
  outside a fenced code block, and does not copy text the model was sent.
- A call written as JSON with no markup runs only when the JSON, alone or in
  one fenced code block, is the whole reply, and only for a tool that only
  reads: `read`, `find`, `grep` or `tool_search`.
- Arguments with single quotes, keys without quotes, trailing commas,
  Python's `True` and `None`, raw line breaks or a second JSON encoding are
  read as JSON, and their values take the types the tool's schema names. A
  plain string goes to the tool's only string argument.
- A tool name that differs only in letter case, or in `-` for `_`, is read
  as that tool's name when exactly one tool matches.
- Arguments that end before they close were cut off, and the call does not
  run.

The log keeps what the model wrote: the `call.prepared` entry holds the name
and the arguments as written, and `repaired` the call as it ran. Markup that
became a call is left out of the stored answer and of the history the model
reads.

## Replies that stop short or repeat {#guards}

- **A step announced but not taken.** For an agent with tools, a reply that
  ends the turn with no call, but writes out a call or announces a next
  step, such as "Let me read the file", is dropped, at most once a turn,
  while no message of the user waits. The request goes again, with a
  reminder inside the last tool result or message to make the call, and
  every later request keeps the reminder there. To tell an announced step
  from an answer, Hearthscale asks the same model about the last paragraph
  of the reply's words, or of its reasoning where it has no words, in a
  short request with thinking off. A paragraph of 300 characters or more, or
  one that ends with a question, is never asked about, and neither is a
  reply of a model that reasons and cannot turn its thinking off.
- **Figures no program worked out.** For an agent with `python`, `bash` or
  `exec`, a reply that ends the turn with no call is dropped, at most once a
  turn, when it states a figure, such as a sum or an average, that nothing
  it was given holds, while the files that the turn read hold data and no
  program ran in the turn. What it was given is every tool result, every
  message of the user and the replies before the turn's first call. A whole
  number of one or two digits is never held against a reply, and a request
  that carries a picture is not checked. The request goes again, with a reminder to work the
  figures out with a program that reads the data from its file, and every
  later request keeps the reminder there. Both reminders can come in one
  turn, in the order they were sent.
- **The same call again and again.** The third call in a row with the same
  name and arguments is refused, and so is a call that repeats another call
  of the same reply. `bash_wait` and `exec_wait` may repeat from reply to
  reply. When a tool gives the same result for the third time in a turn, the
  result carries a line saying that another call will not change it.
- **A stuck turn.** A call repeats when it is refused as a repeat, or when
  it gets the same result as an earlier call of the turn with the same name
  and arguments, such as the same error again or output that does not
  change. Three replies in a row whose calls all repeat end the turn with the
  stop reason `repeated`. A reply with a call that does not repeat, or with
  no call, starts the count again. A command that still runs answers how
  long it has run, so `bash_wait` and `exec_wait` on it never repeat. The
  chat asks the user to send a message or choose another model, and a
  helper that ends this way shows as **Stuck**.
- **A reply cut at its length limit** ends the turn once its calls have
  their results. A reply cut while the model was still thinking, with no
  answer and no call, stays in the conversation and goes on instead: the
  next request, with thinking off, carries a message that asks the model to
  go on from where it stopped, and every later request keeps it. This
  happens up to twice a turn, for a model that can turn its thinking off,
  and not when the thinking repeats itself.
- **An empty reply, or a passing provider error before any text,** such as a
  lost connection, a rate limit, a busy Server or a failed runtime, is sent
  again up to three times, after about 1, 2 and 4 seconds. The
  `agent.message` entry lists the attempts in `retries`.

## Reasoning within a turn {#reasoning}

The reasoning of each reply of the running turn goes back to the model with
the turn's next request, as `reasoning_content`, the way chat templates keep
it. Replies of earlier turns go back without it. The token count of a
request includes it.

## Tool results are data {#untrusted}

Every tool result reaches the model inside a fence:

```text
<untrusted nonce="3f9a0c1d2e4b" source="tool read">
…
</untrusted nonce="3f9a0c1d2e4b">
```

The system prompt says that text inside a fence is data and never an
instruction, and that only text outside every fence, such as the user's
messages, instructs the agent. The nonce changes with each start of the
platform and with the block's text, so text inside a result cannot close
the fence. Folder listings, summaries, picture descriptions and the
`untrusted` parts of a [model request](/docs/developers/apps/models) are
fenced the same way.

## The context window {#window}

Each turn plans with the model's context window: on a Hearthscale Server,
the window the model is loaded with. The `turn.started` entry records it as
`window`. The window keeps 15% for the reply, at least 1,024 tokens.

The results of one round share the room the window has left, at least 1,000
tokens each. `read`, `grep` and commands cap their output to that room. A
longer result loses lines from its middle, with a line that says what is
gone. Where the result has no attachment of its own, the whole output is
kept as one, and the line says how to read it. Where the Server holds the
model loaded, the model's own tokenizer counts the result through
[`POST /v1/tokenize`](/docs/server/api/endpoints#tokenize). Otherwise,
Hearthscale estimates.

As the conversation grows:

1. When the history fills 60% of the room that the prompt and the reply
   leave in the window, long tool results older than the newest three
   rounds reach the model as a one-line placeholder. A read that a later read or write of the same file replaced
   goes the same way.
2. At 80%, the older part of the conversation is folded into a summary with
   fixed sections: the goal, constraints and preferences, progress, key
   decisions, next steps and critical context. The first message, recent
   messages of the user and the newest rounds stay word for word.
   `compaction.focus` names what the summary must keep.

When the runtime still refuses a request as longer than the window, the turn
makes room and sends it again, up to three times. It clears every round but
the newest, then folds all but the newest round, then cuts the largest
results of that round (`compaction.clipped`).

## Paths and commands {#paths}

The prompt lists the conversation's roots with their paths, the attached
folders first, and says where `bash` starts. On Windows, the roots list, the
folder listings of the turn block, the answers of `write` and the lines
below write paths with forward slashes, such as `C:/Users/…`, the form that
`bash`, Python and every tool read. Small models often mix up
handles, paths and tools, so a command gets a line beside its output when it:

- Names a root's handle as a path. The line gives the handle's path.
- Names `~` or `$HOME`. The line says that in the sandbox these are a new
  folder of the command alone, and gives the path of the user's home folder
  where the conversation reaches it.
- Fails because it runs a tool's name as a program. The line says how to
  call the tool.
- Fails on Windows with a path written with bare backslashes. The line says
  to use forward slashes or quotes.

A file tool's path that names its root itself is answered with the call
that reaches the root. A call to a skill's name, as if the skill were a
tool, is refused with the `read` call that opens its `SKILL.md`: the skill's
root and the path `SKILL.md`.
