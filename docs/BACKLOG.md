# Backlog

What is not built, one entry each, in the order to build it: first what a
person chose to build next, then what is unsafe or wrong in what ships, then
the platforms no release builds, then the foundations still planned. The
last two sections wait on a person's decision or on a step outside the
repository.

## Next

- **The fence on MXC, on every system.** Microsoft's MXC replaces `srt-win`,
  its sandbox account and its folder walk, and the fence's own bubblewrap and
  Seatbelt code. The fence's proxy stays, because MXC has no host rules. MXC
  needs Windows 11 24H2 with the August 2026 update, and on Linux `slirp4netns`
  and `iptables` for a proxy. Python's `asyncio` hangs in its Windows container
  until a Windows update fixes microsoft/mxc#1261. On Linux it refuses
  credentials in the proxy address and leaves a unix socket in a granted folder
  open, so each process gets its own proxy port, and the fence's Landlock and
  seccomp stay as a layer inside. Its denial logs answer "not implemented" on
  Windows build 26300, so the fence keeps reading refusals from a command's
  output.
- **A shell that ships with Hearthscale.** Agent commands and an app's `exec`
  need a `bash.exe` from Git for Windows or on PATH, and nothing installs one:
  without it they fail, and the fence reports "Not enforced". Stock Git Bash
  does not start in MXC's container (microsoft/mxc#1061), so Hearthscale ships
  Bash, its tools and Git with the patched MSYS runtime, built from source,
  with each program rebuilt that carries no relocations, as `gawk` does.
- **The approval card of an app's tool.** It shows the tool's raw input and
  repeats the app's name. The utility model writes one plain sentence over the
  raw input, which stays one press away, and the card does not wait for it.
- **Cloud models.** No real API key has been tried. The first test uses an
  Anthropic key through its OpenAI-compatible endpoint, which refuses some
  sampling fields.
- **An update check at every start.** The client's first check runs 15 seconds
  after it starts and then every 6 hours, so the rail shows no update for those
  first seconds. The check runs at once, and the start does not wait for it.
- **Less memory kept free, and a switch for all of it.** The Server keeps a
  tenth of system memory free, at least 2 GB, and 1,536 MiB of each graphics
  card on Windows, on top of what other programs hold, and no setting lowers
  the system part. It keeps less. A switch in Model defaults lets a model use
  the whole computer: nothing is kept free, and no load is refused for what
  other programs hold.

## Safety

- **Other apps' memory stores.** The floor does not cover `<data>/roots`, so
  at Full access an agent of one app writes into another app's memory store.
- **Commands with no fence.** Where no fence is enforced (Windows before the
  sandbox setup, Linux without bubblewrap, Landlock or `busctl`), a command
  runs with the person's own access, and Auto refuses what a Supervised card
  can allow. One check below Bypass all permissions must hold the floor.
- **Recursive searches at Auto.** With no fence, `grep -r` or `rg -uu` of the
  working folder reads `.git/config`, which can hold a token, with no review.
- **Fence approvals after Full access.** What Full access let past the fence
  stays allowed until a restart, also after the level drops.
- **Checks and opens.** Root, mount and floor checks resolve a path, and the
  file is then opened by its path, so a link put in place between the two is
  not caught. Opens relative to a handle of the checked folder close this.
- **Site permissions in an app's web page.** Every site gets the camera, the
  microphone, the location and clipboard writes that its app declares, with
  no question. A card on the tab must ask for each site.
- **A device after its grant is revoked.** A device that a view holds open,
  or one with no serial number, stays the view's until the client restarts.
- **Model program ports.** `environment.listen` refuses 7283, 11434 and 1234,
  but not a port that `OLLAMA_HOST` or LM Studio's settings name, so an app
  can listen there and get the prompts the platform sends.
- **CSS escapes in the theme lint.** `checkThemeFiles` and `hearthscale pack`
  do not decode CSS escapes, so `u\72l(` passes as a remote source.

## Faults

- **WMI in a fenced command.** `Get-CimInstance` and `tasklist /fi` fail in
  the fence, and also in MXC's container.
- **Kept messages after a full disk.** When a turn fails on a full disk, its
  kept messages wait for the next post or start, and the conversation shows
  no sign of them.
- **A plan on a paired Server.** No app API reads the state of a plan, so an
  app does not learn that the person on the paired computer declined.
- **A render job of a paired Server that comes back.** It is cancelled at
  the next start, not when the Server answers again.
- **Installed models after a Server update.** An installed catalogue model
  keeps its old revision until the person deletes it and pulls it again.
- **Diff after Choose a repository.** The view shows the chosen repository
  only when its tab opens again.
