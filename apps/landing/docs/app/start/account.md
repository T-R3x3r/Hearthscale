---
title: Accounts and linked computers
description: Let your computers find one another without making local use depend on sign-in.
---

A Hearthscale account lists your linked computers so you can select a Server from the desktop app. Local models on the same computer work without signing in.

Linking a computer does not approve model sharing. The Server's owner still approves a new connection on the computer serving the models.

## Link the desktop app {#signin}

Click the **Profile** control in the title bar. If the app is not linked, it opens an approval page in your browser. Sign in using one of the methods offered there, then approve the computer.

Return to Hearthscale after approval. If a link expires, start again from Profile.

## Link a Server {#programs}

Open **Hearthscale Server → Account → Sign in and link**. Approve that link in your browser too.

The desktop app and Server have separate identities, even on the same computer. Linking one does not link the other.

## Add the Server {#computers}

Open **Settings → Providers → Add a computer** in the desktop app. Choose the Server, then approve the requesting computer in the Server's approval window.

Follow [Share models between computers](/docs/server/sharing) for the complete setup.

## If your computers are missing

Check that the desktop app and the Server are linked to the same account. The Server must link through its own Account page. If the directory is unavailable, local models still work.

Automatic discovery on a LAN without internet access is not available in the desktop workflow.

## Unlinking and revoking {#unlink}

The Server's **Account → Unlink** removes its account-directory link. To stop a computer from using its models, use **API & access → Connected surfaces → Revoke** on the Server. These controls do different things: account linking helps discovery; a sharing grant authorizes the connection.
