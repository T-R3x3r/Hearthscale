# Backlog

What is not built, one entry each, in the order to build it: first what a
person chose to build next, then what is unsafe or wrong in what ships, then
the platforms no release builds, then the foundations still planned. The
last two sections wait on a person's decision or on a step outside the
repository.

## Next

- **Recommendations from the Servers' reports.** The ranking reads admin data
  and canirun.ai. It does not read the performance reports the Servers send.
- **Usual parts of the other families.** The api's data names no usual file for
  SeFi-Image and Qwen-Image-Layered, or for the VAE of Stable Diffusion 3 and
  PixArt, whose upstream docs name a gated file or one VAE per release. A person
  names a repository for these, and an admin can add the files.
- **Windows on Arm past the beta.** Image, music, video, separation,
  upscaling and diarization are off, for stable-diffusion.cpp, audio.cpp and
  NeMo-Speech.cpp publish no processor build for it. Models run on the processor,
  for nobody has tried its graphics cards, and no headless
  archive exists for it. Nobody has run it on a person's Arm computer, only on
  GitHub's runner.
- **Suites side by side.** `hearthd`, the platform, the Server window and the
  suites have port 7283 compiled in, and every run shares one keychain entry, so
  two suites cannot run at once on one computer. A test-only port and a keychain
  name per run would let the suites that load no model run side by side.

## Safety

- **The removal of the old sandbox.** The installer takes the sandbox of earlier
  versions off a computer with the old `srt-win.exe`. `tools/release/old-sandbox.mjs`
  and `removeOldSandbox` go once no one runs such a version.

- **An AppImage with no profile on Ubuntu.** electron-builder's launcher adds
  `--no-sandbox` where `unshare -Ur` fails, on Ubuntu 24.04 and 26.04, so the
  client's windows run with no sandbox. On Ubuntu 24.04 commands and apps then run
  with no fence too. Nothing in the client says so or names `hearthscale.apparmor`.

- **Commands with no fence.** Where no fence is enforced (Windows before 11
  24H2 with the August 2026 update, Linux without bubblewrap or Landlock), a command
  or a `python` call runs with the person's own access, and Auto refuses what a
  Supervised card can allow. One check below Bypass all permissions must hold
  the floor.

## Faults

- **A side button just after a text read.** On Windows, the helper does not
  hear the first press of a watched mouse side button within a few seconds
  of reading the text around the cursor through UI Automation; a press
  8 seconds later is heard. The cause is not found. The mouse case of
  `34-helper-input` fails when the whole file runs, after its text cases.
- **A larger window on a short card.** With another program holding about
  2 GB of a 10 GB card, a floor of 32,768 tokens put 1.2 GB of Qwen 3.5 9B
  in system memory and answered at 1.6 tokens a second, while 0.5 GB at
  13,080 tokens answered at 73.7. The cause is not found, perhaps the driver
  paging graphics memory: both loads held about 180 MiB more on the card
  than planned (6,720 against 6,530 MiB; 6,824 against 6,647). The floor
  stays at 4,096.
- **Memory growth borrowed per pixel.** A media model measured at one size
  alone grows past it as the build's other models grow per pixel. An H3
  network makes a quarter of their tokens per pixel, so the plan of a large
  MiniMax-H3-Image or P-H3-Image picture runs far over its need (88.8 GB
  planned for 2880 x 2880, 12 GB held) and is refused until a second size
  of the model is measured.
- **WMI in a fenced command.** `Get-CimInstance` and `tasklist /fi` fail in
  a Windows container.
- **Git in a read-only folder on Windows.** A container refuses a read-only
  folder as a current directory, and `git status` and `git diff` enter their
  work tree, so an agent's fail there with "must be run in a work tree".
- **Python's `asyncio` on Windows.** In a container `socket.socketpair()` never
  connects, so `asyncio.run` and `asyncio.create_subprocess_exec` hang, and with
  them async HTTP clients, Playwright and Jupyter kernels, until a Windows update
  fixes microsoft/mxc#1261. MXC 1.0.1 refuses the issue's way around it, an
  egress rule for 127.0.0.1, beside the fence's proxy: "runtimeConfig.networkProxy
  requires network.egress.default='deny' with no direct allow or deny rules".
