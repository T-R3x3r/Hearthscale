# Backlog

What is not built yet. One line each: the thing, and what it waits on or why
it is missing. Nothing here is scheduled; a **Fix first** section, when
there is one, comes before the rest.

## Blocked on something outside the repository

- **Windows code signing.** Nothing signs the installers, the client package
  or the Server bundle; an Azure Trusted Signing account is needed. Unsigned,
  the installer cannot elevate, so it cannot run the Windows sandbox's
  elevated setup step; the person runs that step from onboarding or from
  Permissions.
- **The macOS release.** `release.yml` has Windows and Linux legs only. The
  electron-builder `mac` block, the entitlements and the signing hook in
  `apps/desktop/scripts/after-pack.mjs` exist, but no runner builds, signs,
  notarises or enumerates a Mac artefact, and nothing has run on a Mac:
  the daemon, the engines, the memory probe, the sandbox fence
  (`sandbox-exec`), the client, the launchd agent of `hearthd service`.
  `install-hearthd.sh` names a macOS archive no leg builds.
- **A macOS transcription engine.** whisper.cpp publishes no macOS binary
  in its releases (only an xcframework), so `engine-set.json` has no
  `darwin-arm64` whisper.cpp row; a Mac has speech but no transcription.
- **The GitHub connector.** The OAuth device authorization grant is written;
  it needs a registered GitHub App with the device flow and the repository,
  issue and pull-request permissions, and a client id on a connector's
  `mcp` address entry, where the manifest takes only `url`.
- **Linux verification by hand.** Built from Windows and checked under WSL2,
  which has no Vulkan device and no AppArmor: the Vulkan engine verdict, the
  AppArmor unprivileged-userns trap on Ubuntu 24.04 for Electron and for
  the fence's bubblewrap, the Linux hardware
  tier, the memory probe's NVML and amdgpu readings and the systemd user
  unit of `hearthd service` have not been seen on a real Linux desktop.
- **The live deploy.** `deploy.yml` is dispatched by hand. The rebuilt site,
  the documentation, the marketplace's migrations and the store's live
  pages have not been deployed since the site was rebuilt.
- **Google sign-in on the apex.** The Google OAuth client's redirect URI for
  `hearthscale.com` and a verified consent screen are not confirmed.
- **Cloud verification.** No real OpenAI-compatible API key has been
  exercised, so the cloud provider's arms are unverified.
- **A second machine.** The remote engine over iroh is verified only by
  dialling this machine's own Server, and an app's rooms only between two
  daemons on this machine; pairing, proxying, remote plan approval and
  rooms between two real machines are untested.
- **The integration tests on a computer without the fence.** They never
  run on the development computer, where the fence is always enforced, so
  those branches are unverified.
- **The handles of a Windows notification.** Each OS notification the
  client shows keeps two semaphores and an event in its main process until
  the person clicks it: Electron 43's Windows presenter keeps a dismissed
  toast's object so that a click in the Action Center still reaches it. A
  schedule every 15 minutes adds about 290 handles a day; it waits on an
  Electron that frees a dismissed toast, or on a choice to raise fewer
  notifications.

## Not built

### Apps and the frame

- **Apps that ship their own UI.** The views of the Browser, Ash (its
  sidebar beside the chat slot), Schedules and Artifacts on the `main` of
  their repositories (they sit on their `parity/c1`, `parity/c3`,
  `parity/c4` and `parity/c5` branches), and Files, Diff and Terminal
  published from theirs.
- **A key for an app's surface.** No binding opens a surface an app places
  in a tab, such as the Files app's or the Terminal app's.
- **Files and Terminal name their tabs.** The Files view names the file it
  shows and the Terminal view its folder, with `hearthscale/ui/set-tab`.
- **More kinds of file opened from a view.** `openai/files/open` opens
  only the kinds `file-kinds.ts` marks as opening, so the Files app opens
  no archive, older Office document or source file in the system's app.
- **The Bypass all permissions mark on the rail.** An app at Bypass all
  permissions shows no mark on its rail plate; the window draws no app
  row, and an app's own view draws its sidebar.
- **MCP apps: sign-ins, secrets and changed tools.** A sign-in for an
  app's remote MCP server, a place to enter the secrets a bundled server's
  `env` names, and a review of the tools an app's remote server changes
  after its enable card.
- **Pictures from the network in a form.** A form's choice or resource
  whose picture is an `https:` address shows the field's own mark: the
  shell loads no picture from the network for an app, and nothing yet
  limits such a picture to the hosts the app declares.
