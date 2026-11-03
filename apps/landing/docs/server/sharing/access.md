---
title: See and revoke access
description: Check which computers can use this Server and revoke their access.
---

Open **API & access**. **Connected surfaces** lists the Hearthscale app on this computer, every computer you allowed, and each computer on your account. Each one shows the models it holds that are still loaded. A computer on your account shows **On your account** and has no **Revoke**.

Choose **Revoke** beside a computer to remove its access and end its connection. To use the Server again, that computer must ask again, and you must allow it.

**Can manage**, under each computer, lets it [manage this Server](/docs/server/sharing/manage) from Hearthscale. It's on for computers on your account, and off for computers you allow here until you turn it on. Only this computer can turn it on. A Server in Docker [works a little differently](/docs/server/sharing/manage#docker).

**Waiting requests**, below it, lists the computers that ask to use the Server. **Refused requests** lists the computers you denied. Choose **Allow** to let one in, or **Deny** to refuse a waiting one.

| You want to…                                      | Do this                                                                           |
| ------------------------------------------------- | --------------------------------------------------------------------------------- |
| Stop a computer you allowed from using the Server | **Revoke** it on the Server.                                                      |
| Stop a computer on your account from using it     | Sign out on that computer, or choose **Unlink** on the Server's **Account** page. |
| Stop a computer from managing the Server          | Turn off **Can manage** under it. In Docker, sign out a computer on your account. |
| Stop a computer from using a Server you added     | Choose **Detach** in that computer's **Settings → Providers**.                    |
| Remove the Server from your account               | Choose **Unlink** on the Server's **Account** page.                               |

**Unlink** also signs out Hearthscale on the Server's computer. After you unlink the Server, the computers on your account can't connect to it. The computers you allowed keep their access. Use **Revoke** to end it.

**This device** shows the Server's endpoint id: its address and key in one.
