---
title: Other computers
description: Allow computers to use this Server, and answer their install requests.
---

Another computer with Hearthscale can use this Server's models once you allow it. [Share models between computers](/docs/server/sharing) explains the whole flow.

## Allow a computer {#allow}

```sh
hearthd access               # every computer that reached or dialled this Server
hearthd access allow         # pick a computer that asked
hearthd access refuse
hearthd access revoke        # take an allowance back
```

Revoking also ends the computer's connection.

To name a computer instead of picking it, give the first characters of its id, as `hearthd access` prints it. `access allow` also takes the whole endpoint id of a computer that has not dialled yet, so you can allow it before it asks.

:::figure{caption="hearthd access: a computer whose allowance was taken back."}
![hearthd access: one computer with its endpoint id cut to fit, the state allowance taken back, 3 dials and its last dial.](/docs/images/cli-access.png)
:::

## Answer install requests {#requests}

An app on another computer can ask this Server to install a model it needs. Nothing downloads before you answer.

```sh
hearthd requests list
hearthd requests approve     # pick a request
hearthd requests deny
```

`requests list` also shows installs started on this computer. `approve` also tries a failed install again, `cancel` stops one that runs, and `forget` removes one that is over. To name a request instead of picking it, give the first characters of its **REQUEST** column.
