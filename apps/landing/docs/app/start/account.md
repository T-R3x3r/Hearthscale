---
title: Link your devices
description: Sign in once on each device, and each one can use the models of the others. Local models work without an account.
---

A Hearthscale account links your devices. Every device signed in to the account can use the models of each Hearthscale Server on it. There is nothing more to approve. Local models on the same device work without signing in.

Sign in once on each device. When you sign in to the desktop app, the Server on that device signs in too, and the other way round.

## Sign in from the desktop app {#signin}

Click the **System** button near the bottom of the rail and choose **Account**. The Account page opens as a tab in the active tile.

:::figure{caption="The Account tab before you sign in."}
![The Account tab in a tile, with the row Sign in or create an account and its Sign in button.](/docs/images/account-light.jpg)
:::

1. Choose **Sign in** to open the approval page in your browser.
2. If you aren't signed in, sign in using one of the methods on that page. If your account has no name yet, the page asks for one.
3. Under "Link this device?", check the device's name and choose **Link device**. The page then says "Device linked".

While you complete these steps, the Account tab says "Waiting for the approval in your browser…". Choose **Open the approval page** to reopen it, or **Cancel** to stop linking. The link is valid for ten minutes after you choose **Sign in**. After that, the approval page says "Link expired", and you start again with **Sign in**.

After you approve, the tab shows your account's name and "Signed in". The Server on this device signs in too, without a second approval. If the Server isn't running, it signs in when it starts.

**Your devices** lists each device on your account, with this device first. Each row shows the device's name. The rows of this device and of each device whose Server it uses also show **Online** or **Offline**. Point to a row to see whether the device runs Hearthscale, the Server or both, and how many of that Server's models this device can use. **Manage your account** opens your account on hearthscale.com in your browser.

## Sign in from the Server {#programs}

Click the **System** button near the bottom of the rail and choose **Server**. In the Server window, open **Account** and choose **Sign in and link**. Approve the link in your browser. Hearthscale on this device signs in too.

The **Account** page then lists your devices, with this device first. Under each device, it shows the Server with **Online** or **Offline** and the Server's models. Hearthscale shows **Connected** while it is connected to this Server.

On a device with no screen, run `hearthd account link`. See [Account and token](/docs/cli/use/account).

## Use the models of your other devices {#computers}

On each of your devices, every Server on your account appears in **Settings → Providers → Other devices**. You don't add or approve it. The row says **Ready** and how many models are ready, or **Offline** when that device is off or not connected. The models are listed below the row.

In a conversation's model picker, these models show **On** and the device's name. See [Choose a model](/docs/app/extend/models#computers).

A Server that is not on your account still needs approval on that device. See [Use your models from another device](/docs/server/sharing#elsewhere).

## Your devices are missing {#if-your-computers-are-missing}

Check that each device is signed in to the same account. Its Account tab shows the account's name. If the list of your devices is unavailable, the Account tab says "Your devices are not available right now." Local models still work.

A device shows **Offline** when its Server doesn't answer, because the device is off, asleep or not connected. Your devices check this by connecting to one another directly. hearthscale.com records nothing about when a device is online. The Server's models come back when the device is online again.

If the desktop app and the Server on one device are signed in to different accounts, sign out on the Account tab, then sign in again.

## Sign out or remove a device {#unlink}

**Sign out** on the Account tab asks you to confirm, then removes this device from your account until you sign in again. The Server on this device signs out too. In the Server window, **Account → Unlink** does the same.

After you sign out, this device stops using the Servers on your account, and within five minutes they stop letting it in. Your other devices' Servers leave **Settings → Providers**.

To remove a device you can't reach, such as one you sold or lost, sign in to your [account](/account) on hearthscale.com. **Your devices** lists each device on your account by name. Point to a name to see what the device runs. Choose **Remove** beside the device and confirm. Hearthscale and the Server on that device both leave your account. Within five minutes, your Servers stop letting it in. Its programs show that they are signed out the next time they connect.

A link lasts one year. After that, the device leaves your account and the Account tab offers sign-in again. Signing in links it for another year.

To stop a device that is not on your account from using a Server's models, choose **Revoke** beside it in **API & access → Connected surfaces** on the Server. See [See and revoke access](/docs/server/sharing/access).
