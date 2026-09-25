# 02 The chat and the composer

Owner items: S4, S8, S14, S15, S22, S28, S29, S31, S32, S41, S45.
Issues: #6, #11, #13, #16, #17, #18, #19, #20, #23, #33, #35, #36, #37, #38, #46,
#50, #85, #87, #91, #92, #98.

The reference is T3 Code (MIT, commit `7a12aff4`). Its transcript stays quiet
through five mechanisms that Hearthscale has none of: one row per call
updated in place, finished runs folded into one sentence, one live row, a
folded settled turn, and reasoning inside the work group
**(report: t3code-chat §0)**. The pre-rewrite client already had the verb
tables and the turn summary sentence that match T3's **(old ChatView.tsx:235-470)**.
This file ports T3's structure onto Hearthscale's entries, with the
Hearthscale design system and Remix icons, and adds what T3 does not have:
views, described pictures, permission grants, suggestions, compaction,
branches, projects.

Everything here lives in `packages/ui/src/chat/` and is used by both hosts:
the shell's chat and the realm chat (`packages/ui/src/realm/chat.tsx`). No
T3 code is copied into comments; the attribution goes in
`THIRD-PARTY-NOTICES.md` (`06-apps-and-docs.md` §8). Lucide icons and T3's
own SVGs are not copied.

## 1 What is replaced

| Now                                                                   | After                                                                                             |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `chat/rows.ts` (one row per entry)                                    | `chat/work.ts` + `chat/timeline.ts`                                                               |
| `ToolLine`, `ReasoningBlock`, `FoldCard`, `FailureCard` in `Chat.tsx` | row components in `chat/ActivityRows.tsx`, `chat/TurnRows.tsx`                                    |
| `TOOL_WORDS` in `AskCard.tsx`, `TOOL_ICONS` in `Chat.tsx`             | `chat/tool-words.ts` and the roles in `chat-icons.tsx`                                            |
| `AskCard.tsx`, `PermissionCard.tsx`, `.hs-card-layer`                 | `AskPanel.tsx` (§7)                                                                               |
| `HarnessView.tsx` (sheet and `ContextMeter`)                          | `chat/ContextRing.tsx` (§6.5)                                                                     |
| `chat/SubagentStrip.tsx`                                              | the spawn row, the helpers banner on the composer (§10) and sidebar child rows (`03-shell.md` §2) |
| `chat/Composer.tsx`                                                   | `chat/ComposerSurface.tsx` + a new `chat/Composer.tsx` (§6)                                       |
| `chat/SuggestionChip.tsx`                                             | a drawer row (§7.4)                                                                               |
| the model picker in `Shell.tsx:1440-1461, 1783-1810`                  | `ModelPicker.tsx` in the header (`03-shell.md` §3.1)                                              |

## 2 The derivation

### 2.1 Work entries

`workEntriesOf(path, all, live)` in `chat/work.ts` makes one `WorkEntry` per
tool call. Hearthscale's call id is stable, so every lifecycle entry of a
call merges into one entry:

