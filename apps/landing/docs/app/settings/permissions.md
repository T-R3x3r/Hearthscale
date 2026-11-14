---
title: Permissions and approvals
description: Choose what apps can access and when their agents need approval.
---

Open **Settings → Permissions** to choose permission levels, grant access and
check the command sandbox.

:::figure{caption="The fence and its checks, the global permission level, and the access of each app."}
![The Permissions page in a Settings tab with The fence section and its three checks, the Permission level row set to Supervised, Keep app views offline, the Grant access button and the access grouped by app.](/docs/images/permissions-page-light.jpg)
:::

## Choose a permission level {#level}

Every tool call uses the conversation's app level, including calls to another
app or connector. A fresh install uses **Supervised**.

| Level                      | What happens                                                                                                                      |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| **Supervised**             | Actions within granted access run immediately. Other actions ask you.                                                             |
| **Auto**                   | The same granted actions run immediately. A model reviews actions that would ask you and refuses those it does not approve.       |
| **Full access**            | Actions that would ask you run without review. Commands stay sandboxed where the fence is enforced; the limits below still apply. |
| **Bypass all permissions** | No sandbox, checks or limits. Set this only for an individual app.                                                                |

Apps follow the global level unless you choose one in their settings, their
**Access** group or the composer. The composer changes the level for all
conversations of that app. Lasting permissions apply at every level.

