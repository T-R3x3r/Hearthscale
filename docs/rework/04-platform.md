# 04 The platform daemon

Owner items: S3, S7, S27, S29, S30, S39, S45. Issues: #4, #9, #10, #12, #14,
#15, #20, #22, #27, #28, #29, #34, #35, #38, #40, #45, #56, #61-#65, #68,
#75-#78, #90-#92.

Paths are under `apps/hearthp/src/` unless named. Root causes are from
**(report: daemon-root-causes)** unless another report is named.

## 1 Consent: the level of the conversation's app

### 1.1 What went wrong

At Auto the test raised three cards (#28, #29, #56). Two causes are the
rewrite's own design, not defects: the ladder takes the strictest level
over the call chain (`consent/ladder.ts:97-101`, `capabilities/call.ts:78-81`),
so a Supervised plugin in the chain made Ash's Auto call ask; and the origin
gate takes the plugin's level (`surface/surface.ts:219`). The decided rule
("only Supervised raises a card") overrides both.

### 1.2 The rule

**The level of a call is the level of the conversation's app.** In a turn it
is the session's app. Outside a turn it is the app the person acts in (the
view's host, the realm's app) or the app whose backend calls. A plugin or a
connector in the chain brings no level of its own.

| Level       | Cards                      | Reviews                                                                                                  |
| ----------- | -------------------------- | -------------------------------------------------------------------------------------------------------- |
| Full access | none                       | none                                                                                                     |
| Auto        | none                       | bash, mutating calls, deny-read paths, paths outside the roots; the reviewer decides, a refusal is final |
| Supervised  | one card per act, in words | none                                                                                                     |

Changes:

1. `ladder.ts:97-101` and `call.ts:78-81`: `levelFor(sessionApp)`. The chain
   stays in the card and the authority log.
2. `apps/channel.ts:184` (`exec` violations): the level of
   `call.context.chain[0]` inside a call, else the app's.
3. At Auto, outbound calls that do not mutate run with no review. Browsing
   any site is allowed at Auto and Full (S30). The owner accepts that a URL
   can carry data out.
4. A click in a view with user activation is the person's act: Full and
   Auto run it; Supervised asks once. The card names the act by the tool's
   manifest title ("Post a message") and quotes the label the view sends
   with the activation ("The button said: Send thanks"); a view is app code,
   so its label is never the act. `call.ts:91-95` (Auto refuses every view
   click) goes.
5. A realm or backend call outside a turn at Auto goes to the reviewer with
   the action in words and no transcript; low risk runs, the rest is
   refused. `turns.review` gets a session-less form.
6. The per-app level exists only for apps with an agent.
7. Every card uses words: the tool's manifest `title`, never its id.
8. A fence violation (a command that touched a path outside its tier) at
   Supervised raises the path card (§3). At Auto and Full it is refused and
   returned to the model in words, as today; no card. Whether Auto sends it
   to the reviewer instead is part of decision D47.

### 1.3 The origin gate goes

Delete the "signed in" measure (`M/index.ts:380-390`, any `httpOnly`
cookie), `hs:browser-authenticated`, `SurfaceResult.authenticated`,
`origins[].authenticated` in the channel contract, `originGate`, and the
`origin` right (decision D10; stored `origin` grants: §17.1). At Supervised the tool card
for navigating already asks. The words "sign in" appear only in the
Browser's handoff, when the agent stands on a sign-in page
(`06-apps-and-docs.md` §2). The dead contract field `origins`
(`packages/contract/src/channel.ts:38`) goes too. Backlog B24 is closed by
the deletion.

### 1.4 Asks that are not permission cards

The person's own panel acts raise no card (§4). A pick, a sign-in, a
handoff and a CLI dev link stay asks at every level: they are input only
the person can give (a path, a password, a solved check, a code).

Three cards are permissions, not input, and today show at every level: an
app page that opens a terminal (§4, D36), a connector whose tools changed,
and a panel read of a deny-read path (D11). They follow the decided rule
(decision D47): at Supervised the terminal and the changed tools ask; at
Auto they go to the reviewer; at Full they run. A deny-read path is refused
at every level, in words and with no card.

## 2 The reviewer