- **A listener in a Windows container.** A socket bound on 127.0.0.1 fails with
  "[WinError 10013] An attempt was made to access a socket in a way forbidden by
  its access permissions", so a command starts no local web server.
- **A drive's root in a Windows container.** `shutil.disk_usage('C:\\')` fails
  with "PermissionError: [WinError 5] Access is denied" (microsoft/mxc#1461).
- **`mkdir -p` in a fenced command.** In a Windows container, `mkdir -p` with
  an absolute path fails on an existing ancestor folder that the container
  cannot read.
- **`convert`, `zip` and `7z` in a fenced command.** On Windows, `convert`
  resolves to System32's `convert.exe`, and `zip` and `7z` are missing.
- **`bash` from Python in a fenced command.** On Windows,
  `subprocess.run(['bash', …])` starts System32's `bash.exe`, which Windows
  finds before the PATH, and WSL refuses it with `Bash/E_ACCESSDENIED`.
- **Vulkan job runtimes with no device.** The survey of NeMo-Speech.cpp and
  audio.cpp runs only `--help`, so where `vulkan-1.dll` loads but no Vulkan
  device answers, their Vulkan build stays selected and fails at its first
  job instead of giving way to the CPU build.
- **A dictation behind a batch job.** The transcriptions of a resident engine
  run one at a time, so a person's job on a model waits behind a long batch job
  that runs on the same lane.
- **A burst of sound on a NeMo-Speech model.** A stream fed much faster than
  speech ended the engine on a graphics card, and on the processor after it. Sound
  from a capture comes at the pace of speech, and a stream heard again at ten
  times that.
- **Streams at once on a NeMo-Speech model.** Two on Nemotron EN give each only
  the first word and no error, and four across two engines stop one with a
  `GGML_ASSERT`.
- **A language an English model cannot hear.** Nemotron EN takes `de` with no
  refusal and writes wrong text, for `english_only` reads only whisper.cpp.
- **A spare key held across the secure desktop.** A hotkey of one key the hook
  keeps from programs hears no key-up there, so it stays down until its next
  press, or until an app ends what the press began.
- **Whisper on the graphics card.** whisper.cpp runs on the CPU with no thread
  count, 15 s for a clip of 3 s on an RTX 3080.
- **The name of an imported model.** A local GGUF takes `general.name`, so a
  fine-tuned model can read "Merged".
- **`models install --yes` with one file.** The command refuses a repository
  that holds one runnable file and asks for `--file`.
- **Docs pictures with old words.** `cli-status.png`, `cli-dashboard.png`,
  `cli-access.png`, `dev-enable-card.jpg`, `dev-connector-card.jpg` and
  `server-remote-rung-light.jpg` still show words the product has changed.
- **The memory plan of a model never measured.** It counts only the main
  weights and the program, so the 34 GiB of files of LTX-2.5 read as 8 GB.
- **A job just above three quarters of the card.** A job measured there runs
  on the processor even where it would fit on the card.
- **A chat model alternates two calls.** A model that sends two calls by
  turns, A, B, A, B, is neither refused nor stopped, as a call repeated three
  times in a row is.
- **Tiles beside another model.** stable-diffusion.cpp exits with code 1 when
  it draws in tiles while another model holds the graphics card.
- **Max on a template that takes any effort word.** A chat template that
  writes any `reasoning_effort` word into the prompt, as gpt-oss's does, shows
  Max as a level the model was trained at.
- **Pictures that `read` shows.** A picture goes to a vision model at its full
  size and without its EXIF rotation.
- **Page ranges of one document.** `read` extracts the whole document again
  for each page range it reads.
- **Reasoning of earlier turns.** The harness sends back the reasoning of the
  open turn only, so a template that keeps earlier reasoning, as Gemma 4's does
  with `preserve_thinking`, renders earlier replies otherwise at each turn, and
  the runtime reads them again. A card fact that says whether the template
  keeps it would let the harness send it there.
- **Side requests on a conversation's model.** A title or a step check on the
  conversation's own model clears its slot, for llama.cpp's
  `--cache-idle-slots` saves and clears idle slots at each new task, so the
  next request reads all but the shared head again.
- **A regain in the middle of a turn.** A model loaded at a short window beside
  another, often the describer of scanned pages, is loaded again at its full
  window as soon as memory comes free, also while a turn runs, and its cache
  goes with it. A regain only while the model serves no request keeps it.
- **Reminders sent as user messages.** "Call finish now with your result.", the
  request to go on after a reply cut in its reasoning and the pictures of tool
  results reach the model as user messages. Qwen3.5's template takes these as
  a new question, so the turn's earlier replies lose their reasoning and are
  read again.
- **A reply that reports a change no call made.** A reply that says a note was
  updated or a mail saved, when no call of the turn made the change or the call
  failed, gets no reminder, as a reply that announces a step does.
- **Removing an attached folder.** No screen removes a folder attached to a
  conversation, also one that **Search in** attached read-only.
- **Get more models on another Server.** In every model picker, **Get more
  models** opens the Server window of this computer, with no choice of a
  paired Server.
- **A surface command from a conversation no window shows.** A command such
  as `click` from a helper's conversation waits for a window until the call
  times out, 630 s for the Browser's tools, where a refusal would answer at
  once. The surface docs promise that wait, so a refusal waits for a
  decision.
- **The hardware match of the Model performance page.** A report is left out
  when its processor, memory and largest graphics device equal the last
  Server start of an excluded device, so a person with the same hardware is
  left out too, and an excluded device whose hardware changed is counted. The
  match could add threads and `os_version`, take every hardware set a device
  started with, and break ties.
- **Excluded devices past the newest 500.** The Devices page lists the 500
  devices seen last, so an excluded device beyond them is not listed and
  cannot be included again from the page.
- **The machine id on Linux without systemd.** The desktop and the Server
  read only `/etc/machine-id`, so a system that keeps the id only in
  `/var/lib/dbus/machine-id` sends no device id.
- **Device id patterns in the api.** `DEVICE_ID` and `USAGE_ID` in
  `apps/api/src/dashboard/scope.ts` repeat the patterns of the contract
  instead of importing them.

## Foundations

- **MachineGuid without reg.exe.** The desktop reads Windows's machine id by
  running `reg.exe`; the Server reads it with `RegGetValueW`. A shipped
  native read in the client would spare the process.

- **PDF files on the web.** The Browser's `read_pages` and `extract` read
  HTML and text only, so a PDF reaches an agent only as a download.
- **More formats in the index.** The index reads PDF, Word, Excel, PowerPoint,
  OpenDocument spreadsheets and plain text. HTML, e-mail (`.eml`, mbox), ODT,
  ODP, EPUB and RTF files are found by their names only.
- **The platform without its index.** `hearthp` does not start when
  `files.db` of another format cannot be deleted, such as while a backup
  program holds it open, or when `places.json` does not parse.
- **Browser profiles in a folder place on Linux.** A place of the home folder
  walks `~/snap/chromium/common/chromium` and the profiles of other Snap
  browsers, which hold no hidden name.
- **The size of a document's text in `hearthp`.** The pages the child reads
  reach the daemon as one JSON answer of up to 2 GiB, which it holds whole
  while it parses it, for two documents at once.
- **Lines of a PDF page.** The PDF reader puts the words of a page on one line,
  so a passage of a PDF names its page but no lines within it.
- **A watch of the device on Linux.** A watch there takes one handle for each
  folder, so the device has none, and the walk every 30 minutes keeps it
  current.
- **Scans stored as fax, JBIG2 or raw pixels.** A PDF page with no text gives a
  vision model its picture only where the picture is a JPEG; one stored as
  CCITT fax, JBIG2, JPEG 2000 or raw pixels is listed as not read.
- **Desktop context on macOS, and the selected text on Windows.** On macOS,
  the program in front, the selected text and typing report as not built; on
  Windows, the selected text. Typing into a program that runs as administrator
  needs Windows code signing.
- **The native helper on macOS, and the rest of it on Linux.** Held hotkeys, keys
  alone, programs, devices in use or connected, game controllers, media keys and a
  view's HID and USB devices work on Windows only. Linux has hotkeys, the keys, the
  microphone in use and, on X11, the program in front; connected devices, game
  controllers, media keys, the sound of one program and a camera in use wait there.
- **Text on Linux.** A paste brings back text, HTML, RTF and an image, so copied files
  are lost, and the text enters a clipboard manager's history. On Wayland, in a GTK program,
  selected text stays beside the new text, for taking PRIMARY clears the selection and
  terminals read PRIMARY. The helper holding both selections itself, with every format,
  closes the first; the second needs to know a terminal from another program on Wayland.
  On X11 and on GNOME, Electron's read of a clipboard whose program never answers does
  not return, and the client waits with it; a read in the helper with a time limit
  closes it.
- **The person's own browser.** An agent drives only the Browser app's web view,
  whose profile is signed in nowhere, so Google answers its searches with a bot
  check. An extension for Chrome and Edge that connects to the platform would let
  Ash and any app with the right `uses` drive tabs of the person's own browser,
  with its sign-ins and under the same site consent, beside the Browser app.
- **Remote surfaces.** Only the command line drives a paired computer
  (`hearthscale --on`, `hearthscale cards`). A second desktop, a phone or a
  chat channel cannot.
- **Paid plans, seats, billing and paid apps.** Planned in
  [`payment/PLAN.md`](payment/PLAN.md).
- **An air-gapped install kit.** The installers, models and apps come from the
  internet. One kit for a company network with no internet connection carries
  all three and the licence, and the company runs the directory and the relay.
- **Word and Excel as PDF.** Turning a document into a PDF needs LibreOffice,
  which does not ship, so an agent cannot hand back a Word document or a
  workbook as a PDF.
- **A judge in the benchmark.** The benchmark grades with code only, so the
  quality of a letter, a summary or a research report is not scored.
- **Faster builds on Linux.** `engine-set.json` marks only the Windows CUDA
  builds `upgrade`. On Linux x64, NeMo-Speech.cpp stays on its Vulkan build
  beside a CUDA build nobody has measured there, and the engine set has no
  Linux CUDA row of stable-diffusion.cpp or audio.cpp.

## Waits on a person's decision

- **How long install reports are kept.** They are kept with no end, and the
  privacy policy names no period.
- **The weekly rows of `model_performance`.** Migration 0032 renamed `week`
  to `day`, so the rows of weekly reports from before 0.4.1 stand under
  their Monday as if they covered one day. Deleting them needs the owner's
  word.

## Blocked on something outside the repository

- **ComfyUI-GGUF files of MiniMax-H3-Image.** stable-diffusion.cpp loads them
  once it reads the original tensor shapes ComfyUI-GGUF records, the change on
  the `gguf-comfy-orig-shape` branch of T-R3x3r/stable-diffusion.cpp, which
  waits for upstream to merge it.
- **stable-diffusion.cpp on Linux.** Its releases from `master-1044` on are
  built on Ubuntu 26.04 and need glibc 2.43, so they do not load on Ubuntu 24.04,
  on the Server image or on most Linux computers. `engine-set.json` pins Linux
  at `master-1043-3be2378`, while Windows and macOS take the newest. The Runtime
  page still lists the newer Linux builds.
- **Google and Microsoft accounts.** Each needs Hearthscale's own OAuth
  client, which a person registers in Google Cloud and in Microsoft Entra.
  Gmail's scopes add a yearly security assessment.
- **The GitHub connector.** The device flow is written. It needs a
  registered GitHub App with repository, issue and pull-request permissions.
- **Windows code signing.** Nothing signs the installers, the client package
  or the Server bundle. It needs an Azure Trusted Signing account.
- **The macOS release.** `release.yml` has no Mac leg, nothing has run on a
  Mac, and no Python ships for it. Its fence moves to MXC's Seatbelt backend as it ships, and
  `fence/src/macos.rs` and `seatbelt.rs` go, so every system has one sandbox.
- **Linux on a real desktop.** It is checked under WSL2 and on server images
  of Ubuntu 24.04 and Debian 13: Vulkan, a desktop session, the memory probe's
  GPU readings and the systemd unit of `hearthd service` are not seen.
- **A signed DPA with PostHog.** The privacy policy names PostHog Cloud EU as
  processor, and no Art. 28 GDPR agreement is signed (`posthog.com/dpa`).
- **The controller's identity and the legal notice.** The privacy policy
  names no controller with a postal address, and the site has no legal
  notice. Both wait for the company.
- **cryptography on Windows on Arm.** The Python of Windows on Arm holds
  cryptography 46.0.3, the last release with a wheel for it, and takes no later
  fix until one ships.
