# Backlog

What is not built yet. One line each: the thing, and what it waits on or why
it is missing. Nothing here is scheduled.

## Blocked on something outside the repository

- **Windows code signing.** Nothing signs the installers, the client package
  or the Server bundle; an Azure Trusted Signing account is needed. Unsigned,
  the installer cannot elevate, so the elevated Windows sandbox setup step
  and the quiet permission tier that depends on it do not ship either.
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
- **The GitHub connector.** The OAuth device authorization grant is not
  written (`oauth.ts` refuses it) and the seed catalogue's GitHub row
  carries a placeholder client id; both need a registered GitHub App with
  the device flow and the repository, issue and pull-request permissions.
- **Linux verification by hand.** Built from Windows and checked under WSL2,
  which has no Vulkan device and no AppArmor: the Vulkan engine verdict, the
  AppArmor unprivileged-userns trap on Ubuntu 24.04, the Linux hardware
  tier and the systemd user unit of `hearthd service` have not been seen on
  a real Linux desktop.
- **The live deploy.** `deploy.yml` is dispatched by hand. The rebuilt site,
  the documentation, the marketplace's migrations (`0014` to `0017`) and the
  store's live pages have not been deployed since the site was rebuilt.
- **Google sign-in on the apex.** The Google OAuth client's redirect URI for
  `hearthscale.com` and a verified consent screen are not confirmed.
- **Cloud verification.** No real OpenAI-compatible API key has been
  exercised; Ollama has never run on the development machine, so its
  provider arms are unverified.
- **A second machine.** The remote engine over iroh is verified only by
  dialling this machine's own Server; pairing, proxying and remote plan
  approval between two real machines are untested.

## Not built

### Inference Server

- **vLLM and MLX as runtime families.** Designed as managed-Python packages
  with the one-process-per-model server shape; nothing is written, for want
  of a Linux NVIDIA box and a Mac.
- **Adapter composition and model-specific custom code as runtime
  packages.**
- **A Windows Job Object over the engine children.** Supervision is a
  recorded-pid sweep (`children.json`) plus process groups; a runner that
  dies is respawned on the next load, and until then the 15-second sweeper
  keeps warning against the dead router.
- **Serving the engine on the local network.** Never as an open bind; the
  remote path is iroh with pairing.
- **`hearthd` on the PATH of a computer with the client.** The client
  package carries `hearthd.exe` beside the Server it starts, and nothing
  puts it on the user's PATH; the Windows installer puts only the
  client's `bin` folder, with `hearthscale`, there.

### Platform and apps

- **Long-running and streaming inference for an app's own slots.**
  `ctx.inference.run(slot, request)` answers one request at a time; a job
  or a live stream for an app's own model operations has no contract.
- **A tool-round cap on a turn.** The loop is bounded by tokens, not rounds.
- **`DELETE /account/link` and a Cancel control for a link in flight.**
  Four account routes exist; a started link can only complete or time out.
- **Offline discovery of nearby Servers.** The Rust sides register mDNS; the
  platform's iroh dialer does not, and no surface lists a nearby Server.
- **Recoverable app adoption.** An install is one stage-and-swap
  transaction; an app whose inference slots fail to prepare is not adopted
  in a recoverable state.
- **The headless platform, and remote surfaces over iroh.** Planned after
  the release: `hearthp` runs on its own in a terminal, with no desktop,
  and a second desktop pairs with it over iroh and drives its sessions,
  apps and asks. The dial half ships (a paired Server is reached by its
  endpoint id). The accept half is in the tree but never runs: both
  callers of `startPlatform` pass `iroh: false`, so the `IrohListener`,
  `pairing.ts`, `surfaces.json`, the `/surface*` routes, the peer-key
  principal, the `surface/pairing` event, the discovery file's endpoint
  id, the platform's `/v1` relay and the CLI's `pair` and `unpair` are
  unreachable until the listener is bound by a platform that has a reason
  to accept.
- **A per-session permission level; durable grants for sandbox path
  approvals; a per-tool "always allow"; a level shown per turn in the
  transcript.**
- **A better browser-profile measurement than `httpOnly`.**
- **Connector fencing on Windows.** A connector runs unfenced as an
  ordinary child process; the sandbox account cannot execute a binary
  outside its working tree.
- **Network for a local connector on macOS and Linux.** A stdio connector
  runs fenced to `config.endpoints`, which the install form cannot set, so
  one installed by hand reaches no network.