#15: the reviewer gave no verdict because the 0.6B utility model thinks
first and writes free JSON that does not parse; the raw reply was not
logged.

1. The request sends `format` (a JSON schema: `risk` and `authorisation` as
   enums, `reason`, all required, `additionalProperties: false`),
   `reasoning: 'none'` and `sampling: { temperature: 0, maxTokens: 256 }`.
   With the grammar the reply always parses.
2. hearthd turns `reasoning_effort: "none"` into
   `chat_template_kwargs.enable_thinking = false` when the model's template
   can think (`05-server-and-providers.md` §1).
3. The whole reply is parsed; when parsing fails or the stop is `length`,
   the first 600 characters go to the log.
4. One retry for a transient model error before the first token; none for
   an unparseable reply.
5. The deadline gets its own controller, so its message names it.
6. The silent switch to the session's model (`session/turn.ts:1524-1530`)
   goes; so does the same switch in compaction
   (`session/compaction.ts:536-539`). §8 gives the one rule.
7. When no verdict is obtained, Auto refuses in words that name the cause
   and the setting: "Auto could not check this command, because the model
   that checks commands gave no answer. Choose another Utility model in
   Settings, Providers, or switch this app to Supervised." The model sees
   the same words.
8. Auto needs a model that can review: the utility role, which is the chat
   model when no utility model is set (§8). When neither resolves, the level
   control shows Auto as unavailable, with the reason (decision D12).
9. The reviewer runs on the utility role. Whether it gets its own role, or
   a size floor under which Auto is unavailable, is decision D51; the
   default is the utility role and no floor.

## 3 The fence

#9, #10.

1. **The quiet tier writes the session's own roots.** Today it denies the
   workspace (`env/fence.ts:472-476`: `denyWrite = [cwd, appDataDir]` minus
   temp and app data), while the ladder lets the write tool write the same
   root silently. The tiers follow the session's roots:
   - quiet: temp, `app-data/<app>`, and the session's read-write roots (the
     workspace, the project folder, the app's `fs.write` folders);
   - consented: plus the paths approved for that app only.
   - `fence.wrap(command, { cwd, app, tier, own })`; approvals per app
     (`Map<app, Set<dir>>`), not in the global `session.write` set; each run's
     deny set is the session allow set minus the run's own set, computed by
     one helper for `wrap` and `wrapHost`. This also closes the leak where
     one app's consented run could write another app's workspace.
2. **Violations are parsed strictly.** The coreutils quoted form first
   (`^[\w.-]+: cannot [a-z ]+ '(.+)': (Permission denied|…)$`), the bash form
   only when the line has no quote. A candidate inside the run's own write
   set or inside the floor is a plain error, returned to the model with no
   card. No candidate, no card.
3. Only existing paths go to srt-win as per-exec denies, so it makes no
   placeholder files (the test left a stray file named `cannot remove 'ash`
   in the workspace).
4. The card shows the path alone; the stderr is a separate fact.
5. A `sandbox.violation` yes can mint a durable grant for the folder
   (backlog B23, first part): "Allow for this session" and "Always allow"
   in the card's More menu, stored like root grants.

## 4 The person's own panel acts

#22, #21.

- `/terminals` (`surfaces/terminals.ts`) branches on the caller's scope. A
  `surface` caller is the person opening a shell: no reach check, no grant,
  no card; the app is only the tab's owner. A `realm` caller (an app page
  that opens a shell) keeps the `terminal` right and its grant, asked as
  §1.4 says; the `fs.read` reach check goes from this route.
- The Files panel reads with the person's authority: no `root` card for a
  panel read. Paths in the deny-read set are refused, as today
  (`surfaces/files.ts:60-63`; decision D11).
- `Reach` knows every root a session of the app has (`Roots.rootsFor(app,
agent, [])`), not only the workspace and grants, so no card asks about a
  folder the agent already reaches.
- `/fs/list` requires `path` (the panel sends the home folder).

## 5 Memory

#40, #45: the model wrote `memory/index.md` inside the memory root, the
prompt reads `<store>/index.md`, and the next conversation found nothing.

