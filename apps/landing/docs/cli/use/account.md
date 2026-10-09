---
title: Account and token
description: Link this computer to your account, and save a Hugging Face token.
---

## Link your account {#account}

```sh
hearthd account              # whether it is linked, and your other devices
hearthd account link
hearthd account unlink
```

`account link` shows an address. Open it in a browser on any device and approve this computer. The command waits until you do, then prints **Linked**. Once linked, your other devices find this Server without its endpoint id.

## Hugging Face token {#token}

A gated repository on the Hugging Face Hub needs a token from an account that has access.

```sh
hearthd huggingface set      # paste the token; it does not show
hearthd huggingface          # whether a token is saved
hearthd huggingface clear
```

The Server keeps the token for this computer and never shows it again. In a script, pipe it in: `hearthd huggingface set < token.txt`.
