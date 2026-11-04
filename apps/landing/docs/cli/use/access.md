---
title: Other computers
description: Allow computers to use this Server, and answer their install requests.
---

A computer on this Server's account can use the models right away. Any other computer with Hearthscale can use them once you allow it. [Share models between computers](/docs/server/sharing) explains the whole flow.

## Allow a computer {#allow}

```sh
hearthd access               # computers on the account, allowed, or that dialled
hearthd access allow         # pick a computer that asked
hearthd access refuse
hearthd access revoke        # take an allowance back
```

Revoking also ends the computer's connection.

A computer on your account shows "on the account". It has no allowance, so you can't revoke it. To stop it, sign it out, or run `hearthd account unlink` on this computer. See [Account and token](/docs/cli/use/account).

To name a computer instead of picking it, give the first characters of its id, as `hearthd access` prints it. `access allow` also takes the whole endpoint id of a computer that has not dialled yet, so you can allow it before it asks.

:::figure{caption="hearthd access: a computer whose allowance was taken back."}
![hearthd access: one computer with its endpoint id cut to fit, the state allowance taken back, 1 dial and its last dial.](/docs/images/cli-access.png)
:::

## Let a computer manage this Server {#manage}

```sh
hearthd access manage             # pick a computer to let manage
hearthd access manage --off       # pick a computer to stop
hearthd access allow --manage     # allow a computer that asked, and let it manage
```

A computer that manages this Server can open the Server window in Hearthscale. See [Manage from another computer](/docs/server/sharing/manage). `hearthd access` shows **manages** next to it. Computers on the Server's account manage it until you stop them.

Only this computer can let a computer manage the Server, so `manage` is how you turn it back on. A Server in Docker [works a little differently](/docs/server/sharing/manage#docker).

## Answer install requests {#requests}

An app on another computer can ask this Server to install a model it needs. Nothing downloads before you answer.

```sh
hearthd requests list
hearthd requests approve     # pick a request
hearthd requests deny
```

`requests list` also shows installs started on this computer. `approve` also tries a failed install again, `cancel` stops one that runs, and `forget` removes one that is over. To name a request instead of picking it, give the first characters of its **REQUEST** column.