- **The Browser's curated extensions.** The set of unpacked extensions
  the client loads again at each start into the person's browser waits on
  an Electron that runs its members: uBO Lite needs enforced declarative
  net request rules, and Dark Reader needs `chrome.permissions`, which
  Electron 43 lacks.
- **The rest of the Browser.** Contact details filled into forms; a
  downloads folder of the person's choice; the browser's own keys (find,
  the address) while a page has the keyboard; a popup that
  needs its opener, as some sign-ins do, opens as a tab without it.
- **The rest of the token contract.** No colour, alpha, blur, size or
  duration hardcoded in a component, checked in light and dark: rules in
  `shell.css` and some components set their own (for example `blur(8px)`
  and rgba shadows in `shell.css`, `#fff` in `ServerPicture.tsx`).
- **A view's end of the bridge without console logging.** A view connects
  with the MCP Apps SDK's `PostMessageTransport` from `/ui/mcp-apps.js`,
  which passes every message to `console.debug`, and Chromium keeps the
  last 1,000 console messages with all they hold, so a view in front all
  day keeps its recent messages (Ash's grew about 75 KB a scheduled run).
  The window's end uses `FrameTransport`; the view's end needs the same in
  the app SDK, or the SDK without its logging.

### Next platform layers, in this order

- **Remote surfaces.** The iroh listener and pairing with the confirm as a
  gesture in the desktop, `hearthscale pair` and `unpair`, attachments
  registered by a paired peer, and a second desktop driving sessions and
  answering cards with the person's full authority, once a second machine
  exists to verify on. The dial half ships; the accept half does not.
- **Native binaries in a package.** A `binaries` manifest field, after the
  verified-source pipeline builds per-target artifacts.
- **Listening ports for services.** A backend that opens a port other
  programs connect to, with `listen` enforced by the environment; no
  release enforces it, so no manifest may rely on it.
- **The `vm` environment kind.** Named in the manifest so an app can ask
  for it; no release runs it. It waits on the device tests of the on-device
  VM study.
- **The system-input helper**, after Windows signing.
- **Paid apps, and the headless apps bundled with them.** Allowed as
  listing facts; the entitlement work is not written.

### Desktop capabilities for apps

- **Triggers and events.** An app names the events that start its backend:
  a global hotkey with press, hold and release, a tray item, a call on a
  local inbound API from a webhook, a browser extension or a script, or a
  computer event such as a focus change, a folder change, a program start
  or the microphone coming into use. The platform starts the backend and
  settles two apps that want the same trigger.
- **Capture.** The platform opens the microphone, the system sound, the
  screen, one window or a region for an app and streams it in chunks with
  sound levels and voice activity, also in the background, so a
  meeting-notes app records a call while the person works in other
  windows; an app's backend never touches a device itself. No app
  captures the system sound or the screen; only a view or web page that
  declares `microphone` hears the microphone, through the page itself.
- **Desktop context.** Read-only facts about other programs, given to an
  app with the person's consent: the program and window in front, the
  selected text, the focused field with its text and caret, the clipboard
  and the pointer, each change as an event.
- **Desktop actions.** Typing, pasting and key presses into the focused
  field of another program for an app, and later clicks and drags, through
  a helper for each operating system, so dictation writes at the cursor and
  a rewrite replaces the selected text in place.
- **Surfaces outside the main window.** Overlay windows that float over
  other programs without taking the focus, placed at the cursor, the caret,
  a screen edge or the tray; tray and menu-bar popovers; and remote
  surfaces on a phone or in a chat channel that show cards, questions and
  results and take the answers. An app draws only inside the Hearthscale
  window.
- **Real-time and priority models.** Streaming transcription, audio in and
  partial text out, and streaming speech in the Server; priority classes so
  interactive work goes before batch jobs; an app's request to keep a model
  loaded; speech runtimes on the graphics card; long audio cut up by the
  Server; voice activity and speaker separation. A transcription is one job
  over at most 25 MiB of audio, answered when it ends, and whisper.cpp and
  sherpa-onnx ship CPU builds only.
- **Handoff to agents.** One way for an app or an outside event to start a
  turn in any app's agent with material and its source (selected text, a
  screenshot, a transcript, files; what comes from the screen marked
  untrusted) and to name where the answer goes: the caret, the selection,
  an overlay, the clipboard, a notification, a file or a remote surface.
  `ctx.sessions.create` starts a conversation with text only.
