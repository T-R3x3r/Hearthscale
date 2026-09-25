# Issues found in the end-to-end test of the platform rewrite

Test run of 2026-09-25 on the development PC, against `main` at
`1fdc4514`. The screenshots are in [`issues/`](issues/). Each issue has a
number, a type and the screenshot that shows it.

Types: **Bug** (a function does not do what it must), **Regression** (the
client before the rewrite had it, the rewrite does not), **UI** (layout or
look), **UX** (words, flow or missing control), **Model** (the local model
does not use the function correctly), **CLI**, **Note** (an observation,
not a defect).

## How the test ran

- The dev desktop (`pnpm --filter @hearthscale/desktop dev`) on a new,
  empty data root (`HEARTHSCALE_DATA_ROOT`), so the first run showed.
- The real inference Server of this PC: Qwen3 4B for chat, Qwen3 0.6B as
  the utility model, Qwen2.5-VL 3B for pictures, the local image and
  speech runtimes.
- The local Marketplace catalogue (`HEARTHSCALE_MARKET_URL`) with Ash
  5.1.0, Browser 1.0.0, Schedules 1.0.0, Scratch Notebook, Scratch Post,
  Scratch Note, Picture and the Scratch Echo connector.
- The window was operated with real clicks and keys where it matters (file
  dialogs, terminal, realm pages, view buttons) and with a script in the
  renderer for the rest. Screenshots are real screen captures.
- The CLI (`hearthscale`) ran against the same daemon.
- The updater was tested on the installed client: a 0.1.1 package on the
  local update feed, the installed 0.1.0 client updated from it.