1. A **`memory` core tool** owns the layout. `remember { title, fact }` makes
   `<slug>.md` with its frontmatter (name, description, updated from the
   clock) and adds or replaces its index line, with the length limit in
   code. `forget { title }` removes both. Both keep the previous version
   (`session/memory.ts:162-172`).
2. The memory root is read-only for the file tools; the model reads a
   topic file with `read` (root `memory`).
3. An agent that names `memory` in `roots` gets the tool. The manifest does
   not change. `memoryWords` shrinks to one sentence.
4. `resolveIn` refuses a relative path whose first segment is the root's own
   handle when no such entry exists, with words that teach: `"memory/index.md"
starts with the root name; paths are relative to the root "memory": use
"index.md"`. This helps every root.
5. The transcript shows memory calls with the lightbulb mark and words ("Saved a
   note", "Read your notes"; `02-chat.md` §3-4).

## 6 Session titles

#4, S3. The old algorithm comes back as `session/titles.ts`
**(old packages/platform/src/server.ts:2487-2576)**:

- Trigger: detached after `turn.finished` of every turn
  (`session/turn.ts:279`); it never holds the turn.
- Skip when the session has a title entry (a name the person gave, a
  delegate's title, an earlier title; a `titled` flag in the store's fold)
  or when it is a child session.
- A fork writes no `session.title` (`session/fork.ts:63` writes one today);
  its summary shows the source's title through `forkedFrom` until the rule
  names it (decision D29).
- Input: the first user message (600 characters) and the first reply with
  text (300 characters) on the leaf path; for a fork, the first exchange
  after the fork point.
- Card: the utility role through §8's rule (the session's chat model when
  no utility model is set). None usable: no title, one info log line.
- Request: the old prompt ("You name conversations for a sidebar. Answer
  with a title of two or three words…"), plus `format` (`{title}`, at most
  32 characters) and `reasoning: 'none'`; a 20 s deadline; a small clean-up
  of quotes and end punctuation.
- Before the append, check for a title again, so a rename in the meantime
  wins. Append `session.title` by `core`; the existing `session.changed`
  carries it.

## 7 Delegation names

#34, #35.

- `delegate`'s input is built per session: when the app declares `agents`,
  `agent` is an `enum` of their keys with each one's name and description in
  the property text; when it declares none, the property is absent. The model
  cannot give a wrong name. `agent` is the last property of the schema: the
  PrismML build breaks tool-call JSON when an optional string comes before
  another property (`05-server-and-providers.md` §5).
- The session summary carries the agent's display name (the agent's `name`,
  else the manifest's). Surfaces show it; the internal key never reaches the
  screen.
- `delegate` writes the call's id into the child's summary as
  `spawnedByCall` (today it is only in the child's `session.created`
  entry), so the parent's spawn row finds its helpers (`02-chat.md` §10).

## 8 One rule for the model choice

#77, #78; and the silent switches of §2.

`ModelRegistry.choose(kind, { app?, agent?, session? })` returns `{ card,
source: 'session' | 'app' | 'role' | 'automatic' }` or a reason. The order:
the session's pin, the app's card, the role, the author's `recommend` (with
an agent), then the first usable card that meets the need, in catalogue
order.

- `resolve`, `cardFor`, `/models/complete`, the channel's `models.complete`,
  the reviewer, titles and compaction all call it. The four current rules go
  **(report: daemon-root-causes §13)**.
- The utility role resolves by the same rule with its own need (a chat card
  that takes a JSON schema). When the person sets no utility model, the
  utility role is the chat model of the same context: in a session, the
  session's chat card, which is already loaded, so a review, a title or a
  compaction needs no second model; outside a session, the chat role's
  effective card. The window and the CLI show it as "Automatic" with the
  model's name (decision D30). A utility model the person sets is used
  alone: when it fails, the task fails in words and nothing switches to
  another model.
- `GET /models` returns `effective: Record<kind, { card | null, source,
reason? }>`; the session summary returns its resolved card. The CLI prints
  "chat: automatic (Qwen3 4B)"; the window prints "Automatic (Qwen3 4B)"
  and its guess (`Shell.tsx:877-880`) goes.
- Cards that differ only by a hash suffix print their label (which names the
  quantization) beside the id.

