# Backlog

What is not built, one entry each, in the order to build it: first what is
unsafe or wrong in what ships, then the platforms no release builds, then
the foundations still planned. The last two sections wait on a person's
decision or on a step outside the repository.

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
- **The sandbox helper's folder.** Another user can make
  `C:\ProgramData\hearthscale` first and so stop the fence. The elevated
  setup must make the folder, owned by Administrators.
- **One sandbox account per Windows computer.** All Windows users share
  `hs-sandbox` and its folder grants, so one user's agent reaches another
  user's folders, and any local user can decrypt the account's password.
- **Users and Everyone in a fenced command.** A fenced command reads folders
  that a drive root opens to `Users` (`C:\temp`, a second drive) and writes
  folders that installers open to `Users` or `Everyone`.
- **A drive root that takes no new folder.** Where the person cannot make a
  folder in the root of the temp folder's drive, the fence probe fails and
  the fence reports "Not enforced".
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

- **No shell on a new Windows PC.** Agent commands and an app's `exec` need a
  `bash.exe` from Git for Windows or on PATH, and nothing installs one. Without
  it they fail, and the fence reports "Not enforced".
- **WMI in a fenced command.** `Get-CimInstance` and `tasklist /fi` fail in
  the fence. The setup must give the sandbox group read access to the WMI
  namespaces.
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

- **ARM Linux.** No runtime of the engine set has a linux-arm64 build, and
  no leg of `release.yml` builds `hearthd` or the Server image for ARM
  Linux.
- **Windows on Arm.** No leg of `release.yml` builds the client, `hearthp`
  and `hearthd` for it, and its runtimes run on the processor only.

## Foundations

- **Desktop context on Windows and macOS.** The program in front, the
  selected text and typing report as not built. Typing on Windows needs a
  system-input helper, which needs Windows code signing.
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
- **The approval card of an app's tool.** It shows the tool's raw input and
  names the app twice. A title and a plain summary change what the person
  approves.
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
- **A Windows fence for each process.** A Microsoft-signed minifilter driver,
  or MXC's process container once Git Bash starts in it (microsoft/mxc#1061),
  replaces the shared sandbox account and its folder walk.
- **The macOS release.** `release.yml` has no Mac leg, and nothing has run on
  a Mac.
- **Linux on a real desktop.** It is checked only under WSL2: Vulkan,
  AppArmor on Ubuntu 24.04, the memory probe's GPU readings and the systemd
  unit of `hearthd service` are not seen.
- **Cloud models.** No real OpenAI-compatible API key has been tried.
- **A signed DPA with PostHog.** The privacy policy names PostHog Cloud EU as
  processor, and no Art. 28 GDPR agreement is signed (`posthog.com/dpa`).
- **The controller's identity and the legal notice.** The privacy policy
  names no controller with a postal address, and the site has no legal
  notice. Both wait for the company.