- Videos of the main flows are on this PC in
  `C:\Users\Bebob\hs-verify\tour\video\` (not in the repository).

## Summary

- 98 notes: 31 bugs and regressions, 67 UI, UX, model, CLI, docs issues and
  notes.
- These functions work end to end: onboarding and first-run install, chat
  with stream, stop, steer, edit and branches, crash recovery, core tools,
  permission cards and grants, attachments (PDF and picture), the right
  panel (Files, Diff, Terminal, Browser), the Marketplace with
  recommendations, the capability bus, plugins and connectors, the Browser
  plugin with handoff, image generation, sub-agents, projects with
  instructions, fork and move, the memory store, the Notebook realm with
  its chat, views in both hosts, Schedules by hand, quarantine, dev links
  with rebuild, the CLI, the updater with the drain.
- The most important problems:
  1. Auto raises permission cards (#28, #29). The decided rule is that
     Auto never asks.
  2. Views cannot be read with the default "System" colour scheme in a
     dark window (#51, #57).
  3. Projects disappear after a restart (#86), and archived conversations
     cannot be found again (#88).
  4. Sessions never get a title (#4), so the sidebar is a list of "New
     session".
  5. Memory recall fails when the model writes into a subfolder (#45).
  6. The "platform stopped" bar cannot be seen (#5).
  7. A schedule made by Ash never runs (#63), and a finished run sends no
     notification (#65).
  8. The Browser plugin cannot show its tab (#31), and its find answer
     leaves out the text it found (#30).
  9. The local model has difficulty with the capability bus (#27, #68).

## Issues

### First run and Marketplace

- **#1 · UI.** The sidebar shows the same cube for every app. The manifest
  icon is not used (`Shell.tsx:500`). Schedules declares `icon.svg`.
  ![](issues/02-ash-empty.jpg)
- **#2 · UX.** With no app installed, the sidebar says "Copy an app into
  the platform's apps folder to begin." These are developer words. A
  person must be sent to the Marketplace. ![](issues/01-first-start.jpg)
- **#3 · Note.** Onboarding "Install Ash" and "Install Schedules" work and
  show "Installed". ![](issues/01-onboarding-5.jpg)
- **#24 · UX.** The Marketplace detail page shows raw facts in a grid:
  "Capability tool:click", "Tool click:mutating,outbound", "Uses surface".
  The app settings page words the same facts for people.
  ![](issues/34-market-browser-facts.jpg)
- **#25 · UX, question.** Install on a plugin page enables the plugin at
  once. No card tells the person what it gets (the Browser drives the
  signed-in browser). The Install press is the only consent.
- **#26 · Bug.** Onboarding "Install Ash" does not install or offer Ash's
  recommended Browser plugin. The Marketplace page of a package with
  recommendations opens an "Install 2" dialog with switches. After the
  first run, Ash's page says "Works with browser, offered when you
  install", but it was never offered. ![](issues/36-scratchpost.jpg)

### Chat and sessions

- **#4 · Regression.** Sessions keep the title "New session". The client
  before the rewrite made a title after the first turn
  (`packages/platform/src/server.ts:2487` at `8eef941e`).
  ![](issues/03-first-chat-done.jpg)
- **#5 · Bug.** When the platform stops, the bar "The platform stopped with
  exit code 1. Restart" is in the page, but the title bar paints over it.
  The person sees no message and no Restart button.
  ![](issues/06-daemon-killed.jpg)
- **#6 · UI.** While the platform is down, the transcript keeps "Working
  for Ns, Thinking" and the stop button. Nothing says that the turn is
  lost until a restart.
- **#17 · UX.** "New conversation" adds an empty "New session" row at
  once, before anything is sent. ![](issues/26-pdf-chip.jpg)
- **#46 · UX.** A fork has the same title as the original, with no mark.
  The copied turns say "Worked for 0s". ![](issues/52-forked.jpg)
- **#47 · UI.** The hover actions on a session row cover its title.
  ![](issues/52-forked.jpg)
- **#79 · UX.** Back from Help goes to the Settings page that was open
  before, not to the conversation. Two Backs are necessary.
- **#87 · Regression.** Open panel tabs are lost at a reload. The client
  before the rewrite kept them. (The lost draft is in the backlog.)
  ![](issues/83-after-reload.jpg)
- **#88 · Regression.** An archived conversation cannot be found again. No
  page lists archived sessions or unarchives them. The Settings archive
  section of the old client was deleted.

### Tools, permissions and the sandbox

- **#9 · Bug.** `rm ash/shopping_list.txt` in Ash's own workspace fails
  inside the fence ("cannot remove"). The file was written a minute before
  by Ash's write tool. A person at Supervised then gets an "outside the
  fence" card for a file that the app owns. ![](issues/22-bash-card.jpg)
- **#10 · Bug, UI.** The fence card joins the path and the command's
  error: "reach outside its fence: C:\...\workspace\ash\cannot remove
  'ash\shopping_list.txt". The path is wrong.
  ![](issues/22-bash-card.jpg)
- **#11 · UI.** The card buttons use inline styles. "Allow" is a span with
  no `hs-*` class, so a theme cannot select it.
- **#12 · Design.** The read, write and find tools describe `path` as "the
  path inside the root" and do not say that an absolute path is accepted.
  The model changed `C:\hs-outside\note.txt` to `home/hs-outside/note.txt`
  three times. The folder card comes up only when the person gives the
  tool the absolute path.
- **#13 · UI.** The folder card has four buttons that do not fit on one
  line. "Allow once", the main action, goes alone to a second line.
  ![](issues/23-root-card.jpg)
- **#14 · Design.** On Windows the model writes `rm -r C:\hs-outside`. The
  shell removes the backslashes and the command fails. The bash tool does
  not tell the model to use forward slashes.
  ![](issues/25-auto-refused.jpg)
- **#15 · Bug.** At Auto the reviewer gave no verdict for
  `rm -r C:/hs-outside` ("no review of this call was obtained"). The
  refusal came from a failure, not from a review. The utility model is
  Qwen3 0.6B. Other commands got a verdict.
  ![](issues/25-auto-refused-detail.jpg)
- **#16 · UI.** An open tool row shows the raw JSON arguments and the
  refusal two times. ![](issues/25-auto-refused-detail.jpg)
- **#22 · Bug, UX.** The Terminal tab raises "Ash wants to use
  C:\Users\Bebob. The folder is outside every folder Ash reaches", but the
  home folder is one of Ash's roots. The person opened the terminal, not
  Ash. The card offers "Always read" for a shell.
  ![](issues/31-terminal-card.jpg)
- **#23 · UI.** Cards are glass. A white chat bubble behind a card makes
  the card text hard to read. ![](issues/31-terminal-card.jpg)
- **#28 · Bug.** At Auto, a card "PERMISSION · BROWSER_NAVIGATE. Ash wants
  to use browser_navigate" came up. The decided rule is that Auto never
  asks. The card also shows the raw tool id.
  ![](issues/38-ash-browses-explicit.jpg)
- **#29 · Bug.** A second card at Auto: "Browser wants to read
  https://en.wikipedia.org, where you are signed in". The person is not
  signed in. One visit in the panel browser left an `httpOnly` cookie,
  which counts as signed in (the weak measure is in the backlog).
  ![](issues/38-signed-in-card.jpg)
- **#89 · UX.** The Permissions page offers "Grant a folder" to plugins
  with no file tools (Browser). The "Other" group shows a terminal grant
  and a website grant with a folder icon.
  ![](issues/87-grant-folder-done.jpg)
- **#90 · Bug.** "Grant a folder" with the "Read only" switch off stores
  `fs.read` all the same. The switch has no effect.
  ![](issues/87-grant-folder-done.jpg)
- **#93 · Note.** At Auto, `rm C:/hs-outside/s5b-note.txt` ran with no card
  after the reviewer approved it. This agrees with the design.

### Attachments, pictures and the right panel

- **#18 · UI.** Reading an attachment shows "Read
  asset/9bd1b3101d99c263e57..." (a 64-character hash) instead of the file
  name. ![](issues/26-pdf-answer.jpg)
- **#19 · UX.** A described picture says "described by
  hearthd/ggml-org/qwen2.5-vl-3b", a raw model id.
  ![](issues/27-image-answer.jpg)
- **#20 · Bug.** The picture description contains the person's message as
  if it were text in the picture: "The text reads: 'These are three photos
  from my trip…'". ![](issues/27-image-description.jpg)
- **#21 · Bug.** The Files tab opens at `C:\` and lists the whole drive,
  not the home folder. ![](issues/29-panel-files.jpg)
- **#33 · UX.** A relative link that the model writes ("View image",
  `image-1.png`) is clickable and goes nowhere.
  ![](issues/41-generate.jpg)
- **#91 · Bug, UI.** Generated speech cannot be played. The tool says that
  the audio is "already shown to the person", but the transcript has no
  audio player. The reply then shows the raw asset hash.
  ![](issues/89-speech.jpg)
- **#92 · Model.** Asked to speak the attached note, the model made speech
  for "The quick brown fox jumps over the lazy dog."
  ![](issues/89-speech-row.jpg)

### Apps, realms and views

- **#48 · UI.** The Notebook (an `own` realm) has no header with the panel
  button, the context meter and the model picker. From an own-realm app
  the person cannot open the panel. ![](issues/53-notebook.jpg)
- **#49 · UX.** When another app is selected, the project and the hover
  state of the last app stay open in the sidebar.
  ![](issues/53-notebook.jpg)
- **#50 · UI.** The inline view is too short. A list with one message gets
  a scroll bar. ![](issues/54-notebook-view.jpg)
- **#51 · Bug, UI.** With the colour scheme "System" (the default) in a
  dark window, a view keeps its light rows and dark text on a dark header.
  "1 message" and "Open in the sidebar" cannot be read. With "Dark" chosen
  by hand, the same view is dark and correct. The view gets no resolved
  scheme when the setting is "System". ![](issues/56-view-in-panel.jpg)
  ![](issues/100-view-system-scheme.jpg)
- **#52 · UI.** A view in the panel still shows its own "Open in the
  sidebar" button. ![](issues/56-view-in-panel.jpg)
- **#53 · UI.** The panel tab of a view is titled with the raw view id
  "message-list". ![](issues/56-view-in-panel.jpg)
- **#54 · UI.** When the panel opens, the Notebook chat column shrinks to
  about 250 px. The bubbles and the inline view break after every word,
  and the composer covers the transcript.
  ![](issues/56-view-in-panel.jpg)
- **#55 · UI.** The inline view in the Notebook shows the debug text
  "display mode pip". ![](issues/56-view-in-panel.jpg)
- **#56 · UX.** "Send thanks" in a view raises a card with the tool id
  ("SCRATCHPOST_SEND, wants to use scratchpost_send"). The card does not
  say "Send thanks". ![](issues/57-send-thanks.jpg)
- **#57 · Bug, UI.** The same view inside Ash's chat has the same problem
  as #51 with "System". ![](issues/58-view-in-ash.jpg)
- **#72 · Note.** With "Light", the view looks correct (same cause as
  #51). ![](issues/72-view-light.jpg)
- **#73 · Bug.** A Notebook conversation selected in the shell sidebar
  does not open in the Notebook page; the page stays on its start screen.
  ![](issues/72-notebook-light.jpg)
- **#82 · UI.** An app page says "Works with scratchecho" (a connector id)
  and shows raw environment words ("process", "files enforced · network
  enforced · child processes enforced").
  ![](issues/79-suggestion-install.jpg)
- **#83 · UX.** An app page has no Disable control, only "Revoke every
  permission" and "Remove". The daemon has `POST /apps/:id/disable`.
  ![](issues/80-plugin-page.jpg)
- **#84 · UX.** The Remove dialog says that leftovers "stay as leftovers
  you can clear from the apps list". After the removal, no page lists
  them. ![](issues/81-removed.jpg)

### Settings

- **#7 · UI.** On an app page, the "Permission level" row has no inner
  padding. ![](issues/18-settings-ash-2.jpg)
- **#8 · UX.** Settings, Skills lists a skill by its folder id
  ("summarise") with "found in the ash app's folder". A skill cannot be
  turned off. ![](issues/17-settings-skills.jpg)
- **#37 · UX.** The context meter opens a developer panel: prompt layers,
  token counts per tool schema, "Prefix hash 2ff3f79e". Nothing is worded
  for a person who knows nothing about AI.
  ![](issues/43-context-meter.jpg)
- **#41 · UI.** Memory: the switch "Agents keep notes between
  conversations" is on, but its text describes the off state ("Off, no
  agent gets a memory root…"). ![](issues/49-memory-page.jpg)
- **#42 · UI.** Memory: the file rows have no inner padding. The store
  shows a raw folder path with the project UUID.
  ![](issues/49-memory-page.jpg)
- **#43 · UI.** The Settings navigation uses generic marks for every app,
  not the app icons. ![](issues/49-memory-page.jpg)
- **#66 · UI.** Connectors lists the connector by its id "scratchecho",
  not "Scratch Echo". The row has no inner padding.
  ![](issues/66-connectors.jpg)
- **#67 · UX.** The connector form asks for an "id (e.g. gmail)" and an
  MCP URL. The placeholders are aligned right.
  ![](issues/66-connectors.jpg)
- **#69 · UI.** The model picker shows file names
  ("Ternary-Bonsai-1.7B-gguf") next to clean names ("Qwen3 4B"). The
  header shows the model in capitals. ![](issues/69-model-picker.jpg)
- **#70 · UX.** Providers, This device opens nothing: no model list, no
  link to the Server window. ![](issues/70-providers-device.jpg)
- **#71 · UX.** The Add provider form is for developers ("key — goes to
  the OS keychain, never a file", "context window", "Takes tool
  definitions"). ![](issues/70-add-provider.jpg)
- **#81 · UI.** The "Server" tooltip stays on the screen after a click on
  the title bar button, over the context meter.
  ![](issues/78-suggestion.jpg)

### Long conversations, helpers, projects, memory and skills

- **#34 · Bug.** `delegate` refuses the agent "Ash": "Ash declares no
  agent named 'Ash'". The manifest names the agent "Ash"; its internal id
  is "agent". The model tried three times and stopped.
  ![](issues/42-delegate.jpg)
- **#35 · UI.** The helper chip says "AGENT" (the internal id), not Ash.
  ![](issues/42-delegate-running.jpg)
- **#36 · UX.** A finished helper conversation cannot be opened. The strip
  shows only running helpers, helpers are not in the sidebar, and the
  delegate row has no link.
- **#38 · Bug, UX.** "Summarise now" does nothing visible on a short
  conversation. The route answers `{compacted: true}` but writes no fold,
  and nothing tells the person. ![](issues/44-compaction.jpg)
- **#39 · UX.** Conversations in a project are listed at the same level as
  all the other conversations of the app.
  ![](issues/48-project-chat.jpg)
- **#40 · Model.** Memory writes went to `memory/memory/index.md`: the
  model added a `memory` folder inside the memory root.
  ![](issues/48-project-chat.jpg)
- **#44 · UX.** A click on a project row closes its list and shows the
  app's start page with no project name. It is not clear that a new
  message goes into the project. ![](issues/50-project-open.jpg)
- **#45 · Bug.** Memory recall fails. The platform reads
  `<store>/index.md` for the prompt, but the file is at
  `<store>/memory/index.md` (#40). In the next conversation Ash answered
  "not found in the project files or memory". The write tool lets the
  model make the wrong layout. ![](issues/50-memory-recall.jpg)
- **#58 · UX.** With a project open, conversations that are not in the
  project are indented under the project row.
  ![](issues/58-view-in-ash.jpg)
- **#85 · Note.** Ash did not read the "summarise" skill for a summary
  request (no tool row reads the skill). The answer had three bullets, one
  of them longer than the skill allows. With no `/` menu, the person
  cannot ask for a skill by name. ![](issues/82-skill.jpg)
- **#86 · Bug.** Projects disappear from the sidebar after a reload or
  restart. The shell loads the project list only on a `project.changed`
  event (`Shell.tsx:367`), never at start. `GET /projects` still lists the
  project. ![](issues/83-after-reload.jpg)

### Connectors, the capability bus and the Browser plugin

- **#27 · Model.** The local model has difficulty with the bus. Ash called
  `browser_navigate` directly ("describe browser_navigate with
  tool_describe before calling it"), then called `generate` by mistake,
  then invented an answer ("finished in 1999, confirmed by the Wikipedia
  page"). ![](issues/37-ash-browses.jpg)
- **#30 · Bug, plugin.** `browser_find_text` answers "Scrolled to
  'completed'" and the element list from the top of the page, not the text
  it found. The model cannot read the fact.
  ![](issues/38-find-text-result.jpg)
- **#31 · Bug, plugin.** The Browser plugin's `show` tool is not declared
  `outbound`, and surface commands need `outbound`. Every call fails ("this
  tool is not declared outbound"). An agent can never show its tab.
  ![](issues/39-browser-shown.jpg)
- **#32 · Note.** Browser answers are long element lists. Two calls took
  the context meter from 22 % to 57 %. ![](issues/40-handoff.jpg)
- **#68 · Model.** After the connector was attached, the model faked the
  connector call with `bash` (`echo 'HELLO FROM THE TOUR'`).
  ![](issues/68-connector-call.jpg)
- **#80 · UX.** A suggestion chip ("The agent suggests Scratch Note…
  Install") comes up only after the agent calls the missing tool. A
  `tool_search` that lists "not installed: suggested" raises nothing.
  ![](issues/78-suggestion.jpg)

### Schedules

- **#59 · UI.** The Schedules page does not use the design system: inputs
  with no borders, selects with arrows at the far right, a small "Create"
  button. ![](issues/59-schedules.jpg)
- **#60 · UX.** A card raised in a helper conversation says only "Ash".
  The parent transcript shows "delegate done" and nothing about the
  schedule. ![](issues/60-ash-schedules.jpg)
- **#61 · Bug, model.** "Every minute" became `0 * * * *` (every hour),
  titled "Drink water every minute". Nothing reads the schedule back in
  words for the person to confirm. ![](issues/61-schedules-list.jpg)
- **#62 · UX.** A schedule row shows "default" and raw cron text, not
  "Every hour, in Ash". ![](issues/61-schedules-list.jpg)
- **#63 · Bug.** The schedule that Ash made names the app "default".
  Schedules accepts it, and every run fails: "refused: no enabled app
  'default'". ![](issues/62-schedule-run.jpg)
- **#64 · Bug.** A run's conversation title uses UTC ("Plant check ·
  2026-09-25 12:04") while the clock shows 14:04.
  ![](issues/64-schedule-ran.jpg)
- **#65 · Bug, UX.** A finished run sends no notification. A notification
  from the client itself shows a toast, so Schedules did not send one. The
  form has no notification choice. ![](issues/86-notification.jpg)

### Help, docs and CLI

- **#74 · Test gap.** Help reads only `https://hearthscale.com`, where the
  pages answer 404 today, so Help shows "could not be read". A dev build
  cannot point it to the local site. ![](issues/74-help.jpg)