## 9 Waiting for a model to load

Backlog B32, S39. The 60 s idle deadline (`models/openai.ts:22`) runs before
the headers, while hearthd loads the model and sends nothing; a large load
ends the turn after three retries.

- `streamChat` takes a hold signal from the registry, fed by hearthd's
  residency frames: the idle timer pauses while this device's Server reports
  a model `loading`, and re-arms on `resident`, `failed` or `present`, and
  when the link is lost. hearthd's own load limit (600 s) is the load
  deadline. Other providers keep the plain idle deadline.
- The residency frame's new `load` fraction (`05-server-and-providers.md`
  §1) becomes the platform event's field; the chat shows "Loading Ternary
  Bonsai 27B, 40 %" on the running turn, the CLI prints it.
- A load failure is not transient: no three retries.
- The backlog line for B32 is deleted when this lands.

## 10 The capability bus with local models

#27, #68, #12. The bus stays: the model's tool list stays fixed with the
three bridge tools.

1. **A search that finds only tools of a package that is not installed**
   raises the suggestion at once (today only a call of the missing tool
   does), and the answer tells the model the person can install it (#80).
2. **No mandatory describe.** A call without a describe is checked against
   the current schema. Valid arguments run, and the call counts as described
   with the current pin. Invalid arguments are refused with the full schema,
   and the next attempt succeeds. The `schema.changed` refusal stays.
3. **Signatures in the listing and in search results:**
   `browser_navigate(url: string): Go to a URL…`. The listing's budget ladder
   already falls back to names and counts.
4. **Full schemas when the set is small.** When every attached tool's schema
   fits a small budget (1,500 tokens or 5 % of the window), the deferred
   layer holds the full schemas and says "call them with tool_call; no
   describe is needed".
5. **A direct call of a deferred name is a `tool_call`.** A model that calls
   `browser_navigate` at the top level gets the call, not "there is no tool
   named".
6. **Words.** The listing head gives one example call. Refusals give the next
   step in the same form. "the arguments is missing" becomes "the arguments
   are missing".
7. **State changes reach the model.** When a connector is attached or an app
   enabled during a conversation, the next turn gets one system line:
   "scratchecho is now attached: scratchecho_shout(text)".
8. `generate`'s `input` gets a `oneOf` per `kind`, so grammar-bound models and
   refusals give the right shape.
9. The file tools' `path` description says that an absolute path is
   accepted; on Windows only, `bash`'s description says to use forward
   slashes or quotes for Windows paths (#12, #14).

## 11 Compaction

#38.

- A person's Compact folds everything before the newest round (`minimum:
true`); a person who presses it wants it now.
- `turns.compact` returns `{ folded: true } | { folded: false, reason }`,
  `reason` being `'nothing-to-fold'` or the failure words. The route answers
  the same shape (today it always answers `{ compacted: true }`).

## 12 Media and jobs

#20, #91, S45.

- `Job` gets `callId?: string`; `generate` passes `run.context.call`; the
  `job.progress` event carries it. hearthp polls every job kind for its
  fraction, as it polls image renders today; hearthd reports one for every
  kind (`05-server-and-providers.md` §1 item 5; decision D32).
- `generate`'s tool text names the file and the model's label, and says it
  is shown to the person and must not be linked: "speech.wav is shown to the
  person; refer to it by its name". The raw card id and the false "already
  shown" for audio go (the chat now shows audio, `02-chat.md` §5).
- The speech `input` description says the text is read aloud exactly as
  given, so the model writes the words to speak, not a placeholder (#92).
- `run.output` is fed by `ToolRun.onUpdate` (declared in `tools/types.ts:27`,
  never wired) for live bash output (§15 L-A7).
- The picture description request carries the image and "Describe the
  picture." only; the person's message no longer goes to the vision model
  (`models/vision.ts:38-40`, and the `contextText` parameter goes).

## 13 Routes the new composer and panel need

- `GET /skills` takes `session`, or `app` (and `project`) for the empty chat
  before its first message (D28), and answers the set the agent carries
  (`TurnRunner.skillsOf`).
- `/fs/find` takes the same two forms and walks the primary root (the
  project, else the workspace) and answers the root handle.
- `UserPart` gets `{ kind: 'file'; root; path }` and `{ kind: 'skill'; name }`.
  `session/view.ts` writes file parts as "Attached files, to open with the
  read tool: …" and skill parts as "Use the skill NAME: read root skill-X,
  path SKILL.md first". A file path is checked inside its root.
- `GET /fs/raw?path=&app=` for the panel's previews (`03-shell.md` §4.2): the
  same reach check and deny list as `/fs/read`, the content type from the
  extension, `Range`.

## 14 Support for apps

### 14.1 Plugins attach to apps

A plugin is an app that offers tools, panels or both to other apps (decision
D42). Today every enabled app's public tools reach every agent
(`capabilities/index.ts`, `attached: true` for every caller), every app's
panels show in every window, and the `panel.place` right is read nowhere.
This is replaced by one attachment, the same idea as a connector's:

- An attachment is `{ plugin, app, attached }`, stored with the connector
  bindings in one store of bindings. When a plugin is enabled, it is
  attached to every enabled app with an agent; an app enabled later is
  attached to every enabled plugin.
- The capability catalogue sets `attached` from the binding. A detached
  plugin's tools are listed to that app's agent as "not attached to Ash",
  and a call is refused in those words.
- The panel launcher of an app's window lists that app's own panels, the
  core panels it declares, and the panels of the plugins attached to it,
  under "From other apps" with the plugin's icon.
- The app's settings page has a Plugins section with a switch per plugin;
  the plugin's page lists the apps it is attached to. One switch changes
  both the tools and the panels.
- The `panel.place` right, its label in `Permissions.tsx:146` and every
  reader of it are deleted in the same slice. Nothing is left that no code
  reads.

- `creatableIn` (`apps/channel.ts:159-175`) refuses an unknown or disabled
  app with the valid choices in words: `no enabled app "default"; the apps
that hold conversations are: ash (Ash), notebook (Scratch Notebook). Leave
app out to start in the calling app.` The error reaches the calling model
  through the bus, so it can fix its call. The choices leave out the apps
  the caller may not start conversations in (the `sessions.create` grant,
  `channel.ts:167-174`). This is generic; the Schedules side is in
  `06-apps-and-docs.md` §3.
- `apps.list` on the channel answers each app's `icon`, its `description`
  and whether it has an agent, so an app can reason about the others (the
  Schedules suggestions of `06-apps-and-docs.md` §3.2).
- `notify` writes an info line at each step: the channel handler, the
  shell, main's `hs:notify`. On 2026-09-25 the daemon emitted a run's notify
  event, and no toast showed while Windows had "Do not disturb" on; the slice
  checks the path with it off (#65).
- A notification opens its session on click: the event's `session` goes to
  main with the title and body (both drop it today).
- A card raised while no window shows raises an OS notification that names
  it (planned in the rewrite, not built).
- Connectors carry their manifest's display `name` into `ConnectorInfo`
  (decision D37).

## 15 More from the old platform

**(report: lost-features-ledger §4F, §4A, §4B)**.

- **L-F1** Deleting a project hides its conversations for good: the project
  record goes, its sessions keep the id, and the sidebar hides every session
  with a project. `DELETE /projects/:id` writes a `session.filing` entry with
  `project: null` for each member (archived too) and emits
  `session.changed`; the shell asks first and says the conversations stay.
- **L-F2** Deleting or archiving a session does the same to the helper
  sessions it started (`store.list({ spawnedBy })`), as the old platform did.
- **L-A6** `ConnectorBinding.disabled` and `PATCH /connectors/:id/attach
{app, disabled}`: a disabled binding gives the app no tools and keeps the
  attachment and its grant.
- **L-B2** `AskAnswer.path` for an option the core marks as a pick; the
  daemon mints `fs.read` or `fs.write` on the path. `roots.request` from a
  backend then works.
- **L-A7** `bash` calls `ToolRun.onUpdate` at most every 250 ms with the
  clipped tail, and the turn emits `run.output` (with §12).
- **L-E2** `ModelsAnswer` gets, per app and kind, the resolved card or the
  reason and the candidates that fit, from §8's `choose`.

## 16 The CLI

- `hearthscale authority` prints the backlog, then follows the event stream
  (a new `authority.appended` event from `AuthorityLog.append`), which keeps
  its attachment alive; Ctrl-C exits 0. The poll loop that ended every run
  with a 401 goes (#75). The log words name each ask kind in words ("answered
  a website card"; #76).
- `hearthscale model role` prints the effective choice (§8).
- `hearthscale chat` runs on the effective chat choice, so it works on a new
  install (#78).
- The " · " in `doctor`, `model`, `account`, `sandbox` goes.

## 17 Contract changes

Both sides of `packages/contract` change in the same commit, and the Rust
mirror (`apps/inference/hearthd/src/contract.rs`) where the type is
mirrored. Only two rows are mirrored; every other type below exists in
TypeScript only.

| Change                                                                                                                                                    | Where                                     | Rust mirror                                |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | ------------------------------------------ |
| `ModelCard.identity?: ModelIdentity` (hearthd serves it; hearthp drops it today)                                                                          | `session.ts`, `models/hearthd.ts:80`      | no                                         |
| `CatalogModel.foundIn?` and `ModelCard.foundIn?`                                                                                                          | `05-server-and-providers.md` §2           | `CatalogModel.foundIn` (`contract.rs:162`) |
| The residency frame's `load` fraction                                                                                                                     | §9                                        | `ControlEvent::ModelResidency` (`:210`)    |
| `UserPart` `file` and `skill`                                                                                                                             | §13                                       | no                                         |
| `Job.callId?`                                                                                                                                             | §12                                       | no                                         |
| `Session.spawnedByCall?` (the call that started a helper)                                                                                                 | `02-chat.md` §10                          | no                                         |
| The session summary's agent display name and resolved card                                                                                                | §7, §8                                    | no                                         |
| `RealmSlot.session?`, the realm bridge additions (`levels.get` only; no bridge call changes authority)                                                    | `03-shell.md` §6, `02-chat.md` §13        | no                                         |
| `GET /models` `effective`; `ModelsAnswer` per app; `turns.compact` result shape; the session-less `turns.review`                                          | §8, §15 L-E2, §11, §1.2                   | no                                         |
| The view activation's `label`                                                                                                                             | §1.2 item 4                               | no                                         |
| `apps.list` on the channel: `icon` and `agent`                                                                                                            | §14                                       | no                                         |
| `authority.appended` event                                                                                                                                | §16                                       | no                                         |
| `CHAT_ICON_NAMES` (`manifest.ts:85`): the new roles added, `wrench` removed                                                                               | `02-chat.md` §4                           | no                                         |
| `ConnectorInfo.name`                                                                                                                                      | §14                                       | no                                         |
| `ConnectorBinding.disabled`, `AskAnswer.path`                                                                                                             | §15                                       | no                                         |
| Removed: `SurfaceResult.authenticated`, `origins`, the `origin` right, `recommendedAtFirstRun`, `market.changed`, `pin.set`, `pin.cleared`, `panel.place` | §1.3, `03-shell.md` §8, `02-chat.md` §9.4 | no                                         |

`ViewSource` (`packages/ui/src/view/ViewFrame.tsx:33`) is not a contract
type; its `theme` becomes `appearance` in `packages/ui` (`03-shell.md` §5).

The app contract stays api 2. Every removal above is on the surface or
event side, except `origins` on the app channel, whose only user is the
Browser plugin, which changes in the same slice as the contract.

### 17.1 On-disk data this rework breaks

The rework adds no migration (ground rule 3). Two kinds of stored data are
left behind:

- **Removed rights in `grants.json`**: `origin` and `panel.place`.
  `authority/grants.ts:54-57` throws on a right it does not know, so the
  daemon does not boot and says which grant is wrong. The break is loud.
- **Removed entry types in `sessions/*/session.jsonl`**: `pin.set` and
  `pin.cleared`. The store's fold (`session/store/store.ts:528-531`) has no
  case for a type it does not know and passes over it, so the session
  opens and the lines stay as dead data.

R0 of `07-order-of-work.md` removes every data root on this PC, so the
checks never meet such data. Other installs are told in the release notes.
No repair is built (decision D48).
