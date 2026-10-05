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
  issue and pull-request permissions, and a connector package whose `mcp`
  address entry carries its client id.
- **Linux verification by hand.** Built from Windows and checked under WSL2,
  which has no Vulkan device and no AppArmor: the Vulkan engine verdict, the
  AppArmor unprivileged-userns trap on Ubuntu 24.04, the Linux hardware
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
  dialling this machine's own Server; pairing, proxying and remote plan
  approval between two real machines are untested.
- **The integration tests on a computer without the fence.** They never
  run on the development computer, where the fence is always enforced, so
  those branches are unverified.

## Not built

### Apps and the frame

- **The tiling workspace.** A rail of app icons and a workspace of one to
  four tiles, each a lane with its tabs above a panel, with Split, Maximize
  and Restore, tabs and tiles that drag, invisible dividers, a launcher
  behind each plus and a layout that survives a restart; Settings, Help and
  docs, the Marketplace and Account open as tabs in a tile. The client has
  a sidebar with the session list, one inner window and a right panel.
- **The surface runtime.** One layer that places every app surface over its
  tile by rectangle and never gives a guest another parent element, so no
  guest reloads; live, warm and discarded states with saved widget state;
  the bridge extensions of `packages/contract/src/view.ts` (the
  `hearthscale/*` ones and `openai/files/open`), each gated by `uses`; and
  a `web` surface for the sites an app declares. Realm pages,
  `RealmClient`, `RealmSlot` and the panel guests then go.
- **Apps that ship their own UI.** Browser as an app whose view lives in
  its own repository; Files, Diff and Terminal published from theirs; and
  the views of Ash (its sidebar beside the chat slot) and Schedules on the
  `main` of their repositories (today on their `parity/c3` and `parity/c4`
  branches). The launcher then lists every app surface placed in `tab`,
  and the client's session sidebar (`Sidebar.tsx`,
  `chrome/SessionBlock.tsx`), `Panel`, `CORE_PANELS` and the `corePanels`
  wiring go.
- **A view names its tab.** A view sets no title and no mark of its tab,
  so the Files tab does not name the file it shows, nor the Terminal tab
  its shell and folder.
- **More kinds of file opened from a view.** `openai/files/open` opens
  only the kinds `file-kinds.ts` marks as opening, so the Files app opens
  no archive, older Office document or source file in the system's app.
- **The changed files of a turn in the Diff app.** The chat's card of
  changed files opens the core diff panel narrowed to those files; the
  Diff app reads no narrowing until a view surface takes
  `openai/deepLink`.
- **An app's menu on its rail plate.** App settings, Revoke permissions
  and the Bypass all permissions mark of the client's app row, for an app
  that draws its own sidebar and so has no app row.
- **A view hears the pointer leave for a slot.** A pointer that moves from
  a view straight onto a slot the shell draws over it sends the view no
  leave, so the view's hover marks stay until the pointer comes back.
- **A folder opened from a view.** `openai/files/open` refuses a folder,
  so a view cannot show a project's folder in the system's file manager.
- **One package type, in the client.** `app.json` at `api` 6 without
  `contributes`; `isPlugin` and the "Plugins" settings group then go, and
  the rail shows an installed app that has a rail surface.
- **Workspace awareness in the client.** The client reports its tiles with
  `PUT /workspace` on each change and opens what `workspace.open` asks
  for. The daemon takes the report, gives the agent a fenced block of it
  and has the `workspace_open` tool, but no window sends a report.
- **The MCP Apps host for views.** Sampling, modals, widget state,
  `selectFiles` and `uploadFile`, under the `openai/*` and `hearthscale/*`
  names of `packages/contract/src/view.ts`; and `ui/message` from a view
  surface in a tab, which belongs to no conversation and only drafts text
  in the composer.
- **Network for views.** A view reaches the hosts its app declares, through
  a CSP header and a request filter on the view's partition, each host a
  consent fact on the enable card, with one offline switch over all of
  them, and its policy allows `'wasm-unsafe-eval'` and `worker-src blob:`;
  every view has `connect-src 'none'` and allows neither.
- **MCP apps: opened files, sign-ins and secrets.** The view host passes a
  view's `resources/subscribe`, `resources/unsubscribe` and
  `openai/resources/write` to the platform and its `view.resource.updated`
  to the view; a bundled MCP server reads and writes the file whose path
  a view's call carries, under the fence. A sign-in for an app's remote
  MCP server, a place to enter the secrets a bundled server's `env` names,
  and a review of the tools an app's remote server changes after its
  enable card.
