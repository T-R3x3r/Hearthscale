---
title: Install Hearthscale
description: Download the desktop app and complete your first setup.
---

Download **Hearthscale** from the [download page](/download) on the computer where you want to work. Choose the desktop app for conversations, files and apps. Choose [Hearthscale Server](/docs/server/start/install) when you only want that computer to run models.

## Install the desktop app

::::steps
:::step

### Choose your download

The download page offers Hearthscale for Windows 10 and 11 and for 64-bit Linux. A platform marked **Coming soon** has no installer to download.
:::
:::step

### Run the installer

On Windows, open the downloaded installer, choose the install folder and choose **Install**. Keep an internet connection available while it downloads the application. Its **Your setup** step then offers the models that fit this computer: download the ones you want, or choose **Skip** when another computer runs Hearthscale Server for you. You can add models later.

The Windows downloads are not signed yet, so Windows does not know who made them. Your browser may say the file is not commonly downloaded: in Edge, choose **Keep** in the download's **…** menu, then **Show more** and **Keep anyway**; in Chrome, choose **Keep**. When you open the installer, a window says "Windows protected your PC": choose **More info**, check that the app is `Hearthscale-Setup-x64.exe`, and choose **Run anyway**. Smart App Control, when it is on, blocks the installer with no way past.

On Linux, Hearthscale is an AppImage. It needs FUSE 2, and its sandbox needs bubblewrap:

```sh
sudo apt install libfuse2t64 bubblewrap   # Ubuntu 24.04 and later
sudo apt install libfuse2 bubblewrap      # Ubuntu 22.04
```

On Ubuntu 23.10 or later, also download `hearthscale.apparmor` from the same release and install it, or Hearthscale and its sandbox cannot start:

```sh
sudo install -m 644 hearthscale.apparmor /etc/apparmor.d/hearthscale
sudo apparmor_parser -r /etc/apparmor.d/hearthscale
```

Then make the AppImage executable and run the file itself, without extracting it:

```sh
chmod +x Hearthscale-x86_64.AppImage
./Hearthscale-x86_64.AppImage
```

:::
:::step

### Complete setup

Open Hearthscale and follow the first-run steps. They introduce Hearthscale and Hearthscale Server, let you sign in so your computers find one another (you can skip this), explain where your data goes, and ask whether to share performance reports. On Windows, **Enable the sandbox** sets up the [fence](/docs/app/settings/permissions#sandbox) after one administrator prompt, which names `srt-win.exe` from an unknown publisher: choose **Yes**. When a model you chose is still downloading, a step shows its progress. **Finish** closes the steps.

The steps read what this computer already has, so a step you have completed shows as done. You can see them again from **Settings → General → Show onboarding**.
:::
:::step

### Install Ash

A fresh Hearthscale has no apps, so the rail on the left of the window is empty and the first tile says "No apps yet". Choose **Marketplace**, there or as the last button on the rail, open **Ash** and choose **Install**. The confirmation lists what Ash may do, and the [Browser](/docs/app/use/browser), which Ash brings along, with a switch to leave it out. Confirm with **Install 2**, or **Install** without the Browser, and Ash's button appears on the rail.
:::
:::step

### Choose a model

Open Ash and click the model's name in the composer's footer, beside **Attach** (**+**). If no model is available, open **Settings → Providers** and follow [Choose a model](/docs/app/extend/models).
:::
::::

## Do I need an account?

You can use local models without signing in to Hearthscale. An account helps your computers find one another when you [connect to another Server](/docs/server/sharing). An external model provider may have its own account requirements.

## Keep Hearthscale up to date

Hearthscale downloads new versions in the background and installs them when you quit, or at once when you choose **Restart**. [Updates](/docs/app/settings#updates) explains each step.

Continue with [your first conversation](/docs/app/start/first-conversation).
