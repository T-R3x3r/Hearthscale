---
title: Account and token
description: Link this computer to your account, see your computers, and save a Hugging Face token.
---

## Link your account {#account}

```sh
hearthd account              # whether it is linked, and your computers
hearthd account link
hearthd account unlink
```

`account link` shows an address. Open it in a browser on any device and approve this computer. The command waits until you do, then prints **Linked**. Once linked, every computer on your account uses this Server's models with no allowance, and finds it without its endpoint id.

If Hearthscale runs on this computer, it shares the link: `account link` signs it in too, and `account unlink` signs it out.

`hearthd account` lists the computers on your account, this one first. Each row is one program: **COMPUTER** is the computer's name, or **This computer**; **PROGRAM** is Hearthscale or the Server; **STATE** is online or offline for a Server, by whether it answered this Server just now, and connected for Hearthscale while it is connected to this Server; **MODELS** lists the models a Server has, or says none or not available.

## Hugging Face token {#token}

A gated repository on the Hugging Face Hub needs a token from an account that has access.

```sh
hearthd huggingface set      # paste the token; it does not show
hearthd huggingface          # whether a token is saved
hearthd huggingface clear
```

The Server keeps the token for this computer and never shows it again. In a script, pipe it in: `hearthd huggingface set < token.txt`.