- **App settings, mentions, file opens and deep links.** Settings from an
  app's JSON Schema, kept by the platform and drawn by the host; an app's
  items in the composer's `@` list; the file types an app opens; deep links
  with a path; quick actions on an app's rail icon. Deep links carry only
  `prompt` and `install`.
- **Importing an OpenAI plugin.** `hearthscale import <dir>`, run once by a
  person, writes an `app.json` from an OpenAI plugin's
  `.codex-plugin/plugin.json`, `.mcp.json` and `skills/`, beside a page
  that maps each OpenAI key to ours. The check is that OpenAI's sample
  plugin Bits & Bolts runs with its views after the import.
- **The browser, version 2.** Each page a tab in the tile's lane with the
  preview card; find, print, zoom, the device toolbar and screenshots;
  history, downloads, passwords and autofill kept in the OS keychain, and
  browser settings; a switch for agent control and annotations for the
  agent; a curated set of unpacked Chrome extensions, loaded again at each
  start, with no store-wide support and no password managers; and an
  import from Chrome that reads an export file.
- **The rest of the token contract.** One control-height and one spacing
  scale, and no colour, alpha, blur, size or duration hardcoded in a
  component, checked in light and dark. Corners read one radius through
  their roles and the frame and motion tokens exist, but the colourways
  still set the eight tokens that belong to a theme (`--glassa`, `--tipa`,
  `--grain`, `--wshadow`, `--accent-shadow`, `--accent-glow`, `--fadeL`,
  `--gloss`).
- **The app UI kit.** `@hearthscale/app-ui`, published beside
  `@hearthscale/app`: the tokens, the `hs-*` classes a view may use, React
  components built from `packages/ui`, the rules for rail icons, and the
  whole Remix Icon set as the `remixicon` font with its `ri-*` classes and
  an `Icon` component.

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
- **Paid apps, and plugins bundled with them.** Allowed as listing facts;
  the entitlement work is not written.

### Desktop capabilities for apps, never on the TypeScript daemon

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
  windows; an app's backend never touches a device itself. No app can
  capture sound or the screen.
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
- **Where an image model gets slow.** stable-diffusion.cpp keeps its main
  model on the graphics card only above a budget of its own, and below it a
  picture takes many times longer (Stable Diffusion 1.5: 9 s at 5.4 GB, 173 s
  at 4.9 GB). The broker lets an image job start down to its compute floor;
  the measurement record has the job times and budgets to learn each
  model's edge from.
- **A llama.cpp router that dies stays dead until the next load.** hearthd
  replaces the router process only when a model is loaded; a completion on
  a model it still lists as resident answers 502 until then, so the
  platform's three retries end the turn visibly instead of continuing, and
  the 15-second sweeper keeps warning against the dead router.
- **Running other apps' model files in place.** The models of LM Studio,
  Ollama, the Hugging Face and llama.cpp caches, Jan, GPT4All and Msty run
  in the Server without their own servers; today their models are used only
  through their servers, while those run.
- **An answer left inside the reasoning.** Qwen3.5 35B A3B sometimes
  ends a reply with its answer inside its thinking and no text after it.
  The turn tries such a reply again, and after four the person reads that
  the model answered nothing; the answer written inside the thinking is
  never used.

### Platform and apps

- **`hearthp` in Rust.** The rest of the platform daemon and the CLI ported
  to `apps/platform` module by module against the integration suite, and
  switched over in one cutover that deletes `apps/hearthp`: the agent
  harness as a crate that sees the platform only through port traits, the
  TypeScript contract generated from the Rust types in place of the
  hand-written one, the Windows sandbox calling the system without a helper
  executable, and app backends, bundled MCP servers and `exec` programs in
  V8 isolates (`deno_core`) inside one fenced worker process.
  `apps/platform` holds the session store, the authority and a `serve`
  that boots the data root. The desktop client stays TypeScript.
- **A posix sandbox in the Rust platform.** The Rust platform's fence needs
  a macOS and Linux sandbox of its own beside the Windows one in `srt-win`;
  the TypeScript daemon's fence fails every run on Linux and cannot write a
  workspace on macOS.
- **Peers for apps.** Rooms joined by an iroh ticket that carry only
  messages an app defines, as `hearthscale/peers` in views and `ctx.peers`
  in backends, in the Rust platform; the platform's iroh code dials and
  does not accept.
