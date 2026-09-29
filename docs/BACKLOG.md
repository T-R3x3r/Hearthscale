# Backlog

What is not built yet. One line each: the thing, and what it waits on or why
it is missing. Nothing here is scheduled; only **Fix first** comes before
the rest.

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
  the daemon, the engines, the sandbox fence (`sandbox-exec`), the client,
  the launchd agent of `hearthd service`. `install-hearthd.sh` names a
  macOS archive no leg builds.
- **A macOS transcription engine.** whisper.cpp publishes no macOS binary
  in its releases (only an xcframework), so `engine-set.json` has no
  `darwin-arm64` whisper.cpp row; a Mac has speech but no transcription.
- **The GitHub connector.** The OAuth device authorization grant is written;
  it needs a registered GitHub App with the device flow and the repository,
  issue and pull-request permissions, and a Marketplace connector entry that
  carries its client id.
- **Linux verification by hand.** Built from Windows and checked under WSL2,
  which has no Vulkan device and no AppArmor: the Vulkan engine verdict, the
  AppArmor unprivileged-userns trap on Ubuntu 24.04, the Linux hardware
  tier and the systemd user unit of `hearthd service` have not been seen on
  a real Linux desktop.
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

### Fix first

- **The first model request after a load times out.** The platform gives up
  on a request after 60 s with no data (`IDLE_DEADLINE_MS` in
  `apps/hearthp/src/models/openai.ts`), and the engine sends nothing while
  it reads a long prompt, so the first turn after a model loads often ends
  with "the inference machine stopped responding". The abandoned request
  keeps the engine busy, so the requests after it time out too. The
  deadline must not run before the first token, or the engine must report
  its progress through the prompt.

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
- **The music worker beside a loaded chat model.** A MiniMax Music3 job
  once ended with the Python process's access violation (`0xc0000005`)
  at 5 % while a 35B chat model was resident; the retry ran.
- **A vision model beside a large chat model.** Loading Qwen2.5-VL 3B to
  read a picture while Qwen3.5 35B A3B was resident left the chat model
  at 56 tokens in 84 s, so the turn ended with "the inference machine
  stopped responding"; unloading the vision model brought it back to
  2.5 s. The Server should evict or refuse a load that does not fit.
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

- **`hearthp` in Rust.** The platform daemon and the CLI rewritten in Rust,
  as the inference Server is: programs then run in V8 isolates in a host
  process of their own, and the Windows sandbox calls the system without a
  helper executable. The desktop client and `packages/contract` stay TypeScript.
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
  to chat drops the refused list of `attachFromPanel` in `Shell.tsx`, so a
  folder, a file that is gone or a failed upload attaches nothing, with no
  words.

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
- **Matching the person's hardware to the best model automatically**, from
  a maintained dataset of hardware and model measurements pulled from the
  site at install time. It needs nothing from the app contract: the Server
  picks per hardware tier today, and a dataset only changes how it picks.

### Cloud and accounts

- **Apple sign-in.**
- **Cloud models through the Server; a first-party Hearthscale cloud
  endpoint; per-model options such as reasoning effort beyond what a
  manifest asks.** A card's size comes only from what its provider
  publishes; there is no maintained model table.
- **Paid plans, entitlements, seats and billing.** The prices are stated on
  the site; nothing charges them.
- **Signed directory reads; linked-device expiry; an operator console.**
