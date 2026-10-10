---
title: Install Hearthscale Server
description: Open Server from the desktop app, install it on its own, or run it on a computer with no screen.
---

Install Server on the computer that runs the models. It needs free disk space for the downloads and enough memory for the models you choose. On its first start, it downloads a build of each runtime that this computer can run, so it needs a network connection then.

::::tabs
:::tab{title="With the desktop app"}
The desktop app includes Server. Click the system button near the foot of the rail and choose **Server** to open its window.

Hearthscale starts the Server for you while **Settings → General → Start Server automatically** is on. With it off, the window opens with the Server stopped, and you choose **Start Server** at the bottom left.
:::
:::tab{title="On its own"}
On the [download page](/download), under **Download Hearthscale Server**, choose the download for your system. Run the installer and open Server. When you close its window, it keeps running in the system tray.
:::
:::tab{title="With no screen"}
One command installs the Server and `hearthd`, its terminal command. See [Install hearthd](/docs/cli/start/install).
:::
::::

## Start and stop the Server {#running}

**Shutdown server** at the bottom left of the window stops the Server and keeps the window open. **Start Server** starts it again. While **Start Server automatically** is on in Hearthscale, the button reads **Restart server**, because Hearthscale starts the Server again at once. Closing the window only hides it.

| Server started by | It stops when                                       |
| ----------------- | --------------------------------------------------- |
| The desktop app   | You quit the desktop app.                           |
| Server on its own | You choose **Quit Hearthscale Server** in the tray. |
| `hearthd`         | See [Run the Server](/docs/cli/use/serve).          |

A computer that sleeps cannot answer requests.

:::callout{type="info" title="No account needed"}
Apps on this computer use the Server without a Hearthscale account. You need an account only to [use the Server from another computer](/docs/server/sharing).
:::

Next: [run your first model](/docs/server/start/first-model).
