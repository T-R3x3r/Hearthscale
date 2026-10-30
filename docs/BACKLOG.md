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
- **A listener on a model program's own port.** `environment.listen`
  refuses 7283, 11434 and 1234, where the Hearthscale Server, Ollama and LM
  Studio serve by default, but not a port that `OLLAMA_HOST` or LM Studio's
  settings name; an app that listens on that port while the program is off
  takes the requests the platform sends to it, prompts included.
- **CSS escapes in the theme lint.** Neither copy of the lint
  (`checkThemeFiles` in `packages/contract`, which the Marketplace scan and
  the client's theme install use, and `hearthscale pack`) decodes CSS
  escapes, so an unquoted `u\72l(` passes as a remote source.

## Faults in the daemon, the Server and views

- **Kept messages after a full disk.** Messages kept beside a log whose
  turn failed on a full disk wait for the next post or the next start;
  nothing sends them when the disk has room again, and the conversation
  shows no sign of them.
- **A render job on a paired Server that comes back.** A render job of a
  paired Server that has no endpoint at the daemon's start is cancelled at
  a later start, not when the Server answers again in the same run.
- **A plan declined on a paired Server.** A person who declines an
  install plan on the paired Server's computer sends no event back, so the
  composer and the app's settings show "Waiting for" that Server until the
  window loads again.
- **An app's install on a paired Server before its person decides.** An
  app that asks a Server on another computer to install a model learns
  nothing until the person there approves: no app API reads the plan's
  state, so an install that waits or was denied looks like one that never
  started.
- **A steer's kept file under one guard.** A message posted to a running
  turn is written beside the log, with a sync, while the harness holds the
  guard of every conversation's turn; a lock for each conversation would
  let the others go on.
- **The companions of a FLUX.2 repository in the Server's listing.** The
  Server's listing of `leejet/FLUX.2-klein-4B-GGUF` gives the `vae` and
  `llm` roles no files to choose, so the Server window's Explore and an app
  cannot learn which files to install with the model; an app names them in
  its introduction card's `download`.
- **A library row's source.** A library row names no repository or file,
  so an introduction card offers Download for a Hugging Face file the
  Server already holds; the press installs nothing new.
- **The labels of Hugging Face installs.** A model installed from Hugging
  Face takes its label from the repository's name in lower case ("sd
  turbo", "stable diffusion v1 5"), and a picker lists a catalogue card
  beside an installed copy of the same model.
- **The progress of a long chat request.** A completion that waits behind
  other work, or runs long on a model half on the CPU, gives the app no
  queue position and no progress to show.
- **The region of a backend with no window.** `ctx.region()` rejects
  until a window states the locale and time zone, so a backend's tool that
  writes a day in words for a model cannot rely on it.

## The release

- **ARM Linux.** No runtime of the engine set has a linux-arm64 build, and
  no leg of `release.yml` builds `hearthd` for ARM Linux, so
  `install-hearthd.sh` refuses an ARM Linux computer.
- **The first-party apps on their `main`.** The platform takes only
  manifest api 6. Ash, Browser and Schedules are api 4 on their `main` and
  Artifacts is api 1, so the platform refuses all four; their api 6 views
  are on working branches of their repositories. Files, Diff and Terminal
  are api 6 on `main` with no release tag, so no listing reads them. The
  newest work of Browser, Diff, Files, Terminal and Whiteboard is on working
  branches too. Each app needs that work merged into its `main`, a tag and a
  publish.

## Foundations for new app capabilities

- **Sensors on Windows and macOS.** The program in front, the selected
  text and typing report as not built on Windows and macOS, and the sound
  the computer plays and the sound of one program on macOS, each with that
  reason; each needs its system's API (on macOS a Core Audio tap, macOS
  14.2 and later), and typing on Windows a system-input helper, which needs
  Windows code signing. On Linux they need X11, and the sound of one
  program is not built there.
