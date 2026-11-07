---
title: Install Hearthscale Server
description: Open Server from the desktop app, install it as a standalone app, or run it on a computer with no screen.
---

Install Server on the computer that runs the models. It needs free disk space for the downloads and enough memory for the models you choose. The first time it starts, it downloads a build of each runtime this computer can run, so it needs a network connection the first time.

::::tabs
:::tab{title="With the desktop app"}
The desktop app includes Server. To open the Server window, click the system button near the bottom of the rail and choose **Server**.

If **Settings → General → Start Server automatically** is on, Hearthscale starts the Server for you. If it is off, the window opens with the Server stopped. Choose **Start Server** at the bottom left to start it.

On [Windows on Arm](/docs/app/start/install#windows-on-arm), models run on the processor, and image, music and video are off.
:::
:::tab{title="Standalone"}
On the [download page](/download), under **Download Hearthscale Server**, choose the download for your system. On Windows, run the installer and open Server. The menu of the download holds the installer for Windows on Arm.

On Ubuntu, Debian and other systems with `apt`, install the Debian package:

```sh
sudo apt install ./Hearthscale-Server-x86_64.deb
```

On other Linux systems, choose the AppImage from the menu of the download. Like [Hearthscale](/docs/app/start/install#install-on-linux), it needs FUSE 2. Make it executable and run it.

When you close the window, Server keeps running in the system tray.
:::
:::tab{title="With no screen"}
One command installs the Server and `hearthd`, the terminal command. See [Install hearthd](/docs/cli/start/install).
:::
::::

## Start and stop the Server {#running}

**Shutdown server** at the bottom left of the window stops the Server and keeps the window open. **Start Server** starts it again. While **Start Server automatically** is on in Hearthscale, the button is **Restart server**, because Hearthscale starts the Server again at once. Closing the window only hides it.

| Server started by | It stops when                                       |
| ----------------- | --------------------------------------------------- |
| The desktop app   | You quit the desktop app.                           |
| Standalone Server | You choose **Quit Hearthscale Server** in the tray. |
| `hearthd`         | See [Run the Server](/docs/cli/use/serve).          |

A computer that sleeps cannot answer requests.

## Update the Server {#update}

| Server from       | How it updates                                                                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The desktop app   | With Hearthscale.                                                                                                                                            |
| Standalone Server | When a newer version is out, **Update to** and the version show at the bottom left of the window. Choose it, and the Server starts again on the new version. |
| `hearthd`         | Run `hearthd update`. See [Install hearthd](/docs/cli/start/install#update).                                                                                 |
| Docker            | Pull the newer image and start the container again. See [Run in Docker](/docs/cli/start/docker#update).                                                      |

:::callout{type="info" title="No account needed"}
Apps on this computer use the Server without a Hearthscale account. With an account, your other computers can use the Server without any setup. Without one, [add it by its endpoint id](/docs/server/sharing#elsewhere) and allow each computer.
:::

Next: [run your first model](/docs/server/start/first-model).