- **The trust layer for sensors and actions.** A consent line for each
  sensor and action, such as "Hear your microphone" or "Type into other
  apps"; an indicator an app cannot hide while it captures or acts; a log
  of use the person can read; one switch that stops all capture and
  actions; and each capability's availability per computer, with the
  reason. It ships with capture and desktop actions, never after them.
- **A shared index.** One store of text for every app, with vectors,
  keyword search and rerank, file watching and re-indexing, and results
  that carry their source and page, so files, meetings, notes and memory
  are searched in one place. The Server computes embeddings, and nothing
  stores or searches them for apps.

### Inference Server

- **vLLM and MLX as runtime families.** Designed as managed-Python packages
  with the one-process-per-model server shape; nothing is written, for want
  of a Linux NVIDIA box and a Mac.
- **Adapter composition and model-specific custom code as runtime
  packages.**
- **The setup step after an install on a computer with an older Server
  state.** The bootstrapper selects the freshly installed llama.cpp build
  and loads a model at once; on a computer whose Server already held a
  runtime selection and model settings, the load refuses with "the
  selected runtime does not support ctx-size" until the new build's
  survey has published its options, and the step offers Retry only.
- **`hearthd` on the PATH of a computer with the client.** The client
  package carries `hearthd.exe` beside the Server it starts, and nothing
  puts it on the user's PATH; the Windows installer puts only the
  client's `bin` folder, with `hearthscale`, there.
- **Render jobs nobody follows.** A platform daemon that stops while a
  render job runs leaves the job on the Server, which finishes it for
  nobody and holds the GPU until then; the daemon that comes back marks
  the call interrupted and does not cancel the job.
- **A music job run to its end under a memory budget.** The broker's
  decision and the memory mode it chooses were checked, but no MiniMax
  Music3 job has finished under a budget yet: the computer it was tried on
  had too little free system memory for its 27 GB. A job once ended with
  the Python process's access violation (`0xc0000005`) at 5 % beside a 35B
  chat model, before the broker.
- **The runtime's own memory before a build's first load, and on a Mac.**
  The plan learns what a llama.cpp process holds beside its buffers from
  each load's private bytes on Windows and its resident memory on Linux;
  the first load of a build plans without it (about 0.5 GB with CUDA, 1 GB
  on Vulkan), and a Mac reads no process figure, so its plans never weigh
  it.
- **Where an image model gets slow.** stable-diffusion.cpp keeps its main
  model on the graphics card only above a budget of its own, and below it a
  picture takes many times longer (Stable Diffusion 1.5: 9 s at 5.4 GB, 173 s
  at 4.9 GB; 80 s against 4 s with 4.5 GB of the card free). The broker
  plans an image job from the graphics memory earlier jobs held and draws
  it in tiles where the whole picture does not fit, but it knows no such
  budget and starts a job with less; the measurement record has each job's
  time, size and graphics memory to learn each model's edge from.
- **A media job's first plan, and its graphics memory off Windows.** A media
  job's plan learns from what earlier jobs' processes held; a build's first
  job plans its model's weights alone (Whisper Tiny 74 MiB planned, 684
  held; SD-Turbo 1.9 GB planned, 3.0 GB held). Linux reads a job's peak
  resident memory but not its graphics memory, and a Mac reads neither. The
  music worker's choice of memory mode inside its budget counts 1.5 GB of
  working memory and 512 MiB for PyTorch's context.
- **A llama.cpp router that dies stays dead until the next load.** hearthd
  replaces the router process only when a model is loaded; a completion on
  a model it still lists as resident answers 502 until then, so the
  platform's three retries end the turn visibly instead of continuing, and
  the 15-second sweeper keeps warning against the dead router.
- **Running other apps' model files in place.** The models of LM Studio,
  Ollama, the Hugging Face and llama.cpp caches, Jan, GPT4All and Msty run
  in the Server without their own servers; their models are reached only
  through their own servers while those run, Ollama and LM Studio found by
  the platform and the others added by hand as OpenAI-compatible providers.
- **An answer left inside the reasoning.** Qwen3.5 35B A3B sometimes
  ends a reply with its answer inside its thinking and no text after it.
  The turn tries such a reply again, and after four the person reads that
  the model answered nothing; the answer written inside the thinking is
  never used.

### Platform and apps

- **Opens that hold the folder they checked.** Every root, mount and floor
  check reads a path's real place at the time of the call, and the file is
  then opened by its path; a fenced program that puts a link in place of a
  folder between the check and the open is not caught. Opens relative to a
  handle of the checked folder would close that window.
