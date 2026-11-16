---
title: Other devices
description: Allow devices to use this Server, and answer their install requests.
---

A device on this Server's account can use the models right away. Any other device with Hearthscale can use them once you allow it. [Use your models from another device](/docs/server/sharing) explains the whole flow.

## Allow a device {#allow}

```sh
hearthd access               # devices on the account, allowed, or that dialled
hearthd access allow         # pick a device that asked
hearthd access refuse
hearthd access revoke        # take an allowance back
```

Revoking also ends the device's connection.

A device on your account shows "on the account". It has no allowance, so you can't revoke it. To stop it, sign it out, or run `hearthd account unlink` on this device. See [Account and token](/docs/cli/use/account).

To name a device instead of picking it, give the first characters of its id, as `hearthd access` prints it. `access allow` also takes the whole endpoint id of a device that has not dialled yet, so you can allow it before it asks.

:::figure{caption="hearthd access: a device whose allowance was taken back."}
![hearthd access: one computer with its endpoint id cut to fit, the state allowance taken back, 1 dial and its last dial.](/docs/images/cli-access.png)
:::

## Let a device manage this Server {#manage}

```sh
hearthd access manage             # pick a device to let manage
hearthd access manage --off       # pick a device to stop
hearthd access allow --manage     # allow a device that asked, and let it manage
```

A device that manages this Server can open the Server window in Hearthscale. See [Manage from another device](/docs/server/sharing/manage). `hearthd access` shows **manages** next to it. Devices on the Server's account manage it until you stop them.

Only this device can let another device manage the Server, so `manage` is how you turn it back on. A Server in Docker [works a little differently](/docs/server/sharing/manage#docker).

## Answer install requests {#requests}

An app on another device can ask this Server to install a model it needs. Nothing downloads before you answer.

```sh
hearthd requests list
hearthd requests approve     # pick a request
hearthd requests deny
```

`requests list` also shows installs started on this device. `approve` also tries a failed install again, `cancel` stops one that runs, and `forget` removes one that is over. To name a request instead of picking it, give the first characters of its **REQUEST** column.