- **Whiteboard parts of a lost write.** When two writers save a board above
  2 MiB at the same time, the parts of the losing write stay in the app
  store, because the store's `set` does not answer the value it replaced.
- **Vulkan job runtimes with no device.** The survey of NeMo-Speech.cpp and
  audio.cpp runs only `--help`, so where `vulkan-1.dll` loads but no Vulkan
  device answers, their Vulkan build stays selected and fails at its first
  job instead of giving way to the CPU build.
- **Stems on audio.cpp's CPU build.** HTDemucs separating a three-minute
  song did not end within six minutes on the CPU build, against ten seconds
  on Vulkan.
- **Staged releases of the Server image.** The release moves the image's
  `latest` tag at once, so a container that pulls takes a staged release
  whatever its share; `rollout.mjs` moves no registry tag.
- **Two faults in `tests/platform/24-accounts`.** About half its runs fail on
  this PC. The sign-in's token leaves the keychain some 35 ms after the
  detach answers, which the test reads too early, and now and then the app
  host ends as an app starts ("Mailer did not start: the app host ended"),
  whose cause is not found.

## Other platforms

- **ARM Linux.** No leg of `release.yml` builds `hearthd` or the Server image
  for ARM Linux, and the engine set pins no linux-arm64 row, although
  llama.cpp, whisper.cpp, sherpa-onnx and NeMo-Speech.cpp publish them.
  stable-diffusion.cpp and audio.cpp do not.
- **Windows on Arm.** No leg of `release.yml` builds the client, `hearthp`
  and `hearthd` for it. The engine set pins only processor rows, although
  llama.cpp, whisper.cpp and NeMo-Speech.cpp publish CUDA builds.
  stable-diffusion.cpp and audio.cpp publish no build for it.

## Foundations

- **Desktop context on Windows and macOS.** The program in front, the
  selected text and typing report as not built. Only typing into a program
  that runs as administrator needs Windows code signing.
- **The native helper on macOS and Linux.** Held hotkeys, programs, devices
  in use or connected, game controllers, media keys and a view's HID and USB
  devices work on Windows only.
- **Remote surfaces.** Only the command line drives a paired computer
  (`hearthscale --on`, `hearthscale cards`). A second desktop, a phone or a
  chat channel cannot.
- **A Beta channel for the standalone Server.** The Server window app and
  `hearthd` update only to the latest release; only the image has a `beta`
  tag.
- **Model files on a managed Server.** Its window on another computer cannot
  import a model file or move the models folder.
- **Updating a managed Server's window app.** Its window on another
  computer shows the update, and only the Server's own computer installs
  it.
- **Native binaries in a package.** A `binaries` manifest field, after the
  Marketplace's verified-source pipeline builds per-target artifacts.
- **The `vm` environment kind.** The manifest names it and nothing runs it.
  It waits on the device tests of the on-device VM study.
- **Paid plans, seats, billing and paid apps.** Planned in
  [`payment/PLAN.md`](payment/PLAN.md).

## Waits on a person's decision

- **How long install reports are kept.** They are kept with no end, and the
  privacy policy names no period.

- **Search over every app's documents.** Whether an app may search what other
  apps put in the shared index, and the consent line for it.
- **A scheduled run that schedules again.** A run can make a new schedule,
  so an every-minute schedule that does so multiplies. Whether a run may make
  schedules is open; the guard belongs to the Schedules app.
- **The data root of 0.1.0.** The platform refuses it, and the window shows
  the reason and Restart until the person moves or deletes the folder.
  Whether the client moves the folder aside and starts clean is open.

## Blocked on something outside the repository

- **Google and Microsoft accounts.** Each needs Hearthscale's own OAuth
  client, which a person registers in Google Cloud and in Microsoft Entra.
  Gmail's scopes add a yearly security assessment.
- **The GitHub connector.** The device flow is written. It needs a
  registered GitHub App with repository, issue and pull-request permissions.
- **Windows code signing.** Nothing signs the installers, the client package
  or the Server bundle. It needs an Azure Trusted Signing account.
- **Signed directory reads.** They need a key whose private half a person
  makes a secret of the api's deployment.
- **The macOS release.** `release.yml` has no Mac leg, and nothing has run on
  a Mac.
- **Linux on a real desktop.** It is checked only under WSL2: Vulkan,
  AppArmor on Ubuntu 24.04, the memory probe's GPU readings and the systemd
  unit of `hearthd service` are not seen.
- **A signed DPA with PostHog.** The privacy policy names PostHog Cloud EU as
  processor, and no Art. 28 GDPR agreement is signed (`posthog.com/dpa`).
- **The controller's identity and the legal notice.** The privacy policy
  names no controller with a postal address, and the site has no legal
  notice. Both wait for the company.