- **The focused field and the caret.** Desktop context reads the program
  and window in front, the selection, the clipboard and the pointer, but no
  focused field, its text or its caret, which need each system's
  accessibility API; a note at the caret, and an `overlay` anchor at the
  caret for a view over other programs, wait on it.
- **Key claims.** An app cannot take a key such as Tab from the program in
  front while it shows a suggestion, so ghost text has no key that accepts
  it.
- **Clicks and drags.** Desktop actions type, paste and press keys for an
  app; clicks and drags are not built.
- **The native helper's triggers on macOS and Linux.** Held hotkeys,
  programs, a device in use and devices connected or removed are heard on
  Windows; on macOS and Linux the client's helper answers each as not built
  there, and the settings page shows them not active. On Linux the client
  also hears no lock, unlock or power source.
- **Game controllers on macOS and Linux, and beyond XInput.** The helper
  reads up to four XInput controllers on Windows; on macOS and Linux it
  answers `input.controller` as not built, and a controller that is not
  XInput-compatible is not read in the background. The media keys of
  `system.state` are heard on Windows alone.
- **A view's HID and USB devices on macOS and Linux.** The device card
  leaves out every device the system names a keyboard or a mouse, which
  only the Windows helper reads, so on macOS and Linux a view's HID or USB
  request finds no device.
- **A view's Bluetooth services and pairing.** Electron names a Bluetooth
  device by its name alone, so the device card checks a filter's
  `namePrefix` and not its `services`, and a device that needs a PIN cannot
  pair from a view; a device's card also keeps the list it opened with.
- **A device taken back while a view holds it.** Revoking a `device` grant
  stops later picks and listings, but a device a view holds open, and one
  without a serial number, stays the view's until the client restarts.
- **Every interface of a USB device.** Electron gives one interface of each
  USB configuration, so the device card leaves out a composite device
  whose given interface is HID or another protected class, such as an LED
  controller with a vendor interface beside its HID one.
- **A stable inbound address.** An inbound trigger's address holds the
  platform's port, which changes at each start, so a program on the
  computer reads the port from `hearthp.json` before each call; an address
  that stays the same across starts is not built.
- **Handoff of pictures, and to a remote surface.** A handoff carries text
  and text files of a mount as its material; a screenshot as material and a
  remote surface as where the answer goes are not built.
- **A model kept loaded for an app.** The person keeps a model loaded from
  its card; an app's request to keep its card's model loaded is not built.
- **Streaming speech.** Transcription streams on the Server; speech that
  streams audio out while its text comes in is not built.
- **whisper.cpp and sherpa-onnx on the graphics card, and speakers in a
  transcript.** whisper.cpp and sherpa-onnx ship CPU builds only, and a
  transcript names no speakers.
- **Live transcription beyond NeMo-Speech.cpp's streaming models.** A
  sherpa-onnx WebSocket server listens on every network address with no
  key, so sherpa-onnx models transcribe as jobs; a model that hears whole
  stretches only, such as Parakeet TDT, sends each segment once it ends,
  since decoding the open segment again as sound comes is not built;
  NeMo-Speech.cpp publishes no Windows arm64 build.
- **Live dictation through a cloud provider.** A cloud card dictates as one
  recording at the end; the realtime protocols of OpenAI and others have no
  driver.

## The app platform

- **An account's server with its own certificate.** A mail or calendar
  server an account names is reached only when an authority the system
  trusts signed its certificate; the account card shows no fingerprint to
  trust, as `ctx.net.ask` does, so a home server with its own certificate
  is out of reach.
- **An app's MCP server sign-ins as accounts.** The sign-in of an app's
  own remote MCP server stays on the app's settings page, apart from the
  person's accounts in Settings › Connectors.
- **Streams in backends.** A backend has `Blob` but no `ReadableStream`,
  `WritableStream` or `TransformStream`, so a library that reads a stream,
  such as a mail parser given one, needs a polyfill bundled with the app.