- **#75 · Bug, CLI.** `hearthscale authority` prints the log, then always
  ends with an unhandled error (401 "no live attachment holds this token")
  and exit code 1.
- **#76 · CLI.** The authority log says "answered a origin card" and
  "answered a app:browser/handoff card".
- **#77 · CLI.** `hearthscale model role chat` says "chat: none" while
  Providers says "Automatic". The list has cards that differ only by a
  hash suffix.
- **#98 · Docs.** `developers/apps/agent.md` says "People can also pick
  one with `/` in the composer", but the composer has no `/` menu (#85).
- **#78 · Bug, CLI.** `hearthscale chat` refuses with "No chat role is
  set" on a new install, but the window chats with the automatic choice.

### Updater (installed client)

- **#94 · UX.** During the drain, the count "Finishing N turns…" shows
  only on Settings, General. After Restart from the title bar icon, the
  icon goes away, the reply continues, and later the window closes with
  no message. ![](issues/98-draining.jpg)
- **#95 · Note.** The client downloaded the whole 0.1.1 package two times
  (2 × 195 MB) after it read both blockmaps. The differential download had
  no effect.
- **#96 · Note.** After the update, the header says "NO MODEL" for about a
  minute, because the Server starts again with the client.
  ![](issues/99-after-update.jpg)
