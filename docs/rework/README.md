# The rework

This folder is the plan for the second pass over the platform rewrite. With
[`docs/ISSUES.md`](../ISSUES.md), it is the exception to the rule that
`docs/` holds only `BACKLOG.md`. Both are deleted when the rework has
shipped, and what stays unbuilt goes into `BACKLOG.md` then.

## Why a rework

The rewrite (merged as `1fdc4514`) gave the platform the right shape: one
headless daemon, api 2, apps in sandboxed environments, the capability bus,
views, realms. The end-to-end test of 2026-09-25 (`docs/ISSUES.md`, 98
findings) and the owner's review found that the shape is right but the
product around it is not finished:

- The chat, the composer and the cards are worse than before the rewrite
  and far from the reference the owner chose (T3 Code).
- The design system is not followed. Rows lost their inset, cards are
  square, fonts and radii vary, the brand gold is used for states, and a
  theme cannot reach half of the components because their look is inline.
- Many features of the old client were not carried over: session titles,
  the sidebar's project filing, the composer's ring and level switch, the
  panel's native icons, previews and mouse buttons, the archive, the
  account button, durable tabs.
- The consent rules do not match the decided rule: Auto raised cards.
- Some platform paths are wrong in ways only a real test shows: the fence
  refuses the app's own workspace, memory lands where the prompt does not
  read it, a schedule made by an agent never runs.

Most of this is targeted local rework on the building blocks the rewrite
made. A few parts are replaced whole: the transcript derivation, the
composer, the permission card, the context sheet, the realm host, and the
settings rows. Nothing is kept for compatibility with the current code.

## Inputs

