---
title: Other computers
description: Allow computers to use this Server, and answer their install requests.
---

Another computer with Hearthscale can use this Server's models once you allow it. [Share models between computers](/docs/server/sharing) explains the whole flow.

## Allow a computer {#allow}

```sh
hearthd access               # connected, allowed and waiting computers
hearthd access allow         # pick a computer that asked
hearthd access refuse
hearthd access revoke        # take an allowance back
```

Revoking also ends the computer's connection.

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

`requests list` also shows installs started on this computer. `cancel` stops one that runs, and `forget` removes one that is over.
