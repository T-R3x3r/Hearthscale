---
title: Link your computers
description: Sign in so your computers find one another. Local models work without an account.
---

A Hearthscale account lists your linked computers, so you can choose a Server from the desktop app. Local models on the same computer work without signing in.

Linking a computer does not share its models. The Server's owner still approves a new computer's connection on the computer that serves the models.

## Link the desktop app {#signin}

Click the **System** button near the bottom of the rail and choose **Account**. The Account page opens as a tab in the active tile.

:::figure{caption="The Account tab before you sign in."}
![The Account tab in a tile, with the row Sign in or create an account and its Sign in button.](/docs/images/account-light.jpg)
:::

1. Choose **Sign in** to open the approval page in your browser.
2. If you aren't signed in, sign in using one of the methods on that page. If your account has no name yet, the page asks for one.
3. Under "Link this computer?", check the computer's name and choose **Link computer**. The page then says "Computer linked".

While you complete these steps, the Account tab says "Waiting for the approval in your browser…". Choose **Open the approval page** to reopen it, or **Cancel** to stop linking. The link is valid for ten minutes after you choose **Sign in**. After that, the approval page says "Link expired", and you start again with **Sign in**.

After you approve, the tab shows your account's name and "Signed in". **Your computers** lists each linked computer and what it runs: Hearthscale or the Server. **Manage your account** opens your account on hearthscale.com in your browser.

## Link a Server {#programs}

Click the **System** button near the bottom of the rail and choose **Server**. In the Server window, open **Account** and choose **Sign in and link**. Approve that link in your browser too.

The desktop app and the Server have separate identities, even on the same computer. Linking one does not link the other.

## Use a linked Server's models {#computers}

In the desktop app, open **Settings → Providers → Add a computer**. Choose **Add** beside the Server's name, then approve the computer in the Server's approval window. Until you approve it, the computer's row says **Not approved**.

For the complete setup, follow [Share models between computers](/docs/server/sharing).

## Your computers are missing {#if-your-computers-are-missing}

Check that the desktop app and the Server are linked to the same account. Link the Server through its own **Account** page. If the list of your computers is unavailable, the Account tab says "Your computers are not available right now." Local models still work.

**Add a computer** also lists the Servers on your local network without an account or internet access, each with the start and end of its endpoint id. Compare it with the id in the Server's **API & access** page. A Server on another network appears only through your account, or by its endpoint id.

## Sign out and revoke {#unlink}

**Sign out** on the Account tab asks you to confirm, then removes this computer from your account until you sign in again. In the Server window, **Account → Unlink** removes the Server from your account.

A link lasts one year. After that, the computer is no longer in your account, and the Account tab offers sign-in again; signing in links it for another year. A Server links again from its own **Account** page.

To stop a computer from using a Server's models, choose **Revoke** beside it in **API & access → Connected surfaces** on the Server. Signing out and revoking do different things: your account helps your computers find one another, and the Server's approval lets a computer connect.