| Source                                                                    | Field                                                                                             |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `agent.message.toolCalls[i]`                                              | `id` (call id), `turn`, `name`, `args` (parsed once), `createdAt`                                 |
| `call.prepared.context.chain`                                             | `via`: the app or connector that owns the tool                                                    |
| `tool.result`                                                             | `status`, `output` (text parts), `assets`, `view`, `changedFiles` (`wrote`), `readFiles` (`read`) |
| `consent.decision`                                                        | `status: declined` when refused; the decision for the open body                                   |
| an open `ask.opened` with this `callId`                                   | `status: waiting`                                                                                 |
| `turn.finished` with no result for the call                               | `status: stopped`                                                                                 |
| `run.output` event (live only)                                            | `liveOutput`                                                                                      |
| `job.progress` event with this call id (`04-platform.md` §12)             | `progress`                                                                                        |
| a child session whose `spawnedByCall` is this call (`04-platform.md` §17) | `child` (id, title, agent's display name, status)                                                 |
| `compaction.cleared` watermark                                            | `cleared`                                                                                         |

The status set is closed: `running | waiting | completed | failed | declined
| stopped | skipped | unknown`. `ToolOutcome` (`completed | failed |
cancelled | skipped | unknown`) maps onto it: `completed` → completed, or
failed when the `tool.result` has `isError`; `failed` → failed; `cancelled`
→ stopped; `skipped` → skipped; `unknown` → unknown, shown as
"Interrupted".

Reasoning parts of `agent.message` become activity entries of their turn;
the text parts become the answer.

### 2.2 Timeline rows

`timelineRowsOf(...)` in `chat/timeline.ts` ports T3's grouping
(`MessagesTimeline.logic.ts:941-1466`), without T3's worktree, plan, pull
request and provider-specific cases. Row kinds:

| Row              | Source                                                                                                                                                             |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `user`           | `user.message`                                                                                                                                                     |
| `assistant`      | the text of `agent.message`                                                                                                                                        |
| `assistant-meta` | the actions under the final answer of a settled turn (§9)                                                                                                          |
| `activity-group` | reasoning and calls of one turn that has reasoning                                                                                                                 |
| `work-live`      | the running tail of calls of the live turn                                                                                                                         |
| `work-toggle`    | a finished run of two or more calls: one sentence                                                                                                                  |
| `work`           | one call alone, or a member of an opened run                                                                                                                       |
| `spawn`          | the `delegate` calls of one turn (§10)                                                                                                                             |
| `media`          | image, audio and video assets of any tool result (§5)                                                                                                              |
| `view`           | a result with a view (§11)                                                                                                                                         |
| `turn-fold`      | a settled turn: "Worked for 22s"                                                                                                                                   |
| `working`        | the header of the live turn: "Working for 12s"; while the model loads, "Loading Ternary Bonsai 27B into memory, 40 %" from `model.residency` (`04-platform.md` §9) |
| `thinking`       | the end placeholder while the model thinks                                                                                                                         |
| `compaction`     | `compaction.folded`                                                                                                                                                |
| `notice`         | `compaction.failed`, `budget.reached`, `repair.interrupted`, turn errors                                                                                           |
| `app-entry`      | `app.entry` (drawn as plain text with the app's icon)                                                                                                              |
| `queued`         | a steer sent while the turn runs, until its entry arrives                                                                                                          |
| `changed-files`  | the files a turn wrote (§11.3)                                                                                                                                     |

T3's rules that matter most:

- The `thinking`, `work-live` and `activity-group` rows of the live turn
  share one id, so the row changes in place and the list does not jump.
- A settled turn folds everything before its final answer behind
  "Worked for 22s", "You stopped after 22s" or "Worked". Media, views, spawn
  rows and answered questions are never folded away.
- A neutral entry (no clear success or failure) does not show in a finished
  group.
- An interrupted turn stays open; the next turn closes it.
- The turns a fork copied from its source show no duration: their fold
  reads "Worked", never "Worked for 0s" (#46).
- Durations, in T3's compact form: under 1 s "120ms", under 10 s "4.2s",
  under 60 s "22s", else "1h 2m 3s".

### 2.3 State

The open sets (turns, runs, spawns, reasoning) live in one small store per
session, kept for up to 100 sessions in the window, as T3 does. The store
is part of the durable per-session record (§12).

## 3 Rows and words

### 3.1 The verb table

`chat/tool-words.ts` holds one table: `[action, running, completed,
subject]` per tool, with failed, declined and stopped forms ("Failed to
read", "Declined to run"). It holds the core tools only, from the old
`CORE` table **(old ChatView.tsx:243-250)**. The old `BROWSER` table does
not come back: nothing in code names an app's tools, so an app's tool takes
its words from its catalogue title and its mark from the manifest (§4).

| Tool                           | Running                                          | Done                        | Subject                                                       |
| ------------------------------ | ------------------------------------------------ | --------------------------- | ------------------------------------------------------------- |
| `read`                         | Reading                                          | Read                        | the file's base name; for an attachment, its name (fixes #18) |
| `write`                        | Writing                                          | Wrote                       | the file's base name                                          |
| `edit`                         | Editing                                          | Edited                      | the file's base name                                          |
| `find`                         | Finding                                          | Found                       | the query                                                     |
| `grep`                         | Searching for                                    | Searched for                | the pattern                                                   |
| `bash`                         | Running                                          | Ran                         | the program name (T3's `commandProgramName` logic)            |
| `generate`                     | Making an image, music, speech, a transcription  | Made …                      | the prompt, cut to 42 characters                              |
| `delegate`                     | Handing off                                      | Handed off                  | the child's title                                             |
| `memory` (`04-platform.md` §5) | Saving a note, Forgetting a note                 | Saved a note, Forgot a note | the note's title                                              |
| `read` on the memory root      | Reading your notes                               | Read your notes             |                                                               |
| `tool_search`                  | Looking for a tool                               | Looked for a tool           | the query                                                     |
| `tool_describe`, `tool_call`   | the target tool's own verb and mark              |                             |                                                               |
| an app or connector tool       | the tool's `title` from the capability catalogue |                             |                                                               |

A person never sees a raw tool id. The display title of an app or connector
tool comes from the catalogue: the chat source gets `capabilities()` once
per session (decision D39 takes this over an optional `title` on
`call.prepared`).

### 3.2 The group sentence

T3's `summarizeToolGroup` pattern, with Hearthscale's actions: read files,
changed files ("Changed 2 files", counting unique paths), ran commands,
made media ("Made 2 images"), notes ("Saved 2 notes"), used a
connector or an app by name ("Used Gmail and Calendar", "Used Schedules").
Parts join as one sentence with commas and "and".

### 3.3 Row markup

- Summary row: the whole row toggles, no chevron; the mark, then the
  sentence in `--mut`.
- Single call: mark, label, the time on hover, a chevron that turns.
- Opened run: a height-limited box (`min(18rem, 50vh)`) with fades at the
  top and the bottom, following new calls only when the reader is at its
  end.
- Live row: the label with a text shine while active (a new class beside
  `.hs-shimmer`); the shine pauses off screen and under reduced motion.
- Opened call body: blocks, not raw JSON. `bash`: the command, then the
  output (live while it runs). File tools: the path. `generate`: the
  prompt. A refusal: the reason, once (fixes #16). Unknown tools: raw
  arguments behind one more disclosure.
- New classes in `CLASSES.md`: `hs-work-row`, `hs-work-group`, `hs-work-live`,
  `hs-work-body`, `hs-turn-fold`, `hs-working`, `hs-notice-row`. The
  rewrite's `hs-tool-line` meaning goes.

## 4 Marks and status colours

The chat's marks are roles in `chat-icons.tsx`. The role names are part of
the app contract: a manifest's `tools[].icon` and onboarding rows name them
(`CHAT_ICON_NAMES`, `packages/contract/src/manifest.ts:86`), and a drop-in
icon set replaces them by name. Each Remix name is checked against
`node_modules/remixicon` 4.9.1, then `packages/ui/scripts/remix-icons.mjs`
regenerates `remix-paths.ts`.

Existing roles the chat uses:

| Role       | Remix name                         | Used for                                                      |
| ---------- | ---------------------------------- | ------------------------------------------------------------- |
| `hammer`   | `hammer-fill` (from `hammer-line`) | the default: any tool with no better mark, mixed groups (S32) |
| `eye`      | `eye-line`                         | `read`, "Read N files"                                        |
| `pen`      | `edit-box-line`                    | `write`, `edit`, "Changed N files"                            |
| `terminal` | `terminal-line`                    | `bash`                                                        |
| `search`   | `search-line`                      | `find`, `grep`, `tool_search`                                 |
| `brain`    | `brain-line`                       | "Thinking", "Thought" (decision D5)                           |
| `image`    | `image-line`                       | `generate` image                                              |
| `alert`    | `error-warning-line`               | severe failures, turn errors                                  |
| `x`        | `close-line`                       | the trailing failure mark                                     |
| `compact`  | `contract-up-down-line`            | the compaction row                                            |
| `globe`    | `global-line`                      | only when a manifest names it (the Browser's tools do)        |

New roles, added to `CHAT_ICON_NAMES` and the app schema:

| Role         | Remix name               | Used for                                                     |
| ------------ | ------------------------ | ------------------------------------------------------------ |
| `agent`      | `robot-2-line`           | `delegate`, spawn rows (S32)                                 |
| `lightbulb`  | `lightbulb-line`         | the memory tool, reads of the memory root (S32; decision D5) |
| `music`      | `music-2-line`           | `generate` music                                             |
| `speech`     | `voiceprint-line`        | `generate` speech                                            |
| `transcript` | `closed-captioning-line` | `generate` transcription                                     |
| `connector`  | `plug-line`              | connector tools                                              |
| `question`   | `question-line`          | an app question answered in the transcript                   |
| `view`       | `layout-2-line`          | a call that opened a view                                    |

`wrench` is deleted; `hammer` takes its place as the default
(`Chat.tsx:907`). A manifest that names `wrench` no longer validates.

An app tool shows the role its manifest's `tools[].icon` names, else the
app's own icon (`03-shell.md` §13), else `hammer`. A connector tool shows
`connector`. No table in code maps an app's tool names to marks or words.

Colours (no gold for any status):

| Status           | Mark                        | Word at the right             |
| ---------------- | --------------------------- | ----------------------------- |
| running          | the tool mark, `--mut`      | none; the label shines        |
| waiting          | the tool mark               | "Waiting for you", `--warn`   |
| completed        | the tool mark, `--dim`      | none                          |
| failed, declined | the mark in `--bad` at 60 % | "Failed", "Declined", `--bad` |
| stopped, skipped | the tool mark               | "Stopped", "Skipped", `--dim` |
| unknown          | `alert` in `--warn`         | "Interrupted", `--warn`       |
| turn error       | `alert` in `--bad`          | the label in `--bad`          |

`data-status` takes the closed set, never English words
(`Chat.tsx:904` builds it from the words today). The failure card's
hand-drawn cross goes.

## 5 Media

### 5.1 Media rows

Every `asset` part of a `tool.result` whose type is `image/*`, `audio/*` or
`video/*` goes into a `media` row of its turn, placed after the work row
and before the final answer (or after the answer when the call came
later). The work row keeps a one-line mention ("Made an image"). The turn
fold never hides a media row (S31).

- **Pictures.** `chat/ChatImage.tsx`: a frame on `--r-card`, at most
  `min(100%, 30rem)` by `30rem`, `cursor: zoom-in`. The box is reserved
  before the picture loads (the requested size from the call, else 1:1),
  so the transcript does not jump. Several pictures of one call form a
  two-column grid.
- **Audio.** A compact player: play and pause (`play-fill`, `pause-fill`),
  a progress bar, the duration, Save. Fixes #91.
- **Video.** Only when a video kind exists; not built now.
- **Actions.** A hover bar: Save, Copy image, Open in the system app.

### 5.2 The lightbox

`packages/ui/src/Lightbox.tsx`, a design-system component, ported from T3's
`ExpandedImageDialog` and `ZoomableImage`: a scrim from a token, 92 vw by
92 vh, close at the top right, previous and next at the edges, a caption
with the name and "(2 of 5)", arrow keys that wrap, Escape, focus back to
the opener; zoom by click (1× and 2× at the pointer), by wheel (around the
pointer), `+`, `-`, `0`, drag to pan, up to 8×. The gallery is every
picture of the turn in order. The Files panel's picture preview uses it
too.
Remix marks: `close-line`, `arrow-left-s-line`, `arrow-right-s-line`,
`download-2-line`, `external-link-line`.

### 5.3 Relative links

A Markdown link or image whose target is the name of an asset of the same
turn resolves to that asset: an image shows inline, a link opens the
lightbox or the player (fixes #33). The model's tool text names the file
and says not to link it (`04-platform.md` §12).

### 5.4 Progress

While a `generate` job runs, the live row reads "Making an image, 42 %"
with a thin `Meter` bar in `--mut` under the label (S45). The source is
`job.progress` with the new `callId` (`04-platform.md` §12). When the job
ends, the media row takes its place.

### 5.5 Pictures and files the person sent

- Pictures sit in the user bubble above the text in T3's grid (report:
  t3code-chat): two columns,
  4:3 tiles, `object-fit: cover`, `--r-row`. A click opens the lightbox
  with the message's pictures.
- Other files are rows in the bubble: the native system icon, the name,
  Open (the system app or the Files panel) and Save.
- A described picture gets a short caption under its tile ("Read by
  Qwen2.5 VL 3B", the model's display name, never its id; fixes #19) with a
  disclosure. The full description and "Read the picture again" sit in the
  lightbox under the caption.
- A long user message folds at 600 characters or 8 lines with "Show full
  message".

## 6 The composer

### 6.1 Structure

`chat/ComposerSurface.tsx`, from T3's `Shell / Host / Main / Dock` split:

```
.hs-composer                 glass box, --r-composer, --shadow-float
  .hs-composer-dock          drawers on the top edge (§7, §8)
  .hs-composer-main
    .hs-composer-shelf       attachments (§6.6)
    editor                   Tiptap, with inline chips
    .hs-composer-footer      left: level, overflow; right: attach, ring, stop, send
```

The editor is Tiptap 3 (decision D2), as T3's
`ComposerPromptEditorTiptap.tsx`: `@tiptap/react` with `StarterKit` and
every part off but Document, Paragraph, Text, HardBreak and UndoRedo, and
one inline atom node per chip kind (a file, a folder, a skill), which the
caret steps over as one unit. The placeholder is an overlay, as in T3.
Tiptap and ProseMirror (MIT) are new dependencies of `packages/ui`. The
draft is stored as the editor's JSON, which holds the inline chips, and
sent as text with parts. Minimum 78 px, maximum 208 px, then it scrolls.
The composer keeps this shape at all times; it never shrinks while the
person reads (decision D35). Placeholders by state: "Ask anything, @ to add
a file, / for a command or a skill"; with an open approval: "Answer the
request above to continue".

The empty chat of a project names it above the composer: "New conversation
in Kitchen renovation", with the project's folder mark, so the person sees
where the first message goes (#44).

### 6.2 Send and Stop

Send is the gold brand action. Stop is `--bad` with `stop-fill` (the
hand-drawn square in `Composer.tsx:90-94` goes). While a turn runs and the
draft has text, both show: Send is then a steer, which Hearthscale already
supports, and the text shows as a `queued` row until its entry arrives.

### 6.3 The level switch

`PermissionLevelControl` in its `plain` form sits first in the footer
(S41). The pieces exist and are dead today (`Composer.leading`,
`Chat.composerLeading`). It shows and sets the level of the app that owns
the session (decision D7), and follows `level.changed`. It offers
Supervised, Auto and Full access; Bypass all permissions is chosen only on
the app's settings page (`04-platform.md` §1.4). When the app is at that
level, the switch shows its name in `--bad` with the warning mark, and a
choice of one of the three lowers the level at once. Its inline styles
move to an `hs-level-control` class. The realm chat shows the same control
through `levels.get` on the bridge. The realm bridge has no `levels.set`:
the realm chat runs in the app's own document, where the app's code could
call it. A press on the control asks the shell, which draws the level menu
over the guest and alone sets the level (`03-shell.md` §6).

### 6.4 The model picker

The model picker is not in the composer. It stays in the inner window's
header, where every app shows the models it runs, also an app with no
composer (`03-shell.md` §3.1).

### 6.5 The context ring

`chat/ContextRing.tsx` in the footer before Send (S8; T3's
`ContextWindowMeter.tsx`):

- A 20 px ring (T3's geometry), arc `--mut`, `--bad` above 90 %.
- A click opens a small popover on `MenuSurface`:
  - "Context", then "42 % used", and a 6 px bar. The token count ("5.2k of
    16k tokens") is under Details.
  - One sentence: "Older messages are compacted automatically when this
    fills up."
  - A **Compact** button (the shared `Button`). "Compacting…" while it
    runs. Under it, the answer from the daemon: "Nothing to compact yet",
    "Wait for the reply to finish", or the failure words
    (`04-platform.md` §11).
  - A **Details** disclosure, closed by default: the "What must the summary
    keep?" field (the `TextInput` primitive, which has a box), the token
    count, the prompt layers, the tool schema costs, the time spent, the prefix hash.
- The data source stays `GET /sessions/:id/harness`.

### 6.6 Attachments

- The shelf (T3) holds what is attached with `+`, a drop or a paste, and
  the review comments and terminal selections of §14: pictures as 64 px
  tiles with a remove button on the tile and a click to the lightbox; other
  files as rows with the native system icon, the name, the size and a
  remove button; comments and selections as chips in their own soft colour
  (`--chip-comment`, `--chip-terminal`).
- A file is sent as a path to the real file, never as a copy, so the agent
  reads and edits the file itself (decision D46). A file inside a root the
  session reaches is a `file` part on that root. A file outside them is
  granted to the session first, read and write, for that one file (a file
  root, `04-platform.md` §13); adding it is the person's own act, so it
  raises no card. "Add to chat" in the Files panel does the same.
- Pictures and audio are the exception: they stay copies (`asset` parts,
  through `uploadFile`), because the model sees a picture only as pixels or
  as a description, and a transcription takes an asset
  (`session/view.ts:89`, `turn.ts:421-514`). `uploadFile` answers pictures
  and audio only; its use for other files goes. A pasted picture on the
  empty chat stays in memory until the first send, which creates the
  session and uploads it; it is not part of the durable record.
- Native icons come through a new `ChatSource.fileIcon(path)`, which the
  desktop fills from `app.getFileIcon` (the same IPC as the Files panel,
  `03-shell.md` §4.2; the old client's `main/index.ts:364-386` and
  `renderer/src/fileIcons.tsx`). `packages/ui` never reaches the file
  system.
- One rule for every way in (`+`, a drop, a paste, "Add to chat", the realm
  chat): a picture or an audio file is uploaded as an asset; any other file
  goes as a path; a file that is neither a picture nor audio and has no path
  (dropped from another app as bytes only) is refused in words under the
  shelf (L-A19).
- Drop files on the chat column (a dashed overlay with "Drop files to
  attach") and paste pictures (backlog B36).
- Edit and regenerate re-post the prompt's attachments; today they drop
  them (`Chat.tsx:325-329`). The pending bubble shows them.

### 6.7 History and drafts

- ArrowUp on an empty editor recalls earlier prompts of the session.
- The draft, its attachments and chips are part of the durable
  per-session record (§12), so they survive a switch and a restart
  (backlog B36).

## 7 Drawers: approvals, questions, suggestions

### 7.1 One component

`packages/ui/src/AskPanel.tsx` replaces `AskCard` and `PermissionCard`. It
uses the `Card` primitive (variant `gate`, which is opaque, so no bubble
shows through it; #23), so it has the design system's radius and inset and
no inline look (S14, S29; #11).

- **Head, one line:** a shield mark (`shield-check-line`), a plain title,
  and the app's name quiet at the right. "1 of 3" when more wait. No " · ",
  no capitals, no separate "App · Session" line. A card raised in a helper
  session names it: "Ash, in the helper Water reminder" (#60).
- **Titles by kind:** "Run a command?", "Change a file?", "Open a folder
  outside Ash's reach?", "Let Ash use Browser?" with the tool's title, an
  app question's own `facts.title`. For a click in a view, the tool's title
  is the act, and the label the view sends with the activation is only
  quoted ("The button said: Send thanks"; `04-platform.md` §1.2 item 4).
- **Body:** one sentence; the command or the path as data in a mono chip.
  The labels name the folder's base name; the full path is in the body.
- **Actions:** two buttons, **Not now** (secondary) and the first option
  (primary, gold), plus a **More** menu (`MenuSurface`, opening upward) for
  the durable options ("Allow for this session", "Always allow"). This
  keeps the four answers and stops the wrap onto two lines (#13). Enter and
  Escape stay, shown as `Kbd`.
- **Colour:** outline and tint are `--warn` mixes; gold only on the
  primary button.

### 7.2 Placement

- **Docked:** when the ask belongs to the session on screen, or to a child
  of it (`Ask.authoritySession`), the panel is the top drawer of that
  composer (T3's banner geometry: narrower than the box, rounded top, it
  tucks under the box's edge). The composer grows upward, so the panel
  never covers the transcript. While an approval is open, the editor is
  disabled with its placeholder and the footer hides (decision D9).
- **Docked on an app page's composer:** an own app tells the shell where
  its composer is with `client.asks.anchor(element)`: the `RealmClient`
  type in `packages/contract/src/bridge.ts`, the boot script's `client` in
  `apps/hearthp/src/surfaces/realm.ts`, and the IPC `hs:realm:asks-anchor`
  in the realm preload. The realm chat of the SDK (`client.chat(element)`)
  anchors its composer by itself, so the Notebook's asks dock with no app
  code. The anchor places only the asks of that app's own sessions shown in
  that realm; the shell clamps the rectangle into the slot's visible box and
  draws the panel docked on its top edge, over the guest. The panel's look
  is the design system's and the person's theme, never the app's, so an app
  cannot draw a card that looks like a permission card, and its code cannot
  press an answer. A docked or anchored panel ignores presses for 500 ms
  after it appears or moves, so a click the page provokes cannot land on
  Allow.
- **Floating:** every other ask (a session not on screen, a person's panel
  act, an app page with no anchor, a card raised from Settings) floats
  centred in the inner window (`.hs-window`, so it shows in every mode:
  chat, settings, docs, Marketplace) over a light scrim. With realms as
  `<webview>` guests (`03-shell.md` §6) it draws over an app page.
- The shell chooses the placement from the ask's origin (decision D8).
- An ask of another session also marks that session "needs you" in the
  sidebar.

### 7.3 Questions

An app question (`app:<id>/<kind>`) uses the info variant. Options, when a
question has them, are buttons with number keys (T3); the editor becomes
the free-text answer.

### 7.4 Suggestions

A `suggestion` is an info drawer row: "Scratch Note is not installed.
Install / Not now". It replaces `SuggestionChip`.

## 8 `/` and `@`

Backlog B37, owner S22, issues #85, #98.

- Trigger and ranking from the old `composer-trigger.ts` and
  `ComposerMenu.tsx`, moved into `packages/ui/src/chat/` (the tiers match
  T3's: exact, prefix, word, substring, subsequence; a name beats a
  description). `/` at the start of a line lists the built-in commands,
  then the skills; `@` at the start of a token lists files and folders.
- The menu is a drawer on the composer's top edge (§7's seam), rows with the
  native file icon or the skill's owner icon, the name and the description.
  Up and Down wrap, Enter or Tab accepts, Escape closes until the caret
  leaves the token. Empty and loading words: "Searching files…", "No
  matching files.", "No matching skills."
- A picked file, folder or skill becomes an inline chip in the editor where
  the token was typed. Each kind has its own soft colour from a token
  (`--chip-file`, `--chip-folder`, `--chip-skill`, `01-design-system.md`
  §1; decision D34), with the native icon or the skill's owner icon. The sent message carries them as parts
  (`04-platform.md` §13: `UserPart` `file` and `skill`), and the user
  bubble draws the same chips.
- `ChatSource` gets `skills(target)` and `findFiles(target, q)`, in both
  hosts, where `target` is `{ session }` or, on the empty chat before its
  first message (decision D28), `{ app, project? }` (`04-platform.md` §13).
- "Attach a folder" on the empty chat keeps the folder and its access in
  the draft record (§12) as a chip; the first send creates the session and
  calls `attachRoot` before the message is posted. No session exists
  before that send.
- The `/` menu lists built-in commands first, then skills (decision D31).
  The commands come from one table in `packages/ui/src/chat/commands.ts`
  (name, words, action), so a later command is one row: `/compact` runs the
  ring's Compact, `/fork` forks at the last answer. A command runs on Enter
  and sends no message.

## 9 Message actions

### 9.1 Under an answer

On the final answer of each settled turn, shown on hover (T3), moved below
trailing calls: **Copy** (`file-copy-line`, then `check-line` for 1 s with a
small "Copied" tip), **Fork from here** (`git-fork-line`; S4; the words are
decision D49), and the time
on hover. Fork calls `client.sessions.fork(id, leaf)` with the answer's
entry id and opens the new session. `ChatSource` gets `fork(session,
entry)`; `ChatProps` gets `onOpenSession(id)`.

### 9.2 Under a prompt

Copy, Edit, **Regenerate** (`restart-line`), the branch pager (Hearthscale
has real branches; T3 does not) with chevron glyphs instead of `‹ ›`
characters, and the time, all on hover. Edit keeps the confirmation that
names the hidden exchanges (`Chat.tsx:527-535`).

### 9.3 Forks

A forked session shows "Forked from <title>" at the top of its transcript
(the old client did; `Session.forkedFrom` exists and is not drawn today).
The fork writes no title of its own: it shows its source's title until its
first new turn, then the title rule of `04-platform.md` §6 names it from
that turn (decision D29).

### 9.4 Pin

Pin is new in the rewrite, invisible until a fold, and its promise
("survives every fold") holds only within 10 % of the window
**(report: chat-regressions §3)**. It is deleted (decision D4): the action,
`ChatSource.pin`, `UserRow.pinned`, the realm bridge `pin`, the client
method, the route, the `pin.set` and `pin.cleared` entry types, `state.pins`,
the fork copy, the `PIN_SHARE` loop in compaction, the shell's `pin` handler
(`Shell.tsx:1186`) and the pin mark in `Chat.tsx` (`:677-694`). `PinGlyph`
stays for the sidebar's session pins (`Sidebar.tsx:584-599`). Stored `pin.*`
entries are left behind (`04-platform.md` §17.1).

## 10 Subagents

- A `spawn` row per turn from the turn's `delegate` calls (S15, S32):
  `robot-2-line`, "Handing off to 2 helpers" while live (shine), "2 helpers
  finished" when settled, red tint when one failed.
- Opened, one member row per helper: its title, the agent's display name
  (never the internal key; fixes #35), a status word (Working, Waiting for
  you, Done, Failed, Stopped), and a one-line preview of its latest action.
  A click opens the child session, finished or not (fixes #36).
- The helper's own calls never show in the parent.
- While helpers run, the composer's dock shows T3's banner
  (`apps/web/src/components/ChatView.tsx:6297-6346`,
  `chat/ComposerBannerStack.tsx`), built on the dock's drawer geometry and
  tokens so it matches the composer (its width, radius, glass and inset),
  under the "Working for 12s" row: a pulsing dot, "2 helpers working", **View** (opens the first running helper) and **Stop**
  (stops the turn and its helpers). It shows while any helper of the
  session runs, also after the parent's turn ended, and goes when the last
  one ends (decision D6). It replaces `SubagentStrip`.
- Child sessions also show under their parent in the left sidebar
  (`03-shell.md` §2.3). T3's "Agents" tab in the right panel is not built
  (decision D55).
- The spawn row opens a child the sidebar may not list yet through
  `openCreated` (`03-shell.md` §12.2 L-D9), which lands with this section.

## 11 Views, compaction, notices, changed files

### 11.1 Views

A view is a `view` row after the call that made it, outside the work group,
never folded. The call row reads "Showed Messages" (the view's manifest
title) with the `view` mark. The frame's radius and border come from tokens
(`--r-card`); its theming is in `03-shell.md` §5.

### 11.2 Compaction and notices

- `compaction.folded`: T3's separator row, "Earlier messages were
  compacted", with a disclosure for the summary and the model that wrote it
  (keeping the fact when a cloud model wrote it).
- `compaction.cleared`: a quiet line in the affected call's body ("The
  model no longer sees this output").
- `compaction.failed`, `budget.reached`, `repair.interrupted`: notice rows
  in plain words ("This conversation reached its limit of 40 requests",
  "Hearthscale stopped while these calls ran; their result is unknown").
- While the platform is down, the live turn ends its "Working" state and
  shows "Hearthscale stopped. The reply will not finish." (#6). The chat
  source reads the daemon state.

### 11.3 Changed files

A compact card under the final answer of a turn that wrote files: "Changed
3 files", the names with native icons, and "Show changes", which opens the
panel's Diff for those paths (the old `turnDiff`,
`shell/ChatView.tsx:380-392`). `+` and `-` counts
show when the files are in a repository (`--diff-add`, `--diff-del`).
Shown for every app (decision D25).

## 12 Scroll and durable state

- T3's three scroll modes (report: t3code-chat): following the end, anchoring a new turn (the
  sent message stays near the top while the answer streams), free
  scrolling. Following stops only on a real gesture away (wheel up in the
  list itself, a scrollbar press, PageUp, Home). A disclosure toggle keeps
  the toggled row in place.
- The jump button becomes a pill with words, "Scroll to end" (`hs-jump`).
- The turn rail stays (Hearthscale's own; T3's minimap is the same idea),
  with keyboard support.
- One durable record per session and window:
  `localStorage['shell:mem:<key>'] = { draft, shelf, panel, scroll, open }`
  (the draft is the editor's JSON with its inline chips; the shelf holds
  the path attachments, the asset ids of uploaded pictures and audio,
  comments and selections; a pasted picture on the empty chat, not yet
  uploaded, does not survive a restart), restored on the first view of a key, written with a
  400 ms debounce, removed on `session.deleted`. When a `new:<app>` screen
  becomes a session, its record moves to the session id (today the panel
  is dropped at the first send, `Shell.tsx:1125-1128`). Fixes #87 with
  `03-shell.md` §4.
- The realm chat's record is kept by the host, not in the app's
  `localStorage`: the realm preload reads and writes it through the shell,
  keyed by app and session, so the app's code cannot read the draft of
  another app or change its panel record.

No virtual list for now (decision D3): the grouping removes most rows.

## 13 The realm chat

The realm chat (`client.chat(element)`) gets the same transcript and
composer. The bridge (`packages/contract/src/bridge.ts`, the realm preload)
gets what the new composer needs and the realm lacks today:

- attachments only from `File` objects of a real drop, paste or the shell's
  picker, by §6.6's one rule: the preload resolves the path with
  `webUtils.getPathForFile`; a picture or an audio file is uploaded as an
  asset. A path string from page code never reaches the daemon and never
  mints a grant;
- `fileIcon` for files attached in that realm only;
- `skills`, `findFiles`, `fork`, `levels.get`, and a request that asks the
  shell to open its level menu;
- `capabilities()` answering the titles of the tools used in the realm's
  own sessions only;
- `asks.anchor` (§7.2) and the chat's durable record through the shell
  (§12).

None of them changes authority: setting a level, answering an ask and
granting a folder stay with the shell, which draws its menus and cards over
the guest. Asks of a realm chat dock on its composer through the anchor
(§7.2).

## 14 More from the old client

**(report: lost-features-ledger §4A, §4B)**. Each item is restored in the
slice that builds its part.

| #              | Item                                                                                                                                                                                                                                            | Restore                                                                                                                                                                                                                                                                                    |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| L-A1           | A link in a reply does nothing: `Markdown` has no link handler and main refuses the navigation                                                                                                                                                  | `Markdown` gets an `a` renderer and `onLink(href)`; `ChatSource.openLink(url)`. The shell opens a browser tab in the panel when the app shows the browser panel, else the system browser; the realm chat calls the bridge's new `openLink(url)`, which asks the shell to do the same.      |
| L-A2           | Diff review comments that ride the next prompt (`review.ts`) are gone                                                                                                                                                                           | `review.ts` (old `renderer/src/review.ts`) moves to `packages/ui/src/panel/`; `DiffTab` passes `onComment` (the `Diff` component still supports it); comments are chips on the shelf and a `<review_comment>` block before the prompt text; `anchored()` drops a comment whose rows moved. |
| L-A3           | A terminal selection is pasted as a long fence into the draft                                                                                                                                                                                   | a chip "PowerShell, 12 lines" on the shelf, sent as a `<terminal_selection>` block                                                                                                                                                                                                         |
| L-A4           | "+" lost its menu: "Attach a folder" (`sessions.attachRoot` has no caller)                                                                                                                                                                      | "+" opens an attach menu: files, a folder (the folder picker, then Read only or Read and write, then `attachRoot`); an attached folder is a chip from `Session.roots`                                                                                                                      |
| L-A5, L-A6     | The Connectors submenu, and switching a connector off for one app while it stays attached                                                                                                                                                       | an attach menu section "Connectors" with a switch per attached connector and "Manage connectors"; `ConnectorBinding.disabled` with `PATCH /connectors/:id/attach {app, disabled}` (`04-platform.md` §17)                                                                                   |
| L-A8           | The time each call took                                                                                                                                                                                                                         | shown on hover beside the status                                                                                                                                                                                                                                                           |
| L-A9           | The view does not follow late content and does not go down on send                                                                                                                                                                              | a `ResizeObserver` while following; send and regenerate scroll to the end (§12's anchoring mode)                                                                                                                                                                                           |
| L-A10          | Steers are invisible until the model reads them, and Stop drops them with no trace                                                                                                                                                              | the `queued` row (§2.2); queued text left at Stop goes back into the draft (decision D44)                                                                                                                                                                                                  |
| L-A11          | "Thinking" shows while the turn waits for the person                                                                                                                                                                                            | "Waiting for you", and the timer stops                                                                                                                                                                                                                                                     |
| L-A12          | An app's entry is not drawn, although the model reads its `context`                                                                                                                                                                             | a quiet row with the app's icon and name, the context in a closed disclosure                                                                                                                                                                                                               |
| L-A13          | Nothing marks where the model reads word for word after a fold                                                                                                                                                                                  | a thread mark "The model reads word for word from here" at `compaction.folded.tailStart`                                                                                                                                                                                                   |
| L-A14 to L-A18 | Small losses: a chip's full path on hover, a broken picture keeps its name, the turn rail names a files-only prompt, Copy only with text, Edit of a files-only prompt                                                                           | as the old client (`shell/ChatView.tsx` 1242, 1380-1383, 1766-1796, 1908; `FileChip.tsx:15-23`)                                                                                                                                                                                            |
| L-A19          | A failed upload is skipped silently                                                                                                                                                                                                             | the refusal under the shelf in words                                                                                                                                                                                                                                                       |
| L-A20          | The placeholder no longer says that files can be added                                                                                                                                                                                          | §6.1's placeholder names `@` and attaching                                                                                                                                                                                                                                                 |
| L-B1           | One plain sentence per kind of card: the connector's new tools with their descriptions, a device sign-in's code and address, the terminal's "your own shell, outside the sandbox", the dev link, the sandbox denial, a folder request's purpose | a sentence branch per ask kind in `AskPanel`; the tool list as rows of name and description                                                                                                                                                                                                |
| L-B2           | An app backend's "Choose a folder" card cannot pick: the answer has no path                                                                                                                                                                     | the shell opens the folder or file picker before it answers; `AskAnswer.path` for an option the core marks as a pick (`04-platform.md` §17)                                                                                                                                                |
| L-B3           | Cards raised from Settings (connector review, sign-in) cannot be seen                                                                                                                                                                           | the floating placement is in `.hs-window`, over every mode (§7.2)                                                                                                                                                                                                                          |

## 15 Deletions

`chat/rows.ts`, `chat/SubagentStrip.tsx`, `chat/SuggestionChip.tsx`,
`AskCard.tsx`, `PermissionCard.tsx`, `HarnessView.tsx` (sheet and
`ContextMeter`), `LiveStatus` inside rows (it stays for block use only if
any caller remains), `FoldCard`, `FailureCard`, `ReasoningBlock` and
`ToolLine` in `Chat.tsx`, `TOOL_WORDS`, the `.hs-card-layer`, `.hs-card-app`,
`.hs-context-*`, `.hs-harness-*`, `.hs-subagent-*`, `hs-running-tool-*` and
`hs-tool-output` rules, the pin chain (§9.4), the design previews of deleted
components. `CLASSES.md` and the previews are updated in the same slice.
