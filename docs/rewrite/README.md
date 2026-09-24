# The platform rewrite

This folder is the plan for rewriting the platform backend of Hearthscale from
scratch. It is the one exception to the rule that `docs/` holds only
`BACKLOG.md`; it is deleted when the rewrite has shipped.

The rewrite replaces `packages/platform`, `packages/agent`, `packages/app-sdk`,
`apps/hearthp`, the platform half of `packages/contract`, the `bundled/`
folder, Browser, Schedules, Ash, and the desktop's client of the platform. It does not touch the
inference Server (`apps/inference`), the installer, the site, the api, the
design system or the Marketplace's registry, except where a wire shape they
share with the platform changes, and every such place is named.

`main` stays the working product until the merge. The rewrite happens on one
branch, and nothing on `main` changes until the branch passes its last check.

## Why a rewrite and not a refactor

The current platform was the first thing built. It grew one chat window and
then had every later feature bolted onto that window: the turn driver lives in
the HTTP server, one bearer token holds every authority, an app's identity is
its IPC channel but its UI calls arrive as the local surface, tool results are
strings, nothing lets one app find or call another, and the fence around app
code stops at files. The inventory under
`C:\Users\Bebob\hs-verify\plans\rewrite\inventory\` and the three critiques
beside it list about a hundred dead, stale or contradicted items on top of
that. Wrangling that code into the target shape would keep its seams.
Rewriting it keeps its lessons, which the inventory records as "behaviour
worth carrying over" and this plan folds in.

## What the new platform is

One headless daemon, `hearthp`, that any surface attaches to, hosting a
**managed-agents core** that every app builds on: agent definitions in the
manifest, sessions as a state machine over an append-only event log, app
tools that run in the app's own host while the session waits, roots (including memory) as mounted folders,
assets by content, secrets the core holds, skills, per-session budgets, a
single-call model API and an async **job** primitive for text, image, music,
speech and transcription. Apps declare **capabilities** that a catalogue
indexes, so the default agent can find, call and show any installed app, and
suggest an install from the Marketplace. Every call carries a **principal**
with a scope. Authority is created on the machine that hosts the platform.
An app's code runs in an **environment** of a declared kind, `process` now
and `vm` later, behind one seam, and an app whose environment cannot be
enforced on a machine is unavailable there, never quietly downgraded.

## How to read this plan

| File                                               | Holds                                                                                                                                                                         |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`01-architecture.md`](01-architecture.md)         | Process model, packages, layers, principals and authority, environments, the protocol shapes, on disk                                                                         |
| [`02-contract.md`](02-contract.md)                 | The new `packages/contract` platform half: the manifest, the session API routes and scopes, the events, the app channel, the realm bridge, the client package                 |
| [`03-hearthp.md`](03-hearthp.md)                   | `hearthp` module by module, the consent table, and the behaviours carried over from the old code                                                                              |
| [`04-apps.md`](04-apps.md)                         | What an app, a plugin and a connector are now; Ash, Browser and Schedules on the new contract; the five example apps; views; what the VM and the system-input helper need now |
| [`05-desktop-cli-docs.md`](05-desktop-cli-docs.md) | The desktop's new client, the CLI, the documentation pages, release and staging, the api                                                                                      |
| [`06-deletions.md`](06-deletions.md)               | The ledger: every file and behaviour that is deleted, and what replaces it                                                                                                    |
| [`07-order-of-work.md`](07-order-of-work.md)       | The slices, in order, each ending in a product verified by hand in the real client                                                                                            |
| [`08-decisions.md`](08-decisions.md)               | The decisions this plan rests on, the alternative for each, and what is still open                                                                                            |

Repo paths are relative to the repository root. Line numbers refer to commit
`25318373` on `main`, the last commit before the rewrite. A claim marked
**(inventory)** comes from the file-level inventory; **(report)** from the two
research reports under `C:\Users\Bebob\hs-verify\reports\`; **(critique)**
from the three critiques under `C:\Users\Bebob\hs-verify\plans\rewrite\`.

## Ground rules that bind the rewrite

These come from `CLAUDE.md` and are repeated here because every slice is
measured against them.

1. Comments describe the code, never the change. Keep them to constraints the
   code cannot show.
2. No dead code: nothing is written before something calls it, and nothing
   survives its last caller. A field, a route or a method appears in the
   slice that first calls it.
3. No backwards compatibility and no fallback beside a replacement. The app
   contract breaks loudly with a new `api` major. Old data roots are not
   migrated: the daemon refuses a data root of another format, names the
   reason, and the person deletes it or picks a fresh one. A capability the
   machine cannot enforce is unavailable, never approximated.
4. No programmatic tests. Each slice ends with a hand verification in the
   real client, listed in `07-order-of-work.md`.
5. Simplest implementation, grown in layers, foundational seams built properly
   the first time, a working product at the end of every slice.
6. Inference and action stay separate. Runtimes are curated. Levels never ask
   at Auto or Full access. Nothing in code names a fork or a model.

## The nouns

The new platform has a closed list of nouns. Every field is a field on one of
them. A proposal to add a noun must answer: _which sentence in the product
needs the runtime to own this?_

| Noun            | One line                                                                                                                                                                                                   |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Principal**   | Who acts: `surface:<id>`, `app:<id>`, `view:<host>/<app>`, `core`. Carries a scope. A token is how a principal proves itself.                                                                              |
| **Surface**     | A client that shows sessions and answers asks: the desktop, the CLI, later a paired device. Each window or command of one is an attachment with its own id and token, live while its event stream is open. |
| **App**         | An installed package: manifest, state, consent facts, secrets, environment kind. A plugin is an app with no window.                                                                                        |
| **Capability**  | A tool, a view or a skill folder that one app offers to others. Declared in the manifest, indexed by the core.                                                                                             |
| **Grant**       | Durable authority: a principal holds a right on a subject.                                                                                                                                                 |
| **Environment** | Where an app's code runs: kind `process` or `vm`, mounts, network policy, lifetime, and what it can enforce.                                                                                               |
| **Root**        | A folder mounted into an environment under a handle: home, workspace, project, memory, or a folder the person granted.                                                                                     |
| **Session**     | A conversation of one app: a state machine over its log, an agent definition pinned by revision, attached roots, a budget, and, in memory, the attachment that executes its surface commands.              |
| **Entry**       | One numbered line of a session's append-only log, in a domain such as `turn`, `call`, `tool` or `ask`. The log is the event stream.                                                                        |
| **Ask**         | A question a person must answer: a card.                                                                                                                                                                   |
| **Tool**        | A callable the model may propose: a core tool, an app's own tool, a connector's tool, or another app's capability.                                                                                         |
| **Connector**   | An MCP server the core supervises, with per-app grants and pinned tools.                                                                                                                                   |
| **Asset**       | A content-addressed file the core holds: attachments, generated media, spills, outputs.                                                                                                                    |
| **Skill**       | A `SKILL.md` folder, from an app, a package or the person.                                                                                                                                                 |
| **Job**         | An asynchronous generation on a model card: submit, progress, cancel, result assets.                                                                                                                       |
| **Provider**    | A source of model cards: this device's Server, a paired Server, a local runtime, an OpenAI-compatible endpoint. A role picks one card per kind.                                                            |
| **Project**     | A folder plus instructions that groups sessions of one app.                                                                                                                                                |
| **Suggestion**  | A non-blocking proposal the shell shows beside a turn: an install the agent suggested.                                                                                                                     |
| **Terminal**    | A person's own shell in the client, outside every environment.                                                                                                                                             |

Nineteen nouns. Turn, Call, Memory and Credential are not nouns: a turn and
a call are entry domains of a session, memory is a root, and a credential is
a secret on an app **(critique)**. Schedule is not a noun of
the platform at all: schedules belong to the Schedules app, which starts
conversations in other apps like any app may (D10).