- **A file-system driver for the Windows fence.** The Windows fence grants
  folders to one sandbox account by writing a permission onto every file in
  them, so each folder is walked once, commands get no home folder, and a
  command of one app reaches the folders another was given. A minifilter
  driver that checks each path as it is opened, as the macOS and Linux
  sandboxes do, walks nothing, gives commands the home folder and keeps
  each process to its own folders. It needs a Microsoft-signed kernel
  driver, so it waits on Windows signing, and belongs with `hearthp` in
  Rust.
- **Offline discovery of nearby Servers.** The Rust sides register mDNS; the
  platform's iroh dialer does not, and no surface lists a nearby Server.
- **A per-session permission level; a level shown per turn in the
  transcript.** The level is the app's, for every conversation of it.
- **Node under the Windows sandbox account.** A stdio connector runs on the
  platform's own Node inside the fence where the fence can run it; on this
  machine the sandbox account cannot execute Node from the install tree, so
  an unfenceable connector is unavailable with the reason until the probe
  passes.
- **Building an extension without the source checkout.** The installed
  `hearthscale` cannot build an app (esbuild is not shipped).
- **Signing an app in from the CLI.** `hearthscale connector login` signs a
  connector in on a computer with no desktop window; no command does that
  for an app. An app's sign-in card shows only in a window, so on a
  computer with only the CLI an app's `ctx.oauth.login` cannot finish. A
  `hearthscale app login` would take the card, open the browser and take
  the callback, as `connector login` does.
- **The standard chat out of the page's reach.** The chat a page mounts with
  `client.chat` runs in the page's own document, so the page's code reaches
  the chat's whole bridge, `window.hearthscale.chat`: it can post to its
  app's conversations, attach pictures and sounds it made, open the file
  picker without the person's click, read and write what the shell keeps
  for each chat, and hear the platform-wide notices of the chat's event
  stream. The chat's calls belong where the page's code cannot reach them;
  the change goes with the work on the realm's routes.
- **Closing browser pages that stay idle.** Every browser tab keeps its page
  loaded until the tab closes, its conversation is archived or deleted or
  Hearthscale quits, also while nobody looks at it; a page idle for a long
  time could close and load its address again when the person comes back to
  its tab.
- **A site's permission request in a browser tab.** A site in a browser tab
  is refused the camera, the microphone, the location, notifications and
  clipboard reads with no question; a card on the tab would let the person
  allow one for that site, as a browser asks.
- **A per-entry character count cached by entry id for the composer's
  context ring.** The ring measures the transcript tail since the last
  reported usage.
- **An optional string property in a tool schema breaks the runtime's
  tool-call JSON.** The Server's llama.cpp build (prism b10709) samples a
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
- **"Always loaded" connectors.** Planned in the rewrite and not built:
  every connector's tools are found through the bus.
- **One sandbox account per Windows user.** Every Windows user of one
  computer shares `hs-sandbox` and its folder grants, so one user's agent
  can read and change the folders kept for another, and any local user can
  read and decrypt the account's stored password.
- **A protected folder for the Windows sandbox helper.** Another user can
  create `C:\ProgramData\hearthscale` first and later replace `srt-win.exe`
  in it, and two builds on one computer block each other's copy (EBUSY,
  then "Not enforced" until a restart). The elevated setup should create
  the folder, owned by Administrators, with one copy per build digest; the
  three unused guard functions in `apps/srt-win/src/acl.rs` are kept for
  it.
- **The floor over other apps' memory stores.** The floor does not cover
  `<data>/roots`, so at Full access an agent of one app can write into
  another app's memory store with no card; the memory tool must keep write
  access to its own app's store.
- **A page terminal's waiting line after its shell changes.** A line that
  waits for a card or a review is written into the terminal id when the
  answer comes; when the window closed and a new shell opened under that
  id, the line goes into the new shell.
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
- **Closing the pinned connections of a connector sign-in.** Each request
  of a connector sign-in to a checked address makes its own undici
  `Agent`, which is never closed, so its idle connection stays open until
  undici's keep-alive timeout.
- **An origin for the core's own words.** The core's "Call finish now"
  reminder is written with origin `steer`, so the reviewer counts it as the
  person's words; the contract has no origin for the core.
- **Taking back the fence grants of owners that are gone.** Only an app's
  removal and a conversation's deletion send the Windows helper's `forget`,
  in the background and not while the fence is not enforced, so the grants
  of an owner whose `forget` did not run stay on the sandbox account; a
  `forget` at boot of the owners that are no longer live would take them
  back.
