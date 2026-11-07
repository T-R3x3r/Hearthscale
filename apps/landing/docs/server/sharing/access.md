---
title: See and revoke access
description: Check which devices can use this Server and revoke their access.
---

Open **API & access**. **Connected surfaces** lists the Hearthscale app on this device, every device you allowed, and each device on your account. Each one shows the models it holds that are still loaded. A device on your account shows **On your account** and has no **Revoke**.

Choose **Revoke** beside a device to remove its access and end its connection. To use the Server again, that device must ask again, and you must allow it.

**Can manage**, under each device, lets it [manage this Server](/docs/server/sharing/manage) from Hearthscale. It's on for devices on your account, and off for devices you allow here until you turn it on. Only this device can turn it on. A Server in Docker [works a little differently](/docs/server/sharing/manage#docker).

**Waiting requests**, below it, lists the devices that ask to use the Server. **Refused requests** lists the devices you denied. Choose **Allow** to let one in, or **Deny** to refuse a waiting one.

| You want to…                                    | Do this                                                                         |
| ----------------------------------------------- | ------------------------------------------------------------------------------- |
| Stop a device you allowed from using the Server | **Revoke** it on the Server.                                                    |
| Stop a device on your account from using it     | Sign out on that device, or choose **Unlink** on the Server's **Account** page. |
| Stop a device from managing the Server          | Turn off **Can manage** under it. In Docker, sign out a device on your account. |
| Stop a device from using a Server you added     | Choose **Detach** in that device's **Settings → Providers**.                    |
| Remove the Server from your account             | Choose **Unlink** on the Server's **Account** page.                             |

**Unlink** also signs out Hearthscale on the Server's device. After you unlink the Server, the devices on your account can't connect to it. The devices you allowed keep their access. Use **Revoke** to end it.

**This device** shows the Server's endpoint id: the address and key in one.
