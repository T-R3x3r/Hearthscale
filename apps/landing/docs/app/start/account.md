---
title: Link your computers
description: Sign in once on each computer, and your computers use one another's models. Local models work without an account.
---

A Hearthscale account links your computers. Each computer signed in to the same account uses the models of every Hearthscale Server on that account, with no further approval. Local models on the same computer work without signing in.

You sign in once on each computer. Signing in to the desktop app also signs in the Server on that computer, and signing in to the Server also signs in the desktop app.

## Sign in from the desktop app {#signin}

Click the **System** button near the bottom of the rail and choose **Account**. The Account page opens as a tab in the active tile.

:::figure{caption="The Account tab before you sign in."}
![The Account tab in a tile, with the row Sign in or create an account and its Sign in button.](/docs/images/account-light.jpg)
:::

1. Choose **Sign in** to open the approval page in your browser.
2. If you aren't signed in, sign in using one of the methods on that page. If your account has no name yet, the page asks for one.
3. Under "Link this computer?", check the computer's name and choose **Link computer**. The page then says "Computer linked".

While you complete these steps, the Account tab says "Waiting for the approval in your browser…". Choose **Open the approval page** to reopen it, or **Cancel** to stop linking. The link is valid for ten minutes after you choose **Sign in**. After that, the approval page says "Link expired", and you start again with **Sign in**.

After you approve, the tab shows your account's name and "Signed in". The Server on this computer signs in too, with no second approval. If the Server is not running, it signs in when it starts.

**Your computers** lists each computer on your account, this computer first. Each row shows the computer's name and, for this computer and each computer whose Server this computer uses, **Online** or **Offline**. Point to a row to see what the computer runs (Hearthscale, the Server, or both) and how many of its Server's models this computer can use. **Manage your account** opens your account on hearthscale.com in your browser.

## Sign in from the Server {#programs}

Click the **System** button near the bottom of the rail and choose **Server**. In the Server window, open **Account** and choose **Sign in and link**. Approve the link in your browser. Hearthscale on this computer signs in too.

The **Account** page then lists your computers, this computer first. Under each computer, it shows the Server with **Online** or **Offline** and the models it has, and Hearthscale with **Connected** while it is connected to this Server.

On a computer with no screen, run `hearthd account link`. See [Account and token](/docs/cli/use/account).

## Use the models of your other computers {#computers}

Each Server on your account appears in **Settings → Providers → Other computers** on each of your computers. You do not add it or approve it. Its row says **Ready** with the number of its ready models, or **Offline** when its computer is off or not connected. Its models are listed below the row.

In a conversation's model picker, these models show **On** and the computer's name. See [Choose a model](/docs/app/extend/models#computers).

A Server that is not on your account still needs approval on its own computer. See [Share models between computers](/docs/server/sharing#elsewhere).

## Your computers are missing {#if-your-computers-are-missing}

Check that each computer is signed in to the same account: its Account tab shows the account's name. If the list of your computers is unavailable, the Account tab says "Your computers are not available right now." Local models still work.

A computer shows **Offline** when its Server does not answer: the computer is off, asleep or not connected. Your computers find this out by connecting to one another directly, not through hearthscale.com, which records nothing about when a computer is online. Its Server's models come back when it is online again.

If the desktop app and the Server on one computer were signed in to different accounts, sign out on the Account tab, then sign in again.

## Sign out or remove a computer {#unlink}

**Sign out** on the Account tab asks you to confirm, then removes this computer from your account until you sign in again. The Server on this computer signs out too. In the Server window, **Account → Unlink** does the same from the Server.

After you sign out, this computer no longer uses the Servers on your account, and within five minutes they no longer let it in. The Servers of your other computers leave **Settings → Providers**.

To remove a computer you cannot reach, such as one you sold or lost, sign in to your [account](/account) on hearthscale.com. **Your computers** lists each computer on your account by name; point to a name to see what the computer runs. Choose **Remove** beside the computer and confirm. Hearthscale and the Server on that computer both leave your account. Within five minutes your Servers no longer let it in, and its programs show that they are signed out the next time they connect.

A link lasts one year. After that, the computer is no longer in your account, and the Account tab offers sign-in again; signing in links it for another year.

To stop a computer that is not on your account from using a Server's models, choose **Revoke** beside it in **API & access → Connected surfaces** on the Server. See [See and revoke access](/docs/server/sharing/access).