- **A level change inside a running turn in the transcript.** The log
  records the level a conversation's turns run at as each turn starts, and
  the transcript marks where it changes; a change while a turn runs shows
  only from the next turn, though the calls after it ran at the new level.

## First-party apps, in their own repositories

- **Diff after a repository is chosen.** After Choose a repository, the
  Diff view does not show the chosen repository until its tab opens again.
- **Whiteboard parts left by two writers.** A board above 2 MiB is kept in
  parts in the app store. When two views, or a view and the backend's
  `draw`, write the same board at once, the parts of the losing write stay
  in the store: the store's `set` does not answer the value it replaced, so
  no writer can let go of the parts of a head it overwrote unread.

## Next platform layers

- **Remote surfaces beyond the command line.** A paired computer drives
  this one from the command line (`hearthscale --on`), with the cards
  answered by `hearthscale cards`. A second desktop that attaches to a
  paired computer's platform and drives its sessions and cards in its
  windows, and surfaces on a phone or in a chat channel that show cards,
  questions and results and take the answers, are not built.
- **Native binaries in a package.** A `binaries` manifest field, after the
  Marketplace's verified-source pipeline builds per-target artifacts; it
  builds one package per tag.
- **The `vm` environment kind.** The manifest names it and the catalogue
  marks an app that asks for it unavailable; nothing runs it. It waits on
  the device tests of the on-device VM study.

## Inference Server

- **Installed models on a release's new revisions.** A Server update moves
  the catalogue's revisions, but an installed catalogue model keeps its
  revision: the person deletes and pulls the model again for its new
  revision (Nemotron 3.5 ASR Streaming's hint words need revision
  ea30d66).
- **The runtime's own memory on a Mac.** A Mac reads no process figure, so
  its plans never measure what a llama.cpp process holds beside its
  buffers and always count the bytes the build's files hold on disk in its
  place, as a build's first load does on the other systems.
- **A media job's graphics memory off Windows.** Linux reads a job's peak
  resident memory but not its graphics memory, and a Mac reads neither, so
  a job on a Mac is not held to its ceiling of system memory. A build's
  first job plans its weights and the bytes the build's files hold on disk,
  whatever the request's size; the music worker's choice of memory mode
  inside its budget counts 1.5 GB of working memory and 512 MiB for
  PyTorch's context.
- **Where an image model gets slow.** stable-diffusion.cpp keeps its main
  model on the graphics card only above a budget of its own, and below it a
  picture takes many times longer (one model: 9 s at 5.4 GB, 173 s at
  4.9 GB). The broker plans an image job from the graphics memory earlier
  jobs held and draws it in tiles where the whole picture does not fit, but
  it knows no such budget and starts a job with less; the measurement
  record has each job's time, size and graphics memory to learn each
  model's edge from.
- **A LoRA adapter's scale, and more than one adapter.** A model loads with
  one adapter at its full weight.
- **Separation at other sample rates.** A separation job takes a 44.1 kHz
  WAV only, so the 16 kHz speech separators audio.cpp runs, such as
  MossFormer2 and TF-GridNet, are refused.

## Client and design system

- **One wheel step up from the end of a transcript.** The first step of a
  smooth wheel scroll lies within 40 px of the end, so the transcript
  follows the end again, and the next words of a reply take the view back
  there; two steps or more stop following.
- **The first prompt of a new conversation at the top.** A conversation
  gets its id after its first message is sent, and the change of id sets
  the transcript to follow the end, so the first prompt is not held at the
  top of the view as every later one is.
- **Hands-free conversation.** Dictation ends at a press, a typed key, a
  send or 30 s of silence; a conversation by voice needs the end of a
  spoken turn to send the message, and the answer spoken back.
- **Dictation into other programs.** Dictation writes into the composer;
  dictating into any program needs typing into other programs on Windows
  and macOS, the caret's place for the words heard so far, and a key-up
  hook for hold-to-talk.