| Input                                               | Where                                                                         |
| --------------------------------------------------- | ----------------------------------------------------------------------------- |
| Test findings, numbered `#1`-`#98`                  | [`docs/ISSUES.md`](../ISSUES.md), screenshots in [`docs/issues/`](../issues/) |
| The owner's review list, numbered `S1`-`S46`        | [`09-inputs.md`](09-inputs.md), verbatim                                      |
| Research reports (read-only studies of the code)    | `C:\Users\Bebob\hs-verify\rework\research\`                                   |
| The pre-rewrite client, commit `8eef941e`           | `C:\Users\Bebob\hs-verify\rework\old\` (a read-only export)                   |
| T3 Code (MIT), commit `7a12aff4`                    | `C:\Users\Bebob\hs-verify\rework\t3code\`                                     |
| Atomic Chat, Jan, AnythingLLM (for model discovery) | `C:\Users\Bebob\hs-verify\rework\ext\`                                        |

Three findings (#3, #72, #93) are notes that confirm correct behaviour; no
section answers them. Every other finding has a place in the files below.

A claim marked **(report: name)** comes from the research report of that
name; **(old)** from the pre-rewrite tree; **(T3)** from T3 Code. Line
numbers refer to `main` at `f2258375`.

## How to read this plan

| File                                                       | Holds                                                                                                                                                                                    |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`01-design-system.md`](01-design-system.md)               | Tokens, primitives, the lint rules that stop drift, fonts, the reserved accent, scrollbars and schemes in every document                                                                 |
| [`02-chat.md`](02-chat.md)                                 | The transcript, media and the lightbox, message actions, subagents, the composer, its drawers (approvals, questions, suggestions, `/` and `@`), the ring                                 |
| [`03-shell.md`](03-shell.md)                               | Title bar and updates, sidebar, header, model picker and keys, the right panel, realms and views, settings pages, onboarding, start and quit                                             |
| [`04-platform.md`](04-platform.md)                         | `hearthp`: consent levels, the reviewer, the fence, memory, titles, delegation, compaction, the model choice rule, the capability bus, jobs, Schedules support, the CLI                  |
| [`05-server-and-providers.md`](05-server-and-providers.md) | `hearthd` load and job progress and error words, LM Studio and Ollama through their servers, the Providers page                                                                          |
| [`06-apps-and-docs.md`](06-apps-and-docs.md)               | Browser, Schedules, Ash, the test apps; developer and user docs                                                                                                                          |
| [`07-order-of-work.md`](07-order-of-work.md)               | The clean-up R0 and the slices R1 to R13 in order, each ending in a hand check in the real client; the rules every slice follows; the backlog lines this rework closes, corrects or adds |
| [`08-decisions.md`](08-decisions.md)                       | The owner's decisions D1 to D55                                                                                                                                                          |
| [`09-inputs.md`](09-inputs.md)                             | The owner's review list, verbatim, with an `S` number per item and where each item lands                                                                                                 |

## Ground rules

From `CLAUDE.md`, and binding on every slice:

1. Comments describe the code only. They never refer to the old code, the
   rewrite, T3 Code or this plan.
2. No dead code. What a change makes pointless goes in the same slice: old
   components, CSS rules, contract fields, routes, entry types.
3. No backwards compatibility and no fallbacks. The contract breaks loudly
   (the app contract goes to api 3, `04-platform.md` §17); an unset input
   fails with words, it is never replaced by a guess. The silent switches
   the research found (the reviewer and compaction switching from a failing
   utility model to the session's model) are removed. With no utility model
   set, the utility role is the chat model of the same context, shown as
   "Automatic": a stated rule, not a guess (decision D30).
4. No programmatic tests. Each slice ends with a check by hand in the real
   client on this PC, listed in `07-order-of-work.md`.
5. The simplest design that fully meets the requirement; reuse what exists;
   established libraries before new code.
6. Nothing is left without a reader. Every right, contract field, event,
   route and setting this rework adds or keeps has code that reads it in the
   same slice. R13 runs `pnpm dlx knip` over the tree (config in `knip.json`
   at the root) and checks that each entry of `RIGHTS` is read.
7. Inference and action stay separate. Runtimes are curated. Only
   Supervised raises a permission card; Bypass all permissions, the fourth
   level, also removes the sandbox (decision D56). Nothing in code names an app id, a
   fork or a model.

The owner's standing UI rules, which this rework makes checkable
(`01-design-system.md`):

8. Every visual value comes from a design-system token. A theme can change
   every radius, inset, font and colour.
9. One font. Monospace only for machine text: code, commands, paths,
   hashes.
10. The brand gold, the default theme's accent, is for the mark, primary
    actions, the update marks, links and a switch in its on state; a
    colourway changes it for all of them. The focus ring stays as it is,
    Stop is red, and states use their own colours: failed is red (decision
    D15).
11. No middle dot (`" · "`) between values, anywhere a person reads.
12. The product is for people who know nothing about AI. Technical detail
    (tool ids, schemas, token layers, cron text, raw paths) is hidden behind
    a disclosure or said in plain words.
13. What the old client did well comes back as it was, fitted to the new
    architecture.

## What changes in the architecture

Most of the rewrite's structure stays. These are the structural changes:

| Area          | Now                                                                                 | After                                                                                                                                                               |
| ------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Transcript    | `rows.ts` makes one row per entry; one open line per tool call                      | A two-step derivation (work entries, then timeline rows) with grouped runs, one live row, a turn fold, media rows (`02-chat.md` §2)                                 |
| Asks          | `.hs-card-layer` over the window, `AskCard` + `PermissionCard` with inline styles   | One `AskPanel`, docked on the composer, docked on an own app's composer through `client.asks.anchor`, or floating in the inner window (`02-chat.md` §7)             |
| Composer      | textarea + `+` + send; level, model and meter elsewhere                             | `ComposerSurface`: dock, shelf, editor, footer with level, attach, ring, send and stop (`02-chat.md` §6); the model picker stays in the header (`03-shell.md` §3.1) |
| Design system | tokens without spacing; hand-built rows; inline looks                               | spacing and geometry tokens, primitives that own their geometry, ESLint and stylelint rules (`01-design-system.md`)                                                 |
| Realm host    | `WebContentsView` over the window                                                   | a sandboxed `<webview>` in the page, so menus, cards and drags work over app pages (`03-shell.md` §6; decision D1)                                                  |
| Consent       | strictest level over the call chain; origin gate on a cookie guess                  | the level of the conversation's app; no origin gate (`04-platform.md` §1)                                                                                           |
| Memory        | the model writes files under the memory root                                        | a `memory` core tool owns the layout (`04-platform.md` §5)                                                                                                          |
| Model choice  | four rules, and silent switches to the session's model                              | one `choose(kind, context)` in the daemon, visible to every surface (`04-platform.md` §8)                                                                           |
| Plugins       | every plugin's tools reach every agent, and every app's panels show in every window | a plugin is attached to apps; one switch per app gives its agent the tools and its window the panels (`04-platform.md` §14.1)                                       |
| Jobs          | only images are jobs with progress                                                  | every kind is a Server render job with a fraction (`05-server-and-providers.md` §1)                                                                                 |

## Nouns

The rewrite's nouns stay (`01-architecture.md` of the rewrite plan, in git
history before `bbdba76a`). This rework adds no noun. It adds entry parts
(`file`, `skill` in a user message), a tool (`memory`), a root kind
(`file`), the plugin attachment beside the connector bindings, and the
fields named in `04-platform.md` §17.
