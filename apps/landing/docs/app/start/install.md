---
title: Install Hearthscale
description: Download the desktop app, install it and set it up.
---

Download **Hearthscale** from the [download page](/download) on the computer you work on. Choose the desktop app for conversations, files and apps. Choose [Hearthscale Server](/docs/server/start/install) when you only want that computer to run models.

## Install the desktop app

### Choose your download

The download page has Hearthscale for Windows 10 and 11, for Windows on Arm and for 64-bit Linux. A platform marked **Coming soon** has no installer to download.

### Install on Windows {#run-the-installer}

The Windows downloads are not signed yet, so Windows does not know who made them.

1. Download the installer. Your browser may say that the file is not commonly downloaded. In Edge, open the download's **…** menu, choose **Keep**, then **Show more** and **Keep anyway**. In Chrome, choose **Keep**.
2. Open the installer. A window says "Windows protected your PC". Choose **More info**, check that the app is `Hearthscale-Setup-x64.exe`, and choose **Run anyway**.
3. Choose the install folder and choose **Install**. The installer downloads Hearthscale, so stay connected to the internet.
4. The **Your setup** step lists the models that fit this computer. Select the ones you want and choose **Download**. Choose **Skip** when another computer runs Hearthscale Server for you. You can add models later.

If Smart App Control is on, it blocks the installer, and there is no way past it.

The [releases page](https://github.com/T-R3x3r/hearthscale-releases/releases/latest) also has `Hearthscale-<version>-x64.exe`, the package the installer downloads. Run it to install Hearthscale when the installer cannot download it. Hearthscale still needs the internet afterwards to download runtimes and models. Windows shows it the same way: choose **More info**, check that the app is `Hearthscale-<version>-x64.exe`, and choose **Run anyway**.

### Install on Windows on Arm {#windows-on-arm}

Hearthscale for Windows on Arm is an early build. Models run on the processor. Image, music and video are off, because those runtimes have no build for Arm.

Download `Hearthscale-Setup-arm64.exe` and follow the same steps as on Windows.

### Install on Linux

On Ubuntu, Debian and other systems with `apt`, download the Debian package and install it:

```sh
sudo apt install ./Hearthscale-x86_64.deb
```

The package also installs bubblewrap and the AppArmor profile the sandbox needs, and adds the `hearthscale` and `hearthd` commands. To remove it, run `sudo apt remove hearthscale`. Your conversations, apps, settings and models stay.

On other systems, or to keep Hearthscale in one file, use the AppImage. It needs FUSE 2, and the sandbox needs bubblewrap:

```sh
sudo apt install libfuse2t64 bubblewrap   # Ubuntu 24.04 and later
sudo apt install libfuse2 bubblewrap      # Ubuntu 22.04
```

On Ubuntu 23.10 or later, also download `hearthscale.apparmor` from the same release and install it. Without it, Hearthscale still opens, but with the sandbox of its own windows off and with no message. On Ubuntu 24.04 commands and apps then run with no sandbox too, and **Settings → Permissions** says **Not enforced**.

```sh
sudo install -m 644 hearthscale.apparmor /etc/apparmor.d/hearthscale
sudo apparmor_parser -r /etc/apparmor.d/hearthscale
```

Make the AppImage executable and run the file itself. Do not extract it.

```sh
chmod +x Hearthscale-x86_64.AppImage
./Hearthscale-x86_64.AppImage
```

### Install a new version over the current one {#install-over}

Hearthscale [updates itself](#keep-hearthscale-up-to-date). To install a version by hand, quit Hearthscale first. On Windows, run the new installer or package. On Linux, run `sudo apt install` with the new Debian package, or replace the AppImage with the new file. Your conversations, apps, settings and models stay.

On a Windows computer where an earlier version set up the sandbox, Windows asks once for administrator rights to remove the sandbox. If you choose **No**, the next install asks again.

## Set up Hearthscale

::::steps
:::step

### Complete setup

Open Hearthscale and follow the first-run steps. They introduce Hearthscale and Hearthscale Server, offer an optional sign-in so your computers can find one another, and explain where your data goes. One step shows the **Share usage data** switch, which is on. Turn it off there if you don't want to [share usage data](/docs/app/settings/privacy#share-reports).

If a model you chose is still downloading, a step shows its progress. **Finish** closes the steps.

Setup checks this computer's current state and marks completed steps as done. To see the steps again, choose **Show** beside **Show onboarding** in **Settings → General**.
:::
:::step

### Install Ash

A new Hearthscale has no apps. The rail on the left of the window is empty, and the first tile says "No apps yet".

Choose **Marketplace** in that tile, or the last button on the rail. Open **Ash** and choose **Install**. The confirmation lists what Ash may do. It also lists the [Browser](/docs/app/use/browser), which is included with Ash. Switch it off if you don't want to install it. Choose **Install 2**, or **Install** without the Browser. Ash's button appears on the rail.
:::
:::step

### Choose a model

Open Ash and click the model's name at the bottom right of the composer. If no model is available, open **Settings → Providers** and follow [Choose a model](/docs/app/extend/models).
:::
::::

## Do I need an account?

You can use local models without signing in to Hearthscale. With an account, [your computers can use one another's models](/docs/app/start/account) without any setup. An external model provider may need its own account.

## Keep Hearthscale up to date

Hearthscale downloads new versions in the background. It installs them when you quit, or immediately when you choose **Restart**. The Debian package installs only when you choose **Restart**, and Linux asks for your password. [Updates](/docs/app/settings#updates) explains each step.

Next: [your first conversation](/docs/app/start/first-conversation).
