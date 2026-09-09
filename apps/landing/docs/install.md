---
title: Install
description: How Hearthscale installs, and the versioned Windows package for a machine that cannot run the installer.
section: Start here
order: 10
---

## Windows {#windows}

The Windows download is `Hearthscale-Setup-x64.exe`, the same file at every
version:

[https://github.com/T-R3x3r/hearthscale-releases/releases/latest/download/Hearthscale-Setup-x64.exe](https://github.com/T-R3x3r/hearthscale-releases/releases/latest/download/Hearthscale-Setup-x64.exe)

It downloads the release it installs. On a machine that cannot reach the
release — behind a proxy that blocks it, or offline with the file carried in
by hand — install the package itself, which carries everything:

```
https://github.com/T-R3x3r/hearthscale-releases/releases/download/v<version>/Hearthscale-<version>-x64.exe
```

Replace `<version>` with the version you want, for example `0.1.1`.

## macOS {#macos}

The macOS download is a disk image for Apple silicon, `Hearthscale-arm64.dmg`,
which always carries the current version:

[https://github.com/T-R3x3r/hearthscale-releases/releases/latest/download/Hearthscale-arm64.dmg](https://github.com/T-R3x3r/hearthscale-releases/releases/latest/download/Hearthscale-arm64.dmg)

Open it and drag Hearthscale to Applications. A particular version is under its
own name in the release that published it:

```
https://github.com/T-R3x3r/hearthscale-releases/releases/download/v<version>/Hearthscale-<version>-arm64.dmg
```

The `hearthscale` command lives inside the application, and nothing puts it on
your PATH for you. Link it once, from a terminal:

```
ln -s "/Applications/Hearthscale.app/Contents/Resources/bin/hearthscale" /usr/local/bin/hearthscale
```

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

## Hearthscale Server {#server}

Hearthscale Server is the download for a computer that lends its models and its
compute and runs no client of its own. The Windows download is
`Hearthscale-Server-Setup-x64.exe`, the same file at every version:

[https://github.com/T-R3x3r/hearthscale-releases/releases/latest/download/Hearthscale-Server-Setup-x64.exe](https://github.com/T-R3x3r/hearthscale-releases/releases/latest/download/Hearthscale-Server-Setup-x64.exe)

It downloads the release it installs. The package behind it, for a machine that
cannot reach the release, is:

```
https://github.com/T-R3x3r/hearthscale-releases/releases/download/v<version>/Hearthscale-Server-<version>-x64.exe
```

A new version is installed by running the current installer over the old one.
