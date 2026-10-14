# Backlog

What is not built, one entry each, in the order to build it: first what is
unsafe or wrong in what ships and what a release needs, then the foundations
that later capabilities stand on, then the rest. Inside a section an entry
comes after what it needs, then by value. The last two sections wait on a
person's decision or on a step outside the repository.

## Safety

- **The floor over other apps' memory stores.** The floor does not cover
  `<data>/roots`, so at Full access an agent of one app writes into another
  app's memory store with no card. The memory tool keeps write access to its
  own app's store.
- **The floor for a command with no fence.** Where no fence is enforced (on
  Windows before the sandbox setup, and on a Linux without bubblewrap,
  Landlock or systemd's `busctl`), an agent's command runs with the person's
  own access: at Full access it can read the keychain and reach the
  platform's port, and at Auto a fixed list refuses such a command with no
  review although a Supervised card can allow it. One check at every level
  below Bypass all permissions holds the floor for these commands.
- **The judge over a recursive search of a repository.** At Auto with no
  fence, a recursive search of the working folder, such as `grep -r` or
  `rg -uu`, reads a repository's `.git/config`, which can hold a remote's
  token, with no review; the judge sends only an operand with a `.git` part
  to the review.
- **Fence approvals that outlive Full access.** At Full access, what the
  fence kept a command or a program from is allowed for the rest of its
  conversation or its app, in memory until a restart, and stays allowed
  when the level drops. The fence keeps no record of which approvals the
  level made, so it cannot drop them with the level.
- **Opens that hold the folder they checked.** Every root, mount and floor
  check resolves a path's real place at the time of the call, and the file
  is then opened by its path; a fenced program that puts a link in place of
  a folder between the check and the open is not caught. Opens relative to
  a handle of the checked folder close that window.
- **A protected folder for the Windows sandbox helper.** The fence places
  its copy of `srt-win.exe` in `C:\ProgramData\hearthscale`; another user
  can create that folder first, or a file under the copy's name, and so
  keep the fence from placing it ("Not enforced"). The elevated setup must
  create the folder, owned by Administrators.
- **One sandbox account per Windows user.** Every Windows user of one
  computer shares `hs-sandbox` and its folder grants, so one user's agent
  can read and change the folders kept for another, any local user can
  read and decrypt the account's stored password, and a release in one
  user's record takes the account's ACEs off a folder that another user's
  record holds until that user's next command writes them again.
- **Folders a fenced command reaches through Users or Everyone.** A
  fenced command's token keeps both groups, as no program starts without
  them. So a command reads every folder that a drive root's stock DACL
  opens to `Users` (`C:\temp`, `C:\dev`, each folder of a second drive),
  and writes the folders some installers open to `Users` or `Everyone` (on
  the test PC a game launcher in `Program Files (x86)` and folders in
  `ProgramData` with a DACL of their own). The file-system driver for the
  Windows fence closes both.
- **WMI in a fenced command.** WMI admits Authenticated Users, which a
  fenced command's token holds deny-only, so `Get-CimInstance` and
  `tasklist /fi` fail inside the fence; the setup must give the sandbox
  group read access to the WMI namespaces commands query.
- **The fence where a drive root takes no new folder.** The probe proves
  that a fenced command cannot write a folder nobody gave it by making one
  in the root of the temp folder's drive; where the person cannot make a
  folder there, as on some managed computers, the fence reports "Not
  enforced".
- **A site's permission request in an app's web page.** A site in an app's
  web page gets the camera, the microphone, the location and clipboard
  writes as its app declares them, for every site alike, with no question; a
  card on the tab must let the person allow one for that site, as a browser
  asks.
- **CSS escapes in the theme lint.** Neither copy of the lint
  (`checkThemeFiles` in `packages/contract`, which the Marketplace scan and
  the client's theme install use, and `hearthscale pack`) decodes CSS
  escapes, so an unquoted `u\72l(` passes as a remote source.

## Faults in the daemon, the Server and views

- **Importing a remote MCP app with view network hosts.** `hearthscale import` writes an `environment` for the hosts, but package validation rejects it when the app has only remote servers and `ui://` views.

- **The reply of a turn that ended with none.** `wait_agents` and a
  backend's `sessions.wait` answer a turn that ended before its first
  reply, such as a failed or a cancelled one, with the text of an earlier
  turn's reply.
- **Turn and call ids with a collision check.** They are 32-bit random ids
  with no check, so a repeated call id pairs a new call with an old result;
  entry ids are checked.
- **Queued messages that are lost.** Messages queued to a running turn live
  only in memory: those behind a card are lost when the daemon stops, and
  those behind a turn that failed on a full disk are dropped with a line in
  the local log, although their sender was told they were queued.
- **A turn whose end the disk does not take.** When a turn fails because
  its log takes no append, its end waits in memory, and the conversation
  shows as running until a restart writes the end, or a Stop or the next
  message does once the disk has room; the daemon holds the failure.
- **A frozen conversation's refusal in words.** A conversation whose log
  could not be cut back after a failed append refuses every later append
  with `storage.full` as its message, under the code `refused`, which the
  routes send as the words.
- **Services started again after they stop.** A service backend that
  crashes below the quarantine limit, or stops for a changed mount, starts
  again only at its next call or at the next change of an app's state, so a
  service that works from its own timer stays down until then.
- **Plain words for an unstreamed chat when a model's process ends.** When
  only a model's own process ends during a chat that is not streamed,
  hearthd answers 502 `engine_failed` with the router's own words ("proxy
  error: Failed to read connection") rather than "The runtime stopped
  before it answered. Send the request again.", because it cannot tell
  that answer from another failure the router reports. The desktop always
  streams, so only an API caller that does not stream sees these words.
- **Render jobs nobody follows.** A platform daemon that stops while a
  render job runs leaves the job on the Server, which finishes it for nobody
  and holds the GPU until then; the daemon keeps the job id only in memory,
  so at its next start it settles the call with an unknown outcome and does
  not cancel the job.
- **Secrets for MCP servers.** No form takes the secrets that a server's
  `env` names: a connector installed from the Marketplace gets none, so one
  that needs a secret cannot start; the folder form takes one secret; and
  an app's bundled server reads `app:<id>/secret/<name>`, which only the
  app's backend writes.
- **The browser sign-in's listener, from the card to the end.** For a
  connector, the window opens its loopback listener before the sign-in card
  and gives it ten minutes from then, so the time the card waits counts
  against the browser; the listener stays open when the daemon ends the
  sign-in; and the Connectors page stays busy with no Cancel while it waits.
- **A view's waiting terminal line after its shell changes.** A line a
  view typed that waits for a card or a review is written into the terminal
  id when the answer comes; when the window closed that shell and a new one
  opened under the same id, the line goes into the new shell.
- **Who decided a call, in a fork.** A fork copies no `consent.decision`,
  so the fork's rows of the copied calls do not show who decided them.
- **An origin for the core's own words.** The core's "Call finish now"
  reminder is written with origin `steer`, so the reviewer counts it as the
  person's words; the contract has no origin for the core.
- **Words for what the fence kept a program from reading.** A command the
  fence keeps from a path tells the agent why; an app's program that `exec`
  runs gets no words for a read the fence refused.
- **A fenced command that runs longer than a day.** At each daemon start
  the Windows fence removes the entries of the shared temp folder and of the
  run folders that are older than a day; a command that runs then loses the
  temp files it does not hold open.
- **A view's shared worker on the network.** A request with no frame is
  admitted only as the window's own navigation, so a view's shared worker
  reaches none of its app's declared hosts; a dedicated worker does.
- **A view's end of the bridge without console logging.** A view connects
  with the MCP Apps SDK's `PostMessageTransport` from `/ui/mcp-apps.js`,
  which passes every message to `console.debug`, and Chromium keeps the last
  1,000 console messages with all they hold, so a view in front all day
  keeps its recent messages (Ash's grew about 75 KB a scheduled run). The
  window's end uses `FrameTransport`; the view's end needs the same in the
  app SDK, or the SDK without its logging.
- **A paired Server after it restarts.** A paired Server whose computer
  restarts, or whose Server updates, is not dialled again: its row says it
  did not answer until the person presses Check again.
- **The daemon's last growth over scheduled runs.** About 3.5 KB a
  scheduled run stays in `hearthp` that no crate's own records explain
  (2.3 KB more is SQLite's page cache, which stops at 2 MB); a run with a
  counting allocator would name it.
- **A Server that fails at start.** The Server window stays open in its
  failed state with the port closed, so the client keeps the composer on
  "Starting the Server…" with no end, and the reason shows only in the
  hidden Server window.

## The release

- **The first-party apps on their `main`.** The platform takes only
  manifest api 6. Ash, Browser and Schedules are api 4 on their `main` and
  Artifacts is api 1, so the platform refuses all four; their views are on
  the branches `parity/c3`, `parity/c1`, `parity/c4` and `parity/c5`. Files,
  Diff and Terminal are api 6 on `main` with no release tag, so no listing
  reads them. Each needs its `main`, a tag and a publish.
- **The Windows sandbox after an uninstall.** The client's uninstaller
  removes only its `PATH` entry and its start at sign-in; the `hs-sandbox`
  account and its group, the firewall filters, the write-denies on system
  folders, the helper's registry key and its `C:\ProgramData\hearthscale`
  folder, and the grants on the person's folders stay. `srt-win uninstall`
  removes all of them but the folder, needs elevation and has no caller.
- **The installer's step when the Server refuses the runtime.** The
  bootstrapper selects the llama.cpp build it installed; the Server refuses
  the selection when a downloaded model's settings name an option the new
  build lacks, and the step answers every refusal with Retry, which meets
  the same refusal.
- **`hearthd` on the PATH of a computer with the client.** The client
  package carries `hearthd.exe` beside the Server it starts, and nothing
  puts it on the user's PATH; the Windows installer puts only the client's
  `bin` folder, with `hearthscale`, there.
- **The Linux arm64 archive.** `install-hearthd.sh` asks for
  `hearthd-linux-arm64.tar.gz` on an ARM Linux computer, and no leg of
  `release.yml` builds it.
- **A deploy that ends green before it runs.** `deploy.yml` asks
  Lightsail for the deployment and ends without reading its state, so a
  deployment Lightsail refuses shows as a success, and an api whose
  migrations failed answers its health check while its product routes
  fail.
- **The install page's platform lines.**
  `apps/landing/docs/app/start/install.md` names neither the versioned NSIS
  package, nor libfuse2, nor the AppArmor command, nor the `apt` line for
  bubblewrap, nor "run the AppImage, do not extract it", nor "install over
  the current version".
- **The keyboard pictures of the docs.** `keybindings-light.jpg` and
  `keybindings-dark.jpg` show a "Toggle sidebar Ctrl+B" row; the command is
  "Toggle settings navigation", with no default key.
- **The model pictures of the docs.** `model-picker-light.jpg` and
  `model-picker-dark.jpg` show the provider rail and the Automatic row the
  picker no longer has; every docs picture of the composer, an app's
  settings or the Server's pages shows "Automatic (…)" on the trigger or a
  publisher's mark as a white circle.

## Foundations for new app capabilities

- **A shared index.** One store of text for every app, with vectors,
  keyword search and rerank, file watching and re-indexing, and results
  that carry their source and page, so files, meetings, notes and memory
  are searched in one place. The Server computes embeddings and reranks, and
  nothing stores or searches for apps.
- **The trust layer for sensors and actions.** A consent line for each
  sensor and action, such as "Hear your microphone" or "Type into other
  apps"; an indicator an app cannot hide while it captures or acts; a log
  of use the person can read; one switch that stops all capture and
  actions; and each capability's availability per computer, with the
  reason. It ships with capture, desktop context and desktop actions, never
  after them.
- **Capture.** The platform opens the microphone, the system sound, the
  screen, one window or a region for an app and streams it in chunks with
  sound levels and voice activity, also in the background, so a
  meeting-notes app records a call while the person works in other
  windows; an app's backend never touches a device itself. Only a view or
  web page that declares `microphone` hears the microphone, through the
  page itself.
- **Real-time and priority models.** Streaming transcription, audio in and
  partial text out, and streaming speech in the Server; priority classes so
  interactive work goes before batch jobs; an app's request to keep a model
  loaded, as the person can; speech runtimes on the
  graphics card; long audio cut up by the Server; voice activity and
  speaker separation. A transcription is one job over at most 25 MiB of WAV
  audio, answered when it ends, and whisper.cpp and sherpa-onnx ship CPU
  builds only.
- **Desktop context.** Read-only facts about other programs, given to an
  app with the person's consent: the program and window in front, the
  selected text, the focused field with its text and caret, the clipboard
  and the pointer, each change as an event.
- **Desktop actions.** Typing, pasting and key presses into the focused
  field of another program for an app, and later clicks and drags, through
  a system-input helper for each operating system, so dictation writes at
  the cursor and a rewrite replaces the selected text in place. The Windows
  helper needs Windows code signing.
- **Triggers and events.** An app names the events that start its backend:
  a global hotkey with press, hold and release, a tray item, a call on a
  local inbound API from a webhook, a browser extension or a script, or a
  computer event such as a focus change, a folder change, a program start
  or the microphone coming into use. The platform starts the backend and
  settles two apps that want the same trigger.
- **Overlays and popovers.** Overlay windows that float over other
  programs without taking the focus, placed at the cursor, the caret, a
  screen edge or the tray, and tray and menu-bar popovers. An app draws
  only inside the Hearthscale window.
- **Handoff to agents.** One way for an app or an outside event to start a
  turn in any app's agent with material and its source (selected text, a
  screenshot, a transcript, files; what comes from the screen marked
  untrusted) and to name where the answer goes: the caret, the selection,
  an overlay, the clipboard, a notification, a file or a remote surface.
  `ctx.sessions.create` starts a conversation with text only.

## The app platform

- **An app that needs a model that is not installed.** When no model
  covers the kind an app's agent or job asks for, the platform refuses
  and tells the person to pick another one; nothing offers to install
  one. With the person's yes, the platform installs a model on this
  computer's Server, or sends an install request to a paired Server,
  whose request inbox (`hearthd requests`, `/control/plans`) exists and
  has no sender.
- **MCP apps: sign-ins and changed tools.** An app's remote MCP server gets
  no sign-in, and no review follows when it changes its tools after the
  enable card; a connector has both.
- **A connector's own client id and endpoints.** A manifest's remote `mcp`
  entry takes only `url`, and a connector signs in only where its server
  publishes OAuth metadata, so a server that publishes none, such as
  GitHub's, cannot sign in.
- **Updates for installed connectors.** The Marketplace page reads versions
  only from app records, so an installed connector shows no Update there,
  and the automatic update run skips connectors.
- **Signing an app in from the CLI.** `hearthscale connector login` signs a
  connector in on a computer with no desktop window; no command does that
  for an app, so on a computer with only the CLI an app's
  `ctx.oauth.login` cannot finish. A `hearthscale app login` would take the
  card, open the browser and take the callback, as `connector login` does.
- **"Always loaded" connectors.** A connector's tools reach an agent only
  through the bridge's `tool_search` and `tool_call`; no connector's tools
  are in the request's own tools.
- **Pictures from the network in a form.** A form's choice or resource
  whose picture is an `https:` address shows the field's own mark: the
  shell draws only `data:` pictures, and nothing limits a network picture to
  the hosts the app declares.
- **A key for an app's surface.** No command or key opens a surface an app
  places in a tab, such as the Files app's or the Terminal app's.
- **More kinds of file opened from a view.** `openai/files/open` opens in
  the system's app only the kinds `file-kinds.ts` marks as opening, so no
  archive, older Office document or source file opens there.
- **The Bypass all permissions mark on the rail.** An app at Bypass all
  permissions shows no mark on its rail plate.
- **The level of each turn in the transcript.** A turn records no
  permission level, so the transcript cannot show the level a turn ran at;
  only the composer shows the app's level.
- **A turn's budget on screen.** No surface shows how much of its budget
  the running turn has left; the context ring shows what the whole
  conversation spent.
- **One state table for the enable card and the App page.** `EnableCard`
  copies the App settings page's state words and facts, and draws them with
  its own `hs-app-state` class in place of `StatusWord`.

## First-party apps, in their own repositories

- **The Whiteboard's pictures, copy as a picture and bring to front.** The
  board holds no pictures (a pasted picture is refused), its "Copy to
  clipboard as PNG" is hidden because it needs the `clipboard-write`
  permission, a tool cannot bring its tab to the front, and a board is kept
  in the app's store, whose one write holds at most 2 MB.
- **Files and Terminal name their tabs.** The Files view names the file it
  shows and the Terminal view its folder, with `hearthscale/ui/set-tab`.
- **The Files app's cut note for a file that is not UTF-8.** "This file
  is long, and only its first part shows here." can be missing for such a
  file, because the app guesses the cut from the decoded text; `FsRead`
  needs a field that says the preview was cut.
- **The rest of the Browser.** Contact details filled into forms; a
  downloads folder of the person's choice; find and address keys in the
  Browser view, also while a page has the keyboard; a popup that needs its
  opener, as some sign-ins do, opens as a tab without it.
- **Syntax highlighting, split view and word wrap in the Diff app; a
  pull-request surface of any kind.**

## Next platform layers

- **Adding a Server by its endpoint id.** Settings → Providers → Add a
  computer lists only the computers on the signed-in account and has no
  field for an endpoint id, yet the Server window's endpoint id help ("What
  this device serves") tells a person to enter the id in an app on another
  device.
- **Offline discovery of nearby Servers.** hearthd registers mDNS; the
  platform's iroh dialer does not use it, and no surface lists a nearby
  Server.
- **Remote surfaces.** The platform's API answers only on loopback. An
  iroh listener and pairing with the confirm as a gesture in the desktop,
  `hearthscale pair` and `unpair`, attachments registered by a paired peer,
  and a second desktop driving sessions and answering cards with the
  person's full authority; then surfaces on a phone or in a chat channel
  that show cards, questions and results and take the answers.
- **Native binaries in a package.** A `binaries` manifest field, after the
  Marketplace's verified-source pipeline builds per-target artifacts; it
  builds one package per tag.
- **Listening ports for services.** A manifest declaration and a `ctx.net`
  call for a port other programs connect to, enforced by the fence; the
  environment has no `listen`, so no manifest may rely on one.
- **The `vm` environment kind.** The manifest names it and the catalogue
  marks an app that asks for it unavailable; nothing runs it. It waits on
  the device tests of the on-device VM study.

## Inference Server

- **The runtime's own memory before a build's first load, and on a Mac.**
  The plan learns what a llama.cpp process holds beside its buffers from
  each load's private bytes on Windows and its resident memory on Linux;
  the first load of a build plans without it (about 0.5 GB with CUDA, 1 GB
  on Vulkan), the graphics share is learned again after each Server start,
  and a Mac reads no process figure, so its plans never weigh it.
- **A media job's first plan, and its graphics memory off Windows.** A
  media job's plan learns from what earlier jobs' processes held; a build's
  first job plans its model's weights alone (Whisper Tiny 74 MiB planned,
  684 held; SD-Turbo 1.9 GB planned, 3.0 GB held). Linux reads a job's peak
  resident memory but not its graphics memory, and a Mac reads neither, so
  a job on a Mac is not held to its ceiling of system memory. The
  music worker's choice of memory mode inside its budget counts 1.5 GB of
  working memory and 512 MiB for PyTorch's context.
- **Where an image model gets slow.** stable-diffusion.cpp keeps its main
  model on the graphics card only above a budget of its own, and below it a
  picture takes many times longer (one model: 9 s at 5.4 GB, 173 s at
  4.9 GB). The broker plans an image job from the graphics memory earlier
  jobs held and draws it in tiles where the whole picture does not fit, but
  it knows no such budget and starts a job with less; the measurement
  record has each job's time, size and graphics memory to learn each
  model's edge from.
- **The recommended model per computer**, from the computer's specs and a
  list of recommended models per kind of computer that ships with
  Hearthscale and is kept up to date by hand from the performance reports;
  no benchmark site is read automatically. It replaces the hardware tiers,
  the platform's fit rule and the "Automatic" model choice.
- **Running other apps' model files in place.** The models of LM Studio,
  Ollama, the Hugging Face and llama.cpp caches, Jan, GPT4All and Msty run
  in the Server without their own servers and without a copy; the Server
  imports a picked file by copying it, and the platform reaches Ollama and
  LM Studio only through their own servers while those run.
- **Adapters on a base model.** Import refuses an adapter GGUF, the Hugging
  Face listing skips LoRA files, and nothing loads an adapter on top of its
  base model.

## Client and design system

- **The rest of the token contract.** No colour, alpha, blur, size or
  duration hardcoded in a component, checked in light and dark: rules in
  `shell.css` and some components set their own (`blur(8px)` on the docs
  code copy button and rgba shadows in `shell.css`, `#fff` in
  `ServerPicture.tsx` and `AppsPicture.tsx`). The settings and Server
  dashboard cards use seven insets, and some small labels are monospace.
- **A virtual transcript.** Every row of a long conversation is mounted,
  so its opening, its memory and every layout of its tile grow with its
  length: eleven long replies take 88 ms to open in a production build. A
  list such as `@legendapp/list`, which T3 Code uses with a patch of its
  own, mounts only the rows near the view. The scroll behaviour moves onto
  it (the held prompt, following the end, the restored place, the turn
  rail), and a view in the transcript loads again when it comes back into
  sight.
- **Voice dictation in the client**, over the transcription the Server
  serves; hands-free conversation needs voice activity on top.
- **A picture on the tile of a held BMP.** A BMP held in the composer
  before the first message shows no picture on its tile, because the tile
  reads it with Electron's `nativeImage`, which does not decode BMP.
- **The theme update over a broken Marketplace theme.** The update at start
  and every six hours lists only the Marketplace theme folders with a whole
  manifest, so it never repairs a broken one; Install on its page does.
- **Media rows for video**, once a video runtime family exists.
- **A product tour; importing data from another AI app; restoring a
  profile from another machine.**
- **A second release channel; staged rollouts; an in-app updater for the
  Server.**
- **The DesignSync upload.** Nineteen mapped components have no preview
  (among them the docs parts, a few glyphs and marks, and the model
  details), the frame's components (`Rail`, `Workspace`, `ViewFrame`,
  `LiveTerminal` and others) are not in the map, and the remote design
  project is behind the tree; the upload needs an interactive
  `/design-login`.

## Code and tooling

- **One home for the data-root, discovery and keychain names.** The
  desktop's `data-root.ts`, `daemon.ts` and `inference-token.ts` copy names
  that the platform holds in `hearthp/src/paths.rs`, `hearthp/src/discovery.rs`,
  `authority/src/secrets.rs` and `models/src/hearthd.rs`, so the client and
  the daemon agree only by copy.
- **The desktop client's OS branches behind `Platform`.** Six files
  outside `src/main/platform/` branch on `process.platform`, as the desktop
  README lists them; they move behind the `Platform` interface.
- **The Windows sandbox without a helper executable.** The fence starts
  every fenced command through `srt-win.exe`; the platform calls the system
  itself in its place, and no copy of the helper is placed.
- **Duplicate integration tests.** Six tests, about 280 lines, repeat
  another test's checks: `04-consent-restart` repeats a `15-restart` test,
  `04-consent-levels` the level test of `16-cli`, `10-projects` the
  project refusal of `02-sessions`, `23-fence` a Supervised command of
  `04-consent-supervised`, `04-consent-floor` the skill-root read of
  `11-memory-skills`, and `05-apps` the revoke test of `04-consent-levels`.
- **Differential updates from the mock feed.**
  `tools/release/mock-update-server.mjs` answers only a single `bytes=a-b`
  range. electron-updater's generic provider asks for all the changed
  blocks in one multi-range request and needs a `multipart/byteranges`
  answer, so the mock sends the whole package with status 200, the updater
  refuses it as not multipart and then downloads the whole package again:
  two full packages after both blockmaps.

## Site, documentation and Marketplace

- **`llms-full.txt`.** The site writes `llms.txt` only; no file holds the
  full Markdown of every documentation page.
- **Ratings and download counts on Marketplace listings.**
- **A public documentation repository; documentation versioning; a second
  language; an offline copy of the documentation; a help popover.**

## Accounts and payments

- **Paid plans, entitlements, seats and billing.** The prices are stated on
  the site; the plan button leads nowhere, and nothing charges them.
- **Paid apps, and the headless apps bundled with them.** Allowed as a
  listing fact (`payment`); no purchase or entitlement check is written. It
  stands on the entitlements of the paid plans.
- **Signed directory reads; linked-device expiry.** The device directory
  answers rows with no signature, and a linked device has no expiry.
- **Cloud models through the Server; a first-party Hearthscale cloud
  endpoint; per-model options such as reasoning effort beyond what a
  manifest asks.** Cloud providers are reached only from the platform.

## Waits on a person's decision

- **An operator console.** The api's `/admin` routes list accounts, set
  roles and feature or remove Marketplace entries, but no page calls them,
  and whether the product has an operator console is not decided.
- **A scheduled run that schedules again.** A run's conversation has the
  same tools as any other, so a run told to "remind me" can create another
  schedule, and an every-minute schedule that does so multiplies. Whether a
  run may create schedules is not decided; the guard belongs to the
  Schedules app.
- **The Server download's step list in its final wording**, on the
  installer's cards.
- **The design pass over the store**, on the site and in the client.
- **Hearthscale over the data root of 0.1.0.** The platform refuses the
  folder, and the client shows the reason and closes at every start until
  the person moves or deletes the folder by hand; whether the client moves
  an earlier version's folder aside and starts clean is not decided.

## Blocked on something outside the repository

- **The Windows fence on Microsoft's MXC.** MXC's process container
  (Windows 11 with the August or September 2026 update) gives each
  process its own folders with no change to any file's permissions and
  no elevated step, which would replace `srt-win`, its sandbox account
  and its one-time folder walk. Git Bash does not start inside it yet
  (microsoft/mxc#1061), and it runs on no Windows 10. It waits on that
  fix or on a person's choice of another shell for agent commands on
  Windows, and on a person's yes to that version floor; a spike of 2 to
  3 days comes first.
- **Windows code signing.** Nothing signs the installers, the client package
  or the Server bundle; an Azure Trusted Signing account is needed. Signed,
  an installer can run the Windows sandbox's elevated setup step, which the
  person runs from onboarding or from Permissions.
- **A file-system driver for the Windows fence.** The Windows fence grants
  folders to one sandbox account by writing a permission onto every file in
  them, so each folder is walked once, commands get no home folder, and a
  command of one app reaches the folders another was given. A minifilter
  driver that checks each path as it is opened, as the macOS and Linux
  sandboxes do, walks nothing, gives commands the home folder and keeps
  each process to its own folders. It needs a Microsoft-signed kernel
  driver.
- **The macOS release.** `release.yml` has Windows and Linux legs only. The
  electron-builder `mac` block, the entitlements and the signing hook in
  `apps/desktop/scripts/after-pack.mjs` exist, but no runner builds, signs,
  notarises or enumerates a Mac artefact, and nothing has run on a Mac:
  the daemon, the engines, the memory probe, the sandbox fence
  (`sandbox-exec`), the client, the launchd agent of `hearthd service`.
  `install-hearthd.sh` names a macOS archive no leg builds.
- **whisper.cpp on a Mac.** whisper.cpp publishes no macOS binary in its
  releases (only an xcframework), so `engine-set.json` has no
  `darwin-arm64` whisper.cpp row; a Mac transcribes only the ONNX Whisper
  models that sherpa-onnx runs.
- **vLLM and MLX as runtimes.** Designed as managed-Python packages
  with the one-process-per-model server shape; nothing is written, for want
  of a Linux NVIDIA box and a Mac.
- **Linux verification by hand.** Built from Windows and checked under WSL2,
  which has no Vulkan device and no AppArmor: the Vulkan engine verdict, the
  AppArmor unprivileged-userns trap on Ubuntu 24.04 for Electron and for
  the fence's bubblewrap, the Linux hardware tier, the memory probe's NVML
  and amdgpu readings and the systemd user unit of `hearthd service` have
  not been seen on a real Linux desktop.
- **The integration tests on a computer without the fence.** They never
  run on the development computer, where the fence is always enforced, so
  those branches are unverified; four suites (`01-attach`, `03-turns`,
  `04-consent-floor`, `16-cli`) expect the fence enforced and fail there.
- **A second machine.** The remote engine over iroh is verified only by
  dialling this machine's own Server, and an app's rooms only between two
  daemons on this machine; pairing, proxying, remote plan approval and
  rooms between two real machines are untested.
- **A signed DPA with PostHog.** The privacy policy names PostHog Cloud EU
  as the processor of the usage data and of the website's analytics, and
  Art. 28 GDPR asks for a data processing agreement between the controller
  and its processor; none is signed. It is signed in the operator's own
  name at `posthog.com/dpa` (or on the project's legal page in PostHog),
  and again in the company's name once a company is registered.
- **The controller's identity and the legal notice.** The privacy policy
  names no controller with a postal address, as Art. 13 GDPR asks, and the
  site has no legal notice (an Impressum where German law applies). Both
  wait for the company; its country decides which notice the site needs.
- **The live deploy.** `deploy.yml` is dispatched by hand. The site, the
  documentation, the Marketplace's migrations, the store's live pages, the
  usage events' route, the usage dashboard and the device-link page of
  `main` are not deployed. Until then the live api answers 404 to the usage
  events, which 0.2.0 keeps in its queues, and to the weekly reports, which
  its Server drops; and its directory names no account usage id, so a
  0.2.0 that signs in shows "Your computers are not available right now."
- **Google sign-in on the apex.** The Google OAuth client's redirect URI for
  `hearthscale.com` and a verified consent screen are not confirmed.
- **The GitHub connector.** The OAuth device authorization grant is
  written; the connector needs a registered GitHub App with the device flow
  and the repository, issue and pull-request permissions.
- **Apple sign-in.** It needs an Apple developer account.
- **Cloud verification.** No real OpenAI-compatible API key has been
  exercised, so the cloud provider's arms are unverified.
- **A music job run to its end under a memory budget.** The broker's
  decision and the memory mode it chooses were checked, but no music job
  has finished under a budget: the computer it was tried on had too little
  free system memory for the catalogue's music model (27 GB), and one job
  ended with the Python process's access violation (`0xc0000005`) at 5 %
  beside a large chat model, before the broker.
- **The handles of a Windows notification.** Each OS notification the
  client shows keeps two semaphores and an event in its main process until
  the person clicks it: Electron 43's Windows presenter keeps a dismissed
  toast's object so that a click in the Action Center still reaches it. A
  schedule every 15 minutes adds about 290 handles a day; it waits on an
  Electron that frees a dismissed toast, or on a choice to raise fewer
  notifications.