- **Building an extension without the source checkout.** The installed
  `hearthscale` cannot build an app (esbuild is not shipped), and an
  installed desktop refuses development links.
- **Evicting idle app-host forks; discarding idle browser tabs; the browser
  panel on `WebContentsView`.**
- **A per-entry character count cached by entry id for the composer's
  context ring.** The ring measures the transcript tail since the last
  reported usage.

### Client

- **Group-header marks in the settings navigation.** Headers are words only.
- **Voice dictation in the client**, over the transcription the Server
  already serves; hands-free conversation needs a turn detector on top.
- **Drag a file onto the composer; paste a picture into it; a draft and its
  attachments surviving a restart; a thumbnail for an attachment on Linux.**
- **`@` mentions outside the workspace and on folders; built-in slash
  commands beyond skills; permanent nesting of child sessions; a settings
  control over the artifact budget.**
- **`/` and `@` in a new conversation.** Both menus read the session, which
  exists only after the first message, so neither opens before it.
- **Syntax highlighting, split view and word wrap in the diff panel; a
  pull-request surface of any kind.**
- **A product tour; importing data from another AI app; restoring a
  profile from another machine.**
- **Release notes rendered in the app; a second release channel; staged
  rollouts; an in-app updater for the Server.**
- **Adding a Server by its endpoint id.** Settings → Providers → Add a
  computer lists only the computers on the signed-in account and has no
  field for an endpoint id, yet the Server window's endpoint id help ("What
  this device serves") tells a person to enter the id in an app on another
  device.

### Site, documentation and marketplace

- **`llms-full.txt`**, and **`app.schema.json` served at its `$id`**
  (`https://hearthscale.com/app.schema.json` answers 404; a manifest naming
  it as `$schema` gets no validation).
- **A build-time link check** over the client's `shell/docs/map.json`
  targets, the Markdown twins and `llms.txt`.
- **The install page's platform lines.** `docs/app/start/install.md` names
  neither the versioned NSIS package, nor libfuse2, nor the AppArmor
  command, nor the `apt` line for bubblewrap, socat and ripgrep, nor "run
  the AppImage, do not extract it", nor "install over the current version".
- **The Server download's step list in its final wording**, and **the
  design pass over the store** in both hosts.
- **A public documentation repository; documentation versioning; a second
  language; an offline copy of the documentation; a help popover.**
- **Ratings, download counts, paid apps, a review queue, a remote kill
  switch.** Decided against or waiting on a person to staff them.
- **The DesignSync upload.** Twelve mapped components have no preview and
  the remote design project is behind the tree; the upload needs an
  interactive `/design-login`.

### Cloud and accounts

- **Apple sign-in.**
- **The Claude subscription as a provider; a first-party Hearthscale cloud
  endpoint; per-model options such as reasoning effort; refreshing the
  maintained model table from a URL.**
- **Paid plans, entitlements, seats and billing.** The prices are stated on
  the site; nothing charges them.
- **Signed directory reads; linked-device expiry; an operator console.**
- **A llama.cpp router that dies stays dead until the next load.** hearthd
  replaces the router process only when a model is loaded; a completion on
  a model it still lists as resident answers 502 until then, so the
  platform's three retries end the turn visibly instead of continuing.
- **A backend's `roots.request` answers after the restart it causes.** A
  folder the person picks becomes a grant, the grant a mount, and a new
  mount restarts the host, so the calling body never sees the answer; the
  restarted host lists the mount instead.
- **The fence's network policy is one per machine.** An app's host and a
  consented shell run of another app that overlap in time share the hosts
  the later one stamped, because the sandbox runtime holds one policy.
- **A model load longer than the idle deadline ends the request.** A
  completion streams nothing while the Server loads the model, and the 60 s
  idle deadline aborts it; a 27B ternary vision card's load outlasts it on
  this machine, so the turn ends with "the inference machine stopped
  responding" before the first token.
- **An optional string property in a tool schema breaks the runtime's
  tool-call JSON.** The Server's llama.cpp build (prism b10709) samples a
  curly or single quote in place of the closing quote of an optional
  string property when another property follows it, so the call's
  arguments do not parse; required strings and optional numbers are fine.
  The core tools keep their string fields required or last for that
  reason; an app's own tool with an optional string before other fields
  hits it.
