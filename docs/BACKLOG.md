# Backlog

What is not built yet. One line each: the thing, and what it waits on or why
it is missing. Nothing here is scheduled.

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

## Not built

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
- **Offline discovery of nearby Servers.** The Rust sides register mDNS; the
  platform's iroh dialer does not, and no surface lists a nearby Server.
- **A per-session permission level; a level shown per turn in the
  transcript.** The level is the app's, for every conversation of it.
- **One sandbox account per app on Windows.** Every fenced run shares the
  one sandbox account, so the denies a command stamps for its own run also
  bind another app's run for as long as the command lasts. App hosts stamp
  none and are held to their folders by Node's permission model.
- **Node under the Windows sandbox account.** A stdio connector runs on the
  platform's own Node inside the fence where the fence can run it; on this
  machine the sandbox account cannot execute Node from the install tree, so
  an unfenceable connector is unavailable with the reason until the probe
  passes.
- **Building an extension without the source checkout.** The installed
  `hearthscale` cannot build an app (esbuild is not shipped).
- **Discarding idle browser tabs.** Every tab keeps its page loaded while
  it stays open.
- **A per-entry character count cached by entry id for the composer's
  context ring.** The ring measures the transcript tail since the last
  reported usage.
- **A backend's `roots.request` answers after the restart it causes.** A
  folder the person picks becomes a grant, the grant a mount, and a new
  mount restarts the host, so the calling body never sees the answer; the
  restarted host lists the mount instead.
- **The fence's network policy is one per machine.** An app's host and a
  consented shell run of another app that overlap in time share the hosts
  the later one stamped, because the sandbox runtime holds one policy.
- **An optional string property in a tool schema breaks the runtime's
  tool-call JSON.** The Server's llama.cpp build (prism b10709) samples a
  curly or single quote in place of the closing quote of an optional
  string property when another property follows it, so the call's
  arguments do not parse; required strings and optional numbers are fine.
  The core tools `find`, `grep` and `delegate` and Schedules' tools have
  optional strings before other properties and meet it on that build; no
  schema is reordered for a fork's defect.
- **A scheduled run that schedules again.** A run's conversation has the
  same tools as any other, so a run told to "remind me" can create another
  schedule, and an every-minute schedule that does so multiplies. Whether a
  run may create schedules is not decided.
- **Memory consolidation at idle; "always loaded" connectors.** Planned in
  the rewrite and not built: notes are kept only when an agent calls the
  memory tool, and every connector's tools are found through the bus.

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
- **Adding a Server by its endpoint id.** Settings → Providers → Add a
  computer lists only the computers on the signed-in account and has no
  field for an endpoint id, yet the Server window's endpoint id help ("What
  this device serves") tells a person to enter the id in an app on another
  device.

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
- **Ratings, download counts, a review queue, a remote kill switch.**
  Decided against or waiting on a person to staff them.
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
