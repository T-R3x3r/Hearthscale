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
- **Models without a catalogue.** `catalog.json` and the fixed offer at install
  go. An api route takes a computer's memory, graphics memory and graphics card
  and the kind of model, with no account and no id, and answers ranked Hugging
  Face downloads with their revisions, from data the admin page changes and
  later from the Servers' performance reports. The installer and an app ask it
  for the best model for this person, and manual install stays. Where the api
  does not answer, the Server says so and offers its search. The privacy policy
  names the request. An installed model then takes a new revision the same way.
- **The approval card of an app's tool.** It shows the tool's raw input and
  repeats the app's name. The utility model writes one plain sentence over the
  raw input, which stays one press away, and the card does not wait for it.
- **Cloud models.** No real API key has been tried. The first test uses an
  Anthropic key through its OpenAI-compatible endpoint, which refuses some
  sampling fields.
- **A Debian package.** A `.deb` of the client that installs its AppArmor
  profile, `slirp4netns` and `iptables`. Ubuntu 24.04 refuses every sandbox
  without the profile.
- **Windows on Arm.** No leg of `release.yml` builds the client, `hearthp` and
  `hearthd` for it. An early build follows MXC, with Image and Music off:
  stable-diffusion.cpp and audio.cpp publish no build for it, and nobody can
  try its graphics cards yet.

## Safety

- **Commands with no fence.** Where no fence is enforced (Windows before the
  sandbox setup, Linux without bubblewrap, Landlock or `busctl`), a command
  runs with the person's own access, and Auto refuses what a Supervised card
  can allow. One check below Bypass all permissions must hold the floor.

## Faults

- **WMI in a fenced command.** `Get-CimInstance` and `tasklist /fi` fail in
  the fence, and also in MXC's container.
- **Vulkan job runtimes with no device.** The survey of NeMo-Speech.cpp and
  audio.cpp runs only `--help`, so where `vulkan-1.dll` loads but no Vulkan
  device answers, their Vulkan build stays selected and fails at its first
  job instead of giving way to the CPU build.
- **Two faults in `tests/platform/24-accounts`.** About half its runs fail on
  this PC. The sign-in's token leaves the keychain some 35 ms after the
  detach answers, which the test reads too early, and now and then the app
  host ends as an app starts ("Mailer did not start: the app host ended"),
  whose cause is not found.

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
- **Paid plans, seats, billing and paid apps.** Planned in
  [`payment/PLAN.md`](payment/PLAN.md).

## Waits on a person's decision

- **How long install reports are kept.** They are kept with no end, and the
  privacy policy names no period.

## Blocked on something outside the repository

- **Google and Microsoft accounts.** Each needs Hearthscale's own OAuth
  client, which a person registers in Google Cloud and in Microsoft Entra.
  Gmail's scopes add a yearly security assessment.
- **The GitHub connector.** The device flow is written. It needs a
  registered GitHub App with repository, issue and pull-request permissions.
- **Windows code signing.** Nothing signs the installers, the client package
  or the Server bundle. It needs an Azure Trusted Signing account.
- **The macOS release.** `release.yml` has no Mac leg, and nothing has run on
  a Mac.
- **Linux on a real desktop.** It is checked under WSL2 and on server images
  of Ubuntu 24.04 and Debian 13: Vulkan, a desktop session, the memory probe's
  GPU readings and the systemd unit of `hearthd service` are not seen.
- **A signed DPA with PostHog.** The privacy policy names PostHog Cloud EU as
  processor, and no Art. 28 GDPR agreement is signed (`posthog.com/dpa`).
- **The controller's identity and the legal notice.** The privacy policy
  names no controller with a postal address, and the site has no legal
  notice. Both wait for the company.