- **Media rows for video**, once a video runtime family exists.
- **The DesignSync upload.** Nineteen mapped components have no preview
  (among them the docs parts, a few glyphs and marks, and the model
  details), the frame's components (`Rail`, `Workspace`, `ViewFrame`,
  `LiveTerminal` and others) are not in the map, and the remote design
  project is behind the tree; the upload needs an interactive
  `/design-login`.
- **Tab into a model slot's picker.** The picker of a `model` slot lives in
  the shell's layer over the view, so Tab from the view's controls skips it.
- **A narrow composer's menus.** In a narrow chat slot the composer cuts
  its model menus ("Q…", "2 mor…") instead of folding them into one.
- **A model slot's picker at the row's height.** The picker draws 26 px
  high in a `model` slot, while an app's row of controls is `--h-ctl`.
- **Brush and expand marks for introduction rows.** The transcript icons
  an introduction row names have no brush and no expand mark.
- **A multiline field in the kit.** The kit has no multiline text field, so
  an app uses a raw `textarea` that shows the browser's resize grip.
- **Words written for the model on an app's settings page.** Settings ›
  Apps shows the descriptions of an app's tools and skills written for the
  model, and a transcription model by its file name ("sherpa onnx whisper
  tiny.en tiny.en encoder.int8").
- **Generated conversation titles.** A generated title is in title case
  ("Drums Volume"), and a rail tab takes the title of its chat slot's
  conversation unless the view names the tab.
- **Spelling marks in a search field.** `SettingsSearch` leaves the
  browser's spell check on, so a typed search shows red lines, in Settings
  and in a view that uses the kit's field.

## Code and tooling

- **One home for the names `hearthd` and the installer share.** `hearthd`
  writes the product folder, the platform's folder, its discovery file
  `hearthp.json` and the shared folder as literals in `paths.rs`, and the
  installer the inference token's keychain entry in `setup.rs`, as copies
  of the constants in the platform's `names.rs` and `hearthd`'s
  `contract.rs`, which their Cargo workspaces do not read.
- **The Windows sandbox without a helper executable.** The fence starts
  every fenced command through `srt-win.exe`; the platform calls the system
  itself in its place, and no copy of the helper is placed.
- **mermaid in the app UI kit.** `npm audit` reports three low findings
  from the `mermaid` that `@hearthscale/app-ui` depends on.

## Site, documentation and Marketplace

- **Rating a listing from the client.** A listing is rated on the
  website, where the reader's account session reaches the api; the
  client's Marketplace shows the rating and has no control to give one.
- **A public documentation repository; the documentation of earlier
  versions on the site; a second language; a help popover.** The client
  carries the documentation of its own version; the site shows the
  newest.
- **Account roles on the admin dashboard.** The api's `/admin` routes list
  accounts and set roles; the dashboard's Accounts page shows figures and
  has no control for a role.
- **The front page's picture as a turn through apps**, each shown with the
  model it runs. It waits for more first-party apps that show well; the
  front page shows one picture of the app.

## Accounts and payments

- **Paid plans, entitlements, seats and billing.** The prices are stated on
  the site; the plan button leads nowhere, and nothing charges them.
- **Paid apps, and the headless apps bundled with them.** Allowed as a
  listing fact (`payment`); no purchase or entitlement check is written. It
  stands on the entitlements of the paid plans.
- **Cloud models through the Server; a first-party Hearthscale cloud
  endpoint; per-model options such as reasoning effort beyond what a
  manifest asks.** Cloud providers are reached only from the platform.

## Waits on a person's decision

- **Search over every app's documents.** An app searches only the
  documents it put in the shared index; whether an app may search what
  other apps put, such as files, meetings, notes and memory in one place,
  and the consent line for it, is not decided.
- **A scheduled run that schedules again.** A run's conversation has the
  same tools as any other, so a run told to "remind me" can create another
  schedule, and an every-minute schedule that does so multiplies. Whether a
  run may create schedules is not decided; the guard belongs to the
  Schedules app.
- **The Server download's step list in its final wording**, on the
  installer's cards.
- **One inset for the settings and Server dashboard cards.** Beside
  `--pad-card` (13 by 15 px), the settings rows and card headers stand in
  18 px, a model card 4 by 18, a model's settings 8 and 20, a text area 16,
  the Server's log 12 by 16 and its help 18 to 22; which of them become
  one is a change of look.
- **Small labels in the interface face.** A changed file's line counts and
  a code block's language label stand in the mono face; whether they move
  to the interface face is a change of look.
- **The approval card of an app's tool.** The card shows the tool's raw
  input (ids, "volume: 0.9") and names the app twice; a title and a plain
  summary, with the raw input behind a disclosure, change what the person
  approves.
- **Selection and hover in the light scheme.** `--selection` equals `--hov`
  in the light scheme, so a selected row or a pressed toggle looks like a
  hovered one; telling them apart is a change of look.
- **The empty chat's heading and placeholder.** The empty chat's headings
  are questions ("What's on your mind?") and change between slots, and the
  composer's placeholder is an instruction.
- **An introduction card that follows its content.** The card has a fixed
  height and a 2:1 picture box, so a text-only card leaves up to 351 px
  blank, a wider picture shows bands, and three rows under a picture run
  past the buttons; a card that follows its content is a change of look.
- **Hearthscale over the data root of 0.1.0.** The platform refuses the
  folder, and the client shows the reason and closes at every start until
  the person moves or deletes the folder by hand; whether the client moves
  an earlier version's folder aside and starts clean is not decided.

## Blocked on something outside the repository

- **Google and Microsoft accounts.** The kinds of account Hearthscale names
  hold no Google or Microsoft kind: each needs Hearthscale's own OAuth
  client, registered by a person in Google Cloud (a desktop client) and in
  Microsoft Entra (a public client), with a loopback redirect. Gmail's
  scopes are restricted, so Google's verification includes a yearly
  security assessment; its calendar scopes are not restricted.

- **The Windows fence on Microsoft's MXC.** MXC's process container
  (Windows 11 with the August or September 2026 update) gives each
  process its own folders with no change to any file's permissions and
  no elevated step, which would replace `srt-win`, its sandbox account
  and its one-time folder walk. Git Bash does not start inside it
  (microsoft/mxc#1061), and it runs on no Windows 10. It waits on that
  fix or on a person's choice of another shell for agent commands on
  Windows, and on a person's yes to that version floor; a spike of 2 to
  3 days comes first.
- **Signed directory reads.** The device directory answers its rows over
  TLS with no signature of its own; a signature needs a key pair whose
  private half is a secret of the api's deployment, which a person
  creates, and whose public half the platform and the Server carry.
- **An in-app updater for the Server.** Tauri's updater installs only a
  package signed by a key whose public half the Server carries; the private
  half must be a secret of the release workflow, which a person creates.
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
  `darwin-arm64` whisper.cpp row; a Mac runs Whisper models only in the
  ONNX form that sherpa-onnx runs.
- **vLLM and MLX as runtimes.** Designed as managed-Python packages
  with the one-process-per-model server shape; nothing is written, for want
  of a Linux NVIDIA box and a Mac.
- **Linux verification by hand.** Built from Windows and checked under WSL2,
  which has no Vulkan device and no AppArmor: the Vulkan engine verdict, the
  AppArmor unprivileged-userns trap on Ubuntu 24.04 for Electron and for
  the fence's bubblewrap, the Linux recommendation, the memory probe's NVML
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
  `main` are not deployed. The live api answers 404 to the usage events,
  which 0.2.0 keeps in its queues, and to the weekly reports, which its
  Server drops; and its directory names no account usage id, so a 0.2.0
  that signs in shows "Your computers are not available right now."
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
