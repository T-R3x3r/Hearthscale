---
title: Accounts and linked computers
description: Let your computers find one another without making local use depend on sign-in.
---

A Hearthscale account lists your linked computers so you can choose a Server from the desktop app. Local models on the same computer work without signing in.

Linking a computer does not approve model sharing. The Server's owner still approves a new connection on the computer that serves the models.

## Link the desktop app {#signin}

Click the system button near the foot of the rail and choose **Account**. The Account page opens as a tab in the tile you work in.

:::figure{caption="The Account tab before you sign in."}
![The Account tab in a tile, with the row Sign in or create an account and its Sign in button.](/docs/images/account-light.jpg)
:::

Choose **Sign in**. Your browser opens an approval page: sign in there with one of the methods it offers, then choose **Link computer** under "Link this computer?". While you do, the Account tab says "Waiting for the approval in your browser…", with **Open the approval page** to open it again and **Cancel** to stop.

Once you approve, the tab shows your account's name with "Signed in", and lists **Your computers**, each with what it runs: Hearthscale or the Server. **Manage your account** opens your account on hearthscale.com in your browser.

## Link a Server {#programs}

Open the system button near the foot of the rail and choose **Server**. In the Server's window, open **Account** and choose **Sign in and link**. Approve that link in your browser too.

The desktop app and the Server have separate identities, even on the same computer. Linking one does not link the other.

## Add the Server {#computers}

Open **Settings → Providers → Add a computer** in the desktop app. Choose **Add** beside the Server's name, then approve the requesting computer in the Server's approval window. Until then, the computer's row says **Not approved**.

Follow [Share models between computers](/docs/server/sharing) for the complete setup.

## If your computers are missing

Check that the desktop app and the Server are linked to the same account. The Server must link through its own Account page. If the directory is unavailable, the Account tab says "Your computers are not available right now", and local models still work.

Automatic discovery on a local network without internet access is not available in the desktop app.

## Sign out and revoke {#unlink}

**Sign out** on the Account tab asks first, then takes this computer out of your account until you sign in again. The Server's **Account → Unlink** does the same for the Server.

To stop a computer from using a Server's models, use **API & access → Connected surfaces → Revoke** on the Server. These controls do different things: an account helps your computers find one another, and a sharing grant authorizes the connection.