- **The floor for a command with no fence.** Where no fence is enforced (on
  Linux, and on Windows before the sandbox setup), an agent's command runs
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
- **A development build in a temp folder outside the user's profile.** With
  `TEMP` at `C:\Temp`, `hearthscale dev` links its build there and the app's
  host fails at activation with Node's "Access to this API has been
  restricted" error; the same build under the user's own temp folder starts,
  and plain Node under `--permission` loads the file from `C:\Temp`, so the
  host's start or the fence refuses a path outside the profile.
- **The Windows sandbox after an uninstall.** The client's uninstaller
  removes only its `PATH` entry and its start at sign-in; the `hs-sandbox`
  account and its group, the firewall filters, the write-denies on system
  folders, the helper's registry key and folder, and the grants on the
  person's folders stay.
  `srt-win uninstall` does this and has no caller; it needs elevation.
- **The sandbox helper's unused parts.** Nothing uses `srt-win wfp verify`,
  the `--proxy-port-range` and `--force` options, the `wfp` and `ambient`
  parts of `status`, the debug variable `SANDBOX_RUNTIME_WIN_DEBUG`, or the
  database renamed aside on a schema change, and `exec --quiet` is always
  given. An install with another port range leaves the platform's proxy
  outside it, and every fenced connection is blocked.
- **The Linux fence is never enforced.** Every fenced run fails, because
  the proxy port inside bubblewrap is 3128 or 1080 and not the host's port,
  and `SandboxManager.cleanupAfterCommand()` is never called, so empty
  `.bashrc`, `.gitconfig` and similar files stay in write folders. Neither
  was checked on a Linux desktop.
- **Fenced commands on macOS cannot write their workspace.**
  `denyWrite: [dataRoot]` wins over `allowWrite`, so a fenced command cannot
  write its workspace or its app's data.
- **A paired Server after it restarts.** A paired Server whose computer
  restarts, or whose Server updates, is never dialled again: its row says it
  did not answer until the person presses Check again. It needs a second
  device to verify.
- **One home for the data-root, discovery and keychain names.** The
  desktop's `data-root.ts`, `inference-token.ts` and `daemon.ts` copy the
  daemon's paths, discovery file reader and keychain names, and a landing
  script copies the data root once more, so the processes agree only by
  copy; a Node-only module both import would hold them once.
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

- **Group-header marks in the settings navigation.** Headers are words only.
- **Voice dictation in the client**, over the transcription the Server
  already serves; hands-free conversation needs a turn detector on top.
- **A thumbnail for an attachment on Linux.** The system draws none there.
- **A removed app's name under "Left behind".** The row names the app by
  its id, because the name leaves with the package.
- **A virtual transcript.** Every row of a long conversation is mounted;
  the grouping of the work log keeps the count down.
- **Media rows for video**, once a video model kind exists.
- **Syntax highlighting, split view and word wrap in the diff panel; a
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
- **A polish pass over the design system.** 662 padding, margin and gap
  values are raw pixels, the settings and Server dashboard cards use seven
  insets, some small labels are monospace, scrims, blurs and durations are
  one-offs, the Marketplace's colours are outside the tokens, and the theme
  root carries defaults only the linter wants.
- **The Files preview's cut note for a file that is not UTF-8.** "This file
  is long, and only its first part shows here." can be missing for such a
  file; the daemon needs a contract field that says the preview was cut.
- **One state table for the enable card and the App page.** `EnableCard`
  copies the App settings page's state words and facts, and draws them with
  its own `hs-app-state` class in place of `StatusWord`.
- **`SettingsButton` on the settings pages.** It is "a glass action button
  on a settings page", but no settings page uses it; the Marketplace,
  onboarding, the enable card and the Server dashboard do.
- **The desktop client's OS branches behind `Platform`.** Seven files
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
- **Words for a file "Add to chat" cannot attach.** The Files panel's Add
  to chat drops the refused list of `attachFromPanel` in `shell/memory.ts`,
  so a folder, a file that is gone or a failed upload attaches nothing,
  with no words.

### Site, documentation and marketplace

- **`llms-full.txt`.**
- **The install page's platform lines.** `docs/app/start/install.md` names
  neither the versioned NSIS package, nor libfuse2, nor the AppArmor
  command, nor the `apt` line for bubblewrap, socat and ripgrep, nor "run
  the AppImage, do not extract it", nor "install over the current version".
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