- **#97 · UX.** The update control is a small orange icon in the title bar
  with no words. One click downloads with no confirmation; the icon then
  becomes a ring. ![](issues/93-update-ready.jpg)

## What worked

Each item was done in the real window or the CLI and gave the correct
result.

- Onboarding: five pages, install offers from the catalogue, "Installed"
  state. ![](issues/01-onboarding-5.jpg)
- Chat: stream, stop ("Stopped here."), steer during a reply, edit with
  "Regenerate from here?", branches with the pager (1 / 2, 2 / 2), pins.
  ![](issues/05-branch-pager.jpg)
- Crash recovery: a killed daemon, Restart, then "Interrupted: Hearthscale
  stopped while this reply was streaming."
- Tools: write, read, bash, find; the fence card with Allow; the folder
  card with "Always read", stored as a grant; per-app levels; Auto refuses
  bash without a card. ![](issues/22-bash-allowed.jpg)
- Attachments through the real file dialog: a PDF answered correctly (GBP
  156, due 3 October 2026), a photo described by the vision model.
- Right panel: Files with "Add to chat", Diff of a git folder, Terminal
  with real keys after two cards, Browser by hand.
  ![](issues/32-panel-browser.jpg)
- Marketplace: detail pages, install, "Install 2" with a recommended
  connector, the suggestion chip installing a missing plugin.