:::figure{caption="The level menu on an app's settings page: follow the global level, one of the three levels, or Bypass all permissions."}
![The Permission level menu open on Ash's settings page, listing Follow the global level, Supervised, Auto and Full access with a line on each, and Bypass all permissions last in the error colour.](/docs/images/permission-levels-light.jpg)
:::

Opening files outside granted folders, writing without write access, using
tools that change or send data, and commands needing additional access can
require approval. See [Answer a request](/docs/app/use/composer#requests).

Signing in, choosing a folder, an account or a device, installing a model,
letting an app reach a server you named and joining a room still need you at
every level. Tools reserved for an app's screens run within approved access at
every level; other tools started from a screen follow the level's approval rules.

## Bypass all permissions {#bypass}

:::callout{type="warn" title="Commands run with your own access"}
The app can read, change or delete your files, credentials, browser profiles
and Hearthscale's settings. A model mistake or hidden instruction can trigger
an action without approval or review.
:::

Open the app's settings, choose **Bypass all permissions** under **Permission
level**, then read and confirm the warning. The composer can show this level
but cannot enable it, and the app's icon on the rail shows a red warning mark
while it is set. Choose another level to leave it immediately.

The [`hearthscale level`](/docs/developers/reference/cli#level) command requires
`--confirm` after printing the warning.

:::figure{caption="The warning you read before an app goes to Bypass all permissions."}
![The dialog "Bypass all permissions for Ash?" over Ash's settings page, with the warning text and the Cancel and Bypass all permissions buttons.](/docs/images/bypass-warning-light.jpg)
:::

## Understand Auto review {#review}

Auto uses the [Utility model](/docs/app/extend/models#defaults). Without a
Utility model, Auto is unavailable. Actions already allowed at Supervised
need no review.

- Low-risk actions run unless you refused them in the conversation.
- High-risk actions need authorization in your latest message. These include
  local-network access and reading or sending credentials. High-risk actions
  from app screens are refused because they have no message to authorize them.
- Actions judged too destructive are refused. A failed review also refuses
  the action; it never counts as approval.

The transcript shows the reason for a refusal and the agent can continue.
Choose another Utility model or switch to Supervised if a review cannot complete.

Without a sandbox, commands that read the keychain, reach Hearthscale or run
`hearthscale` are refused immediately. Other commands pass a built-in check;
common harmless commands run and the rest go to review.

## Manage access {#access}

1. Choose **Grant access → File** or **Folder**.
2. Pick the file or folder.
3. Choose the apps and **Read only** or **Read and write**.
4. Choose **Grant access**.

Access is grouped by app. Files, websites, tools, accounts, the terminal,
devices and starting conversations in other apps have separate grants. Use
**Filter access** to find one and remove it when no longer needed.

An app's screen that opens a HID, USB or Bluetooth device or a serial port
asks you to pick one on a card, at every permission level. Click a device or
press its number key. The card lists only the devices the app names when you
enable it, never a keyboard, a mouse, a security key or a drive. A HID or USB device or a serial port you
pick stays the app's, under **Devices**, until you revoke it. A Bluetooth
device is the app's for that one request.

An app can ask to reach a server you named in it, such as a mail server in
your home. Its card names the server and why the app needs it. If no
authority your system trusts signed the server's certificate, the card shows
the certificate's fingerprint: choose **Allow** only if the server shows the
same one. The server then stays under **Websites** until you revoke it.

An app's settings shows the same grants, and **Revoke** takes away every
permission of that app. Revoking makes the app ask again when it needs access.

### Sign-ins {#sign-ins}

An app's sign-in card names the service and requested access. **Sign in**
opens your browser; some services provide a code to enter there instead.

Manage connected services under **Sign-ins** in the app's settings. **Sign
out** removes saved credentials and requests revocation where supported.
If revocation is unsupported or unconfirmed, remove access in the service's
own settings too. Deleting a removed app's data follows the same process.

When an app talks to servers, they are listed under **Servers** in the app's
settings. A server that needs you to sign in shows **Not signed in** and a
**Sign in** button, which opens the same card. When a server adds or changes
its tools, the app takes them at the app's permission level, as it does a
connector's; at Supervised, **Review new tools** asks you again. Without a
window, `hearthscale app login <app>` answers an app's sign-in card in the
terminal.

## Check the sandbox {#sandbox}

The **fence** is Hearthscale's command sandbox. Its status says **Enforced
through** a method, or **Not enforced** with a reason. Startup checks should
show keychain access and access to Hearthscale as **Blocked**, and starting
an app as **Works**.

On Windows, the sandbox needs Windows 11 24H2 with the August 2026 update or
later. On an older version the status says **Not enforced**, and commands run
with your own access.

On Ubuntu 24.04, the sandbox needs an AppArmor profile. The Debian package
installs it. With the AppImage, [install it yourself](/docs/app/start/install#install-on-linux).

Sandboxed commands can work in granted folders and the app's data. Each
command reaches only the folders it started with.

Network requests use the permission level:

- **Supervised** asks on **The sandbox holds a command** while a connection
  waits, or **The sandbox stopped a command** after a blocked attempt.
- **Auto** reviews the request.
- **Full access** allows every address except Hearthscale itself, including
  services on this device and the local network.

**Allow** applies to that command alone. A waiting connection goes through,
and a stopped command can run once more, unchanged, with the access it
lacked; the agent retries it. When the blocked paths lie in one folder,
**More** also offers **Allow for this conversation** and **Always allow**,
which grant that folder to later commands. A move needs both folders it
moves between. A write refused on a file that the command reaches alone,
without its folder, raises a card for the folder that holds it. An address or a path that Auto or Full access allows remains
available to later commands in the conversation. Blocked reads raise no
card: the agent is told to use file tools.

Lowering the level restricts new connections, but existing connections and
approved addresses remain. Unsandboxed commands explicitly say they run with
your own access. The [Terminal app](/docs/app/use/coding#terminal) always does.

## Limits that remain {#floor}

Below **Bypass all permissions**, file tools and sandboxed commands cannot
write Hearthscale's state, read credential or browser-profile folders, or
connect to Hearthscale itself. The agent can write its workspace; sandboxed
commands can also access their app's data folder, while file tools cannot.

These limits do not constrain commands when the fence is not enforced.
Supervised asks before running such a command, Auto checks it as described
above, and Full access runs it with your own access.

Permission levels do not replace app enablement or approval of shared devices.

## App screens and the network {#views}

App screens can reach only declared addresses shown when you enable the app.
With none, they stay offline. **Keep app views offline** blocks those
connections too, but does not affect pages opened in the Browser.

## File readers {#readers}

**File readers** lists apps that read additional file formats. Each switch
makes a reader available to all apps or only to the app that provides it.

## Left behind {#left-behind}

When you remove an app, access is revoked, but the data, site storage, saved
passwords, keychain entries, settings and approval record stay for reinstallation.
Under **Left behind**, choose **Delete** and confirm to remove them permanently.

## Automated tasks {#work-that-runs-on-its-own}

Scheduled conversations use their app's level. Requests made with no window
open wait until you open one. Grant the access a task needs before relying
on it to run unattended.

## Paired devices {#paired}

Another device with Hearthscale can drive this one with your full
authority: everything a Hearthscale window here can do, such as conversations,
cards, apps, settings and the files apps were given.

**Let paired devices control this device** is off until you turn it on.
While it is off, no other device can connect to control this one: Hearthscale
opens no connection point for it, announces none on the local network and
takes no pairing request. Paired devices stay listed, and a command from one
fails until you turn it on again. Turning it on or off takes effect at once.

1. Turn on **Let paired devices control this device**.
2. Under **Paired devices**, choose **Copy** beside **Endpoint id**.
3. On the other device, run `hearthscale pair <endpoint id>`.
4. A card here asks whether that device may drive this one, and shows the
   start and end of its endpoint id. Compare it with **Endpoint id** under
   **Paired devices** on that device. Choose **Pair**.

The other device then runs some commands here with `hearthscale --on <device>`.
Each paired device is listed by its name and the start and end of its
endpoint id. **Unpair** beside a device ends its access at once. What it
changed while it was paired stays: permission levels, grants, providers,
sign-ins and conversations. See
[the command line](/docs/developers/reference/cli#pair).