- **The daemon's last growth over scheduled runs.** About 3.5 KB a
  scheduled run stays in `hearthp` that no crate's own records explain
  (2.3 KB more is SQLite's page cache, which stops at 2 MB); a run with a
  counting allocator would name it.
- **A fenced command that runs longer than a day.** Each fence start
  removes the entries of the shared temp folder and of the run folders that
  are older than a day; a command still running then loses the temp files
  it does not hold open.
- **The Windows sandbox without a helper executable.** The fence starts
  every fenced command through `srt-win.exe`; the platform calls the system
  itself in its place.
- **A file-system driver for the Windows fence.** The Windows fence grants
  folders to one sandbox account by writing a permission onto every file in
  them, so each folder is walked once, commands get no home folder, and a
  command of one app reaches the folders another was given. A minifilter
  driver that checks each path as it is opened, as the macOS and Linux
  sandboxes do, walks nothing, gives commands the home folder and keeps
  each process to its own folders. It needs a Microsoft-signed kernel
  driver, so it waits on Windows signing.
- **Offline discovery of nearby Servers.** The Rust sides register mDNS; the
  platform's iroh dialer does not, and no surface lists a nearby Server.
- **A per-session permission level; a level shown per turn in the
  transcript.** The level is the app's, for every conversation of it.
- **Signing an app in from the CLI.** `hearthscale connector login` signs a
  connector in on a computer with no desktop window; no command does that
  for an app. An app's sign-in card shows only in a window, so on a
  computer with only the CLI an app's `ctx.oauth.login` cannot finish. A
  `hearthscale app login` would take the card, open the browser and take
  the callback, as `connector login` does.
- **A site's permission request in an app's web page.** A site in an app's
  web page gets the camera, the microphone, the location and clipboard
  writes as its app declares them, for every site alike, with no question; a card
  on the tab would let the person allow one for that site, as a browser
  asks.
- **A per-entry character count cached by entry id for the composer's
  context ring.** The ring measures the transcript tail since the last
  reported usage.
- **An optional string property in a tool schema breaks a fork's
  tool-call JSON.** The prism fork's llama.cpp build b10709 samples a
  curly or single quote in place of the closing quote of an optional
  string property when another property follows it, so the call's
  arguments do not parse; required strings and optional numbers are fine.
  The core tools `find`, `grep` and `spawn_agent` and Schedules' tools have
  optional strings before other properties and meet it on that build; no
  schema is reordered for a fork's defect.
- **A scheduled run that schedules again.** A run's conversation has the
  same tools as any other, so a run told to "remind me" can create another
  schedule, and an every-minute schedule that does so multiplies. Whether a
  run may create schedules is not decided.
- **"Always loaded" connectors.** A connector's tools reach an agent only
  through the bridge's `tool_search` and `tool_call`; no connector's tools
  are in the request's own tools.
- **One sandbox account per Windows user.** Every Windows user of one
  computer shares `hs-sandbox` and its folder grants, so one user's agent
  can read and change the folders kept for another, and any local user can
  read and decrypt the account's stored password.
- **A protected folder for the Windows sandbox helper.** Another user can
  create `C:\ProgramData\hearthscale` first, or a file under the name a
  build's helper copy takes, and so keep the fence from placing it ("Not
  enforced"). The elevated setup should create the folder, owned by
  Administrators; the three unused guard functions in
  `apps/srt-win/src/acl.rs` are kept for it.
- **The floor over other apps' memory stores.** The floor does not cover
  `<data>/roots`, so at Full access an agent of one app can write into
  another app's memory store with no card; the memory tool must keep write
  access to its own app's store.
- **A view's waiting terminal line after its shell changes.** A line a
  view typed that waits for a card or a review is written into the terminal
  id when the answer comes; when the window closed that shell and a new one
  opened under the same id, the line goes into the new shell.
- **Turn and call ids with a collision check.** They are 32-bit random ids
  with no check, so a repeated call id pairs a new call with an old result;
  entry ids are checked.
- **Messages queued behind a card, through a shutdown.** Messages queued to
  a turn that waits on a card are lost when the daemon stops.
- **A turn whose end the disk does not take.** When a turn fails because
  its log takes no append, its end waits in memory, and the conversation
  shows as running until a restart writes the end, or a Stop or the next
  message does once the disk has room; the daemon already holds the
  failure.
- **Messages queued behind a turn that failed on a full disk.** They are
  dropped with a line in the local log, although their sender was told
  they were queued.
- **The reply of a turn that ended with none.** `wait` and `wait_agents`
  answer a turn that ended before its first reply, such as a failed or a
  cancelled one, with the text of an earlier turn's reply.
- **A frozen conversation's refusal in words.** A conversation whose log
  could not be cut back after a failed append refuses every later append
  with the code `storage.full` as its message, which the routes send as the
  words.
- **Who decided a call, in a fork.** A fork copies no `consent.decision`,
  so the fork's rows of the copied calls do not show who decided them.
- **A turn's budget on screen.** No surface shows how much of its budget
  the running turn has left; the context ring shows what the whole
  conversation spent.
- **An origin for the core's own words.** The core's "Call finish now"
  reminder is written with origin `steer`, so the reviewer counts it as the
  person's words; the contract has no origin for the core.
- **The floor for a command with no fence.** Where no fence is enforced (on
  Windows before the sandbox setup, and on a Linux without bubblewrap,
  Landlock or systemd's `busctl`), an agent's command runs
  with the person's own access: at Full access it can read the keychain and
  reach the platform's port, and at Auto a quick check refuses such a
  command with no review although a Supervised card can allow it. One check
  at every level below Bypass all permissions would hold the floor for these
  commands too.
- **Words for what the fence kept a program from reading.** A command the
  fence keeps from a path tells the agent why; an app's program kept from a
  read gets no words.
- **Fence approvals that outlive Full access.** At Full access, what the
  fence kept a command or a program from is allowed for the rest of its
  conversation or its app, in memory until a restart, and stays allowed when
  the level drops; an approval Full access made on its own could end with
  the level.
- **The Windows sandbox after an uninstall.** The client's uninstaller
  removes only its `PATH` entry and its start at sign-in; the `hs-sandbox`
  account and its group, the firewall filters, the write-denies on system
  folders, the helper's registry key and folder, and the grants on the
  person's folders stay.
  `srt-win uninstall` does this and has no caller; it needs elevation.
- **A paired Server after it restarts.** A paired Server whose computer
  restarts, or whose Server updates, is never dialled again: its row says it
  did not answer until the person presses Check again. It needs a second
  device to verify.
- **One home for the data-root, discovery and keychain names.** The
  desktop's `data-root.ts`, `inference-token.ts` and `daemon.ts` copy
  `hearthp`'s data root, discovery file name and keychain names from
  `apps/platform/hearthp/src/paths.rs`, so the client and the daemon agree
  only by copy.
- **Duplicate integration tests.** Six tests, about 280 lines, repeat
  another test's checks: `04-consent-restart` repeats a `15-restart` test,
  `04-consent-levels` the level test of `16-cli`, `10-projects` the
  project refusal of `02-sessions`, `23-fence` a Supervised command of
  `04-consent-supervised`, `04-consent-floor` the skill-root read of
  `11-memory-skills`, and `05-apps` the revoke test of `04-consent-levels`.
- **An intermittent connection reset in the platform suite.** In about
  one full run in three on Windows, one request of a test to the daemon
  fails with `ECONNRESET` while the daemon keeps running, during the
  process, fence or fork tests; a run of those files alone passes, and a
  trace of the daemon's sockets has not caught it yet.
- **Services started again after they stop.** A service backend that
  crashes below the quarantine limit, or stops for a changed mount while
  nothing runs in it, starts again only at its next call or at the next
  change of an app's state, so a service that works from its own timer
  stays down until then.
- **The judge over a recursive search of a repository.** At Auto with no
  fence, a recursive search of the working folder, such as `grep -r`, reads
  a repository's `.git/config`, which may hold a remote's token, with no
  review; a read of a `.git` path itself goes to the review.
- **The browser sign-in's listener, from the card to the end.** The
  window opens its loopback listener before the sign-in card and gives it
  ten minutes from then, so the time the card waits counts against the
  browser; the listener stays open when the daemon ends the sign-in; and
  the Connectors page stays busy with no cancel while it waits.
- **Secrets for connectors.** A connector installed from the Marketplace
  gets no `env` secret, so one that needs a secret cannot start, and the
  install form for a folder takes only one secret.
- **Updates for installed connectors.** Nothing checks the Marketplace for
  a newer version of an installed connector, and the Marketplace shows no
  Update for one.

### Client

- **A view's shared worker on the network.** A request with no frame is
  admitted only as the window's own navigation, so a view's shared worker
  reaches none of its app's declared hosts; a dedicated worker does.
- **Group-header marks in the settings navigation.** Headers are words only.
- **Voice dictation in the client**, over the transcription the Server
  already serves; hands-free conversation needs a turn detector on top.
- **A thumbnail for an attachment on Linux.** The system draws none there.
- **A removed app's name under "Left behind".** The row names the app by
  its id, because the name leaves with the package.
- **A virtual transcript.** Every row of a long conversation is mounted;
  the grouping of the work log keeps the count down.
- **Media rows for video**, once a video model kind exists.
- **Syntax highlighting, split view and word wrap in the Diff app; a
  pull-request surface of any kind.**
- **A product tour; importing data from another AI app; restoring a
  profile from another machine.**
- **A second release channel; staged rollouts; an in-app updater for the
  Server.**
- **Differential updates from the mock feed.** `tools/release/mock-update-server.mjs`
  answers only a single `bytes=a-b` range. electron-updater's generic
  provider asks for all the changed blocks in one multi-range request and
  needs a `multipart/byteranges` answer, so the mock sends the whole
  package with status 200, the updater refuses it as not multipart and
  then downloads the whole package again: two full packages after both
  blockmaps.
- **A polish pass over the design system.** The settings and Server
  dashboard cards use seven insets, some small labels are monospace, the
  docs code copy button keeps its own 8px blur, and the theme root carries
  defaults only the linter wants.
- **The Files app's cut note for a file that is not UTF-8.** "This file
  is long, and only its first part shows here." can be missing for such a
  file; the daemon needs a contract field that says the preview was cut.
- **One state table for the enable card and the App page.** `EnableCard`
  copies the App settings page's state words and facts, and draws them with
  its own `hs-app-state` class in place of `StatusWord`.
- **The desktop client's OS branches behind `Platform`.** Six files
  outside `src/main/platform/` branch on `process.platform`, as the desktop
  README lists them; they move behind the `Platform` interface.
- **Adding a Server by its endpoint id.** Settings → Providers → Add a
  computer lists only the computers on the signed-in account and has no
  field for an endpoint id, yet the Server window's endpoint id help ("What
  this device serves") tells a person to enter the id in an app on another
  device.
- **A picture on the tile of a held BMP.** A BMP held in the composer
  before the first message shows no picture on its tile, because the tile
  reads it with Electron's `nativeImage`, which does not decode BMP.
- **The theme update over a broken Marketplace theme.** The update at start
  and every six hours lists only the Marketplace theme folders with a whole
  manifest, so it never repairs a broken one; Install on its page does.

### Site, documentation and marketplace

- **CSS escapes in the theme lint.** Neither copy of the lint (the api's
  scan and `hearthscale pack`) reads CSS escapes, so `u\72l(` passes as a
  remote source.
- **The keyboard picture of the docs.** `keybindings-light.jpg` shows the
  old "Toggle sidebar Ctrl+B" row; the page's text is current.
- **`llms-full.txt`.**
- **The install page's platform lines.**
  `apps/landing/docs/app/start/install.md` names neither the versioned NSIS
  package, nor libfuse2, nor the AppArmor command, nor the `apt` line for
  bubblewrap, nor "run the AppImage, do not extract it", nor "install over
  the current version".
- **The Server download's step list in its final wording**, and **the
  design pass over the store** in both hosts.
- **A public documentation repository; documentation versioning; a second
  language; an offline copy of the documentation; a help popover.**
- **Ratings and download counts on Marketplace listings.**
- **The DesignSync upload.** Some mapped components still have no preview
  (the docs parts, a few glyphs and marks, the model details) and the remote
  design project is behind the tree; the upload needs an interactive
  `/design-login`.
- **The recommended model per computer**, from the computer's specs and a
  list of recommended models per kind of computer that ships with
  Hearthscale and is kept up to date by hand from the performance reports;
  no benchmark site is read automatically. It replaces the hardware tiers,
  the client's fit rule and the "Automatic" model choice.

### Cloud and accounts

- **Apple sign-in.**
- **Cloud models through the Server; a first-party Hearthscale cloud
  endpoint; per-model options such as reasoning effort beyond what a
  manifest asks.** A card's size comes only from what its provider
  publishes; there is no maintained model table.
- **Paid plans, entitlements, seats and billing.** The prices are stated on
  the site; nothing charges them.
- **Signed directory reads; linked-device expiry; an operator console.**
  The api's `/admin` routes list accounts, set roles and feature or remove
  Marketplace entries, but no page calls them, and whether the product has
  an operator console is not decided.