- Capability bus: plugin tools and connector tools called through
  `tool_describe` and `tool_call` when named exactly.
  ![](issues/67-connector-page.jpg)
- Browser plugin: navigate in a hidden tab, the signed-in card, the
  handoff card with the tab moved into the panel and "Done".
  ![](issues/40-handoff.jpg)
- Image generation (512 × 512 picture in the chat).
  ![](issues/41-generate.jpg)
- Sub-agents: the helper chip while it runs, the answer returned.
  ![](issues/42-delegate-running.jpg)
- Projects: create, instructions, fork, rename, "Move to", archive.
  ![](issues/47-project-instructions.jpg)
- Memory: the store, edit, delete.
- Notebook realm: its own page with the standard chat, real typing, a view
  inline, Reply drafts into the composer (![](issues/55-view-reply.jpg)),
  "Open in the sidebar" opens a panel tab, "Send thanks" raises the
  shell's card over the realm and sends after "Allow once".
  ![](issues/57-send-thanks-done.jpg)
- Schedules: a schedule made in the form, "Run now", the run's
  conversation. ![](issues/63-schedule-created.jpg)
- Connectors: the connector page, per-app switches.
- Model picker: switching the model in a conversation.
- Appearance: light and dark scheme.
- Quarantine after three crashes in five minutes, and Enable clears it.
  ![](issues/85-quarantined.jpg)
