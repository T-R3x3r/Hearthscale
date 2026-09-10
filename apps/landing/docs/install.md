---
title: Install
description: Installing Hearthscale on Windows, macOS and Linux, the first run and its steps, where everything is written, and how to uninstall.
section: Start here
order: 10
---

One download per platform, and it carries everything: the client, the
platform, the engine that runs the models, and the dashboard that manages
them. Nothing is fetched from a second place, and nothing else has to be
installed first except the three Linux programs named below.

## Windows {#windows}

The Windows download is `Hearthscale-Setup-x64.exe`, the same file at every
version:

[https://github.com/T-R3x3r/hearthscale-releases/releases/latest/download/Hearthscale-Setup-x64.exe](https://github.com/T-R3x3r/hearthscale-releases/releases/latest/download/Hearthscale-Setup-x64.exe)

It downloads the release it installs. About a second after you start it a
Hearthscale window opens on the program folder, `%LOCALAPPDATA%\Programs\Hearthscale`
unless you choose another with **Browse…**. Your models, conversations and
settings stay in `%LOCALAPPDATA%\Hearthscale` whichever folder you pick. Both
are per-user: nothing is written under `Program Files`, and the install asks
for no administrator rights.

**Install** starts the list. Each download is a row with its size, a mark and
a percentage: the package first — the client, Hearthscale Server and the
llama.cpp engine — checked against the checksum the release publishes and
installed behind the window, then every archive of the engine build your
graphics card takes, such as the CUDA build of llama.cpp and its runtime on an
NVIDIA machine, which the installed Server fetches into your data folder. A
damaged package is refused by name and nothing is installed. A download that
is cut off names what happened and offers **Retry**.

**Next** opens once the list is done, on the model the installer picked for
this computer's graphics memory: its name, the Hugging Face repository it comes
from, and its download, which began as soon as the Server started. **Skip for
now** cancels it; the Models page offers it again. The cards after it introduce
the product while the model comes down, and the last one's **Open Hearthscale**
starts the client once the model is here or skipped, and closes the installer
when the client's first window is up.

On a machine that cannot reach the release — behind a proxy that blocks it, or
offline with the file carried in by hand — install the package itself, which
carries everything:

```
https://github.com/T-R3x3r/hearthscale-releases/releases/download/v<version>/Hearthscale-<version>-x64.exe
```

Replace `<version>` with the version you want, for example `0.1.1`.

The installer puts the `hearthscale` command on your account's `Path` and
broadcasts the change, so the next shell you open resolves it. A shell that was
already open when you installed does not — that is how Windows hands an
environment to a process, and opening a new shell is the whole of the fix.

A new version is not installed by hand: the client checks for one, downloads it
and installs it when you press the buttons. See
[Updates](/docs/settings/#updates).

### Uninstalling {#windows-uninstall}

Uninstall from Windows Settings, under Installed apps, or run
`Uninstall Hearthscale.exe` in the program folder. Its first page is headed
**Your data stays on this computer.** and says:

> Uninstalling removes Hearthscale's program files. It does not touch your
> sessions, apps, grants, models or settings, which stay in:
>
> `%LOCALAPPDATA%\Hearthscale`
>
> Delete that folder by hand if you want them gone.

**Cancel** on that page stops the uninstall and leaves everything where it is.
What **Next** removes is the program folder and the `Path` entry it added.

## macOS {#macos}

The macOS download is a disk image for Apple silicon, `Hearthscale-arm64.dmg`,
which always carries the current version:

[https://github.com/T-R3x3r/hearthscale-releases/releases/latest/download/Hearthscale-arm64.dmg](https://github.com/T-R3x3r/hearthscale-releases/releases/latest/download/Hearthscale-arm64.dmg)

Open it and drag Hearthscale to Applications. A particular version is under its
own name in the release that published it:

```
https://github.com/T-R3x3r/hearthscale-releases/releases/download/v<version>/Hearthscale-<version>-arm64.dmg
```

There is no installer window on macOS, so the whole of the first run happens
inside the client.

The `hearthscale` command lives inside the application, and nothing puts it on
your PATH for you. Link it once, from a terminal:

```
ln -s "/Applications/Hearthscale.app/Contents/Resources/bin/hearthscale" /usr/local/bin/hearthscale
```

### Uninstalling {#macos-uninstall}

Drag Hearthscale from Applications to the bin, and remove the link if you made
one:

```
rm /usr/local/bin/hearthscale
```

Your sessions, apps, grants, models and settings stay in
`~/Library/Application Support/Hearthscale`. Delete that folder by hand if you
want them gone.

## Linux {#linux}

The Linux download is an AppImage for x86-64, `Hearthscale-x86_64.AppImage`,
which always carries the current version:

[https://github.com/T-R3x3r/hearthscale-releases/releases/latest/download/Hearthscale-x86_64.AppImage](https://github.com/T-R3x3r/hearthscale-releases/releases/latest/download/Hearthscale-x86_64.AppImage)

A particular version is under its own name in the release that published it:

```
https://github.com/T-R3x3r/hearthscale-releases/releases/download/v<version>/Hearthscale-<version>-x86_64.AppImage
```

The file is the whole program; nothing is installed. Make it executable and run
it:

```
chmod +x Hearthscale-x86_64.AppImage
./Hearthscale-x86_64.AppImage
```

**Run the AppImage; do not extract it.** Hearthscale updates itself by
replacing the file you ran, so a copy unpacked with `--appimage-extract` has no
updater and says so.

Two things a fresh desktop needs before the first run.

**FUSE.** An AppImage is a mounted image, and Ubuntu has not carried the
library since 22.04. Without it the file exits with
`dlopen(): error loading libfuse.so.2`:

```
sudo apt install libfuse2t64      # Ubuntu 24.04 and later
sudo apt install libfuse2         # Ubuntu 22.04
```

**The AppArmor profile.** Ubuntu 23.10 and later refuse unprivileged user
namespaces, which both the window and the command sandbox open. The profile is
published with every release:

```
curl -LO https://github.com/T-R3x3r/hearthscale-releases/releases/latest/download/hearthscale.apparmor
sudo install -m 644 hearthscale.apparmor /etc/apparmor.d/hearthscale
sudo apparmor_parser -r /etc/apparmor.d/hearthscale
```

The profile matches the file under its shipped name, wherever you keep it. It
grants user namespaces and nothing else.

The command sandbox also uses three programs that are not ours to ship:

```
sudo apt install bubblewrap socat ripgrep
```

Hearthscale writes no menu entry and no icon: that is `appimaged`'s work, or
AppImageLauncher's, and either one picks the file up once it is in a folder it
watches.

**No line here puts `hearthscale` on your PATH.** The command lives inside the
AppImage, which mounts itself under a fresh path for the length of one run and
is readable only by the user who started it, so there is nothing stable to link
to. See [Troubleshooting](/docs/troubleshooting/#command).

### Uninstalling {#linux-uninstall}

Delete the AppImage. That is the program gone.

Two things you put there yourself stay until you remove them: the AppArmor
profile at `/etc/apparmor.d/hearthscale`, and your sessions, apps, grants,
models and settings in `~/.local/share/hearthscale`.

## The first run {#first-run}

The first window opens a card in the middle of the screen, over the product
rather than instead of it: a title, one line under it, the control that step is
about, and a foot carrying **Back**, a dot per card, and **Next** — **Done** on
the last one. The mark at the top right closes it, and so do Escape and a click
outside the card. **Done** on the last card is what records that you have seen
it; close it earlier and it opens again next time.

Every card reads what this computer already has, so a step you have done shows
as done and the button on to the next one reads **Next** instead of **Skip**.
That is also why every one of them can be done later, in the place it normally
lives, instead of here.

On Windows the installer draws the first cards, before the client exists: the
program folder, the download list, the model and the product's introduction,
as the [Windows](#windows) section describes. Then the client opens on:

- **Command sandbox** — Windows only. States what the
  [sandbox](/docs/permissions/#sandbox) is enforcing and offers the one
  elevated step where it has not been set up, and says that what runs without
  asking starts at Manual and is changed in the composer's picker.
- **Account** — **Create an account**, under one sentence: an account makes it
  easy to set up remote compute on another computer. Skipping is silent, and
  nothing local needs one. See [Account](/docs/account/).
- **Models** — the set of curated models this computer takes and what it comes
  to, with what is already here marked **On this computer** and **Download**
  beside what is not.
- **Install Ash** — one press installs Ash from the
  [Marketplace](/docs/marketplace/), with whatever comes with it listed under
  **Installs with it**, and the step ends on Ash's own
  [enable card](/docs/apps/#enable).

macOS and Linux have no installer window and no sandbox step: there is nothing
to set up on those platforms, so the step is absent rather than present and
refusing.

**Show onboarding** on the General settings page runs the whole flow again; see
[Settings](/docs/settings/#onboarding). An app can carry cards of its own, drawn
in the same window; see [Apps](/docs/apps/#introduction).

## Where everything is written {#data}

Two places on every platform: the program, and one data folder the program
never lives inside.

|         | The program                           | Your data                                   |
| ------- | ------------------------------------- | ------------------------------------------- |
| Windows | `%LOCALAPPDATA%\Programs\Hearthscale` | `%LOCALAPPDATA%\Hearthscale`                |
| macOS   | `/Applications/Hearthscale.app`       | `~/Library/Application Support/Hearthscale` |
| Linux   | the AppImage, wherever you keep it    | `~/.local/share/hearthscale`                |

On Linux the data folder follows `XDG_DATA_HOME` where you have set one, and
falls back to `~/.local/share`.

One Hearthscale folder is shared by every program of the family, and it has
four children:

- `platform` — your conversations, the apps you installed and their data, your
  grants and permission levels, your projects, your schedules, and the log.
- `inference` — the model library, the engine settings and the engine's own
  log.
- `desktop` — the client's own window state.
- `shared` — what the client and the Hearthscale Server window both read:
  appearance, themes and plugins.

**No key is in any of them.** The install's own token, the credentials you
signed connectors in with, and the key of any cloud provider you added go to
your operating system's keychain, never to a file.

## Hearthscale Server {#server}

Hearthscale Server is the download for a computer that lends its models and its
compute and runs no client of its own. The Windows download is
`Hearthscale-Server-Setup-x64.exe`, the same file at every version:

[https://github.com/T-R3x3r/hearthscale-releases/releases/latest/download/Hearthscale-Server-Setup-x64.exe](https://github.com/T-R3x3r/hearthscale-releases/releases/latest/download/Hearthscale-Server-Setup-x64.exe)

It downloads the release it installs, in the same window the client's installer
draws and over the same cards: the program folder, `%LOCALAPPDATA%\Hearthscale Server`
unless you choose another, with the models and settings staying in
`%LOCALAPPDATA%\Hearthscale\inference`; the download list; the model picked for
this computer; and one card of its own, saying that this computer lends its
models and its compute, reachable only by a device approved in the window this
download installs.

The package behind it, for a machine that cannot reach the release, is:

```
https://github.com/T-R3x3r/hearthscale-releases/releases/download/v<version>/Hearthscale-Server-<version>-x64.exe
```

A new version is installed by running the current installer over the old one.
Hearthscale Server carries no updater of its own.

On macOS it is a disk image and on Linux an AppImage, neither of which has an
installer window. See [Server](/docs/server/) for what the machine lends, the
dashboard, and how another computer is approved.