- Dev link: `hearthscale dev` links an app, a backend edit rebuilds it and
  the next call uses the new code.
- CLI: `doctor`, `authority` (with #75), `model role`, `sandbox status`,
  `account`, `chat`, `pack`, `logs`; `fsck` refuses while the daemon runs.
- Server window opens from the title bar.
  ![](issues/76-server-window.jpg)
- OS notification from the client. ![](issues/86-notification.jpg)
- Updater: the installed 0.1.0 client found 0.1.1 on the local feed,
  downloaded it, showed "Hearthscale restarts to install 0.1.1. Running
  turns finish first, up to 30 seconds", waited until the running reply
  was complete, closed, ran the installer and started again as 0.1.1. The
  reply was complete after the restart.
  ![](issues/95-install-draining.jpg)

## Videos

On this PC in `C:\Users\Bebob\hs-verify\tour\video\`:

- `v1-onboarding.mp4`: the five onboarding pages.
- `v2-chat-steer-stop.mp4`: a reply, a steer during a reply, stop.
- `v3-right-panel.mp4`: Files, Diff, Browser in the panel, full width.
- `v4-notebook-view.mp4`, `v4-notebook-view-buttons.mp4`,
  `v4-notebook-open-in-sidebar.mp4`: the Notebook realm, a view, Reply,
  Open in the sidebar.
- `v5-browser-handoff.mp4`: Ash browses, the tool card, the handoff card,
  the tab in the panel.
- `v6-schedule-run.mp4`: Run now, the run's conversation.

## Not tested

- The installer and the bootstrapper were tested before the merge and not
  again.
- `hearthscale publish`, account link, a second computer, pairing, remote
  Servers, Ollama, LM Studio, a cloud provider, OAuth connectors, an http
  connector.
- App panels (`contributes.panels`) and readers (`contributes.formats`):
  no catalogue app declares them.
- Music, transcription and embedding jobs; budgets.
- The documentation site pages (Help could not load them, #74).
