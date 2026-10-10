---
title: Environments
description: Where an app's code runs, what its environment enforces, services, network, and what an app cannot be.
---

An app's backend and its bundled MCP servers run in an environment: a boundary Hearthscale enforces around the app's code. A manifest declares `environment` when its package holds a backend, views, web surfaces or bundled MCP servers, and only then. The manifest declares the kind; the platform states what the environment enforces on this computer, and an app whose manifest relies on more than the environment enforces is unavailable with the reason.

## The kinds

| Kind      | What it is                                                                                                                                   |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `process` | On this computer, inside the sandbox fence, reaching the app's mounts and the hosts the manifest names.                                      |
| `vm`      | A virtual machine of its own. No release runs it: an app that declares it is unavailable, with the reason `the vm environment is not built`. |

Every release runs `process`.

In the `process` kind, Hearthscale runs every app's backend and bundled MCP servers in one worker process inside the fence, each in an isolated JavaScript engine of its own, and never in the daemon. An isolate reaches nothing but the platform: no file, no socket and no program of its own. See [the engine](/docs/developers/reference/context#engine) for what a backend runs with, and [a bundled server](/docs/developers/apps/mcp#bundled) for what a server runs with. The app's views run in sandboxed frames of the desktop window, and their network is the same list; see [the network of a view](/docs/developers/views/context#network).

## What the environment enforces

`hearthscale doctor` reports what the environment enforces on this computer:

```text
environment process: files true, network true, children true, listen false
```

Where the network is not enforced, the line ends with the reason, such as `no fence is enforced on this machine`. The app's settings page says the same in words, in its **Sandbox** row.

| Enforcement | Meaning                                                                                                                 |
| ----------- | ----------------------------------------------------------------------------------------------------------------------- |
| `files`     | The app's code reaches files only in its own package, to read, and in its mounts; it writes only its read-write mounts. |
| `network`   | The backend reaches only the hosts in `environment.network`, through the platform's relay.                              |
| `children`  | A program the backend runs is fenced too.                                                                               |
| `listen`    | The backend may open a listening port. No release enforces it, so no manifest may rely on it.                           |

On Windows the fence runs every process as Hearthscale's sandbox account, with file permissions and a network fence. The account comes from one elevated step, which the person takes during onboarding, under **Settings → Permissions** or with `hearthscale sandbox setup`; Hearthscale applies it when it starts again. The folders a process gets stay with that account until their app or conversation is removed, so on Windows a fenced process reaches the folders any other one was given. On Linux the fence is bubblewrap with Landlock and seccomp, and on macOS it is the system's `sandbox-exec`. There a process reads the system's own folders, but in the people's home folders, the temporary folders and other drives it reaches only the folders it was given. A computer where the fence is not set up runs backends unfenced, and the settings page says so. There, an app that lists hosts in `environment.network`, and a connector that runs from a folder, are unavailable, and an app's bundled MCP server does not start.

## Network

`environment.network` lists the hosts the app may reach: its backend, its bundled MCP servers, its views and its web pages. Each host is a consent fact. `ctx.net.fetch` and `ctx.net.connect` go through the platform's relay, which refuses any other host, and Hearthscale's own port on this computer even when you list `localhost`. Inside a tool body they need the tool declared `outbound`. A program the backend runs reaches the hosts in `environment.network`, except from a tool body that is not declared `outbound`. It also reaches a host already allowed for its conversation, and every address while its level is Full access. A backend with no `network` reaches nothing through the relay, and `ctx.net` is absent.

Declare a host by its name or its IPv4 address, with no scheme and no path: `api.example.com` for every port of it, `example.com:8443` for one port, or `*.example.com` for its subdomains at any depth; list `example.com` as well as `*.example.com` to reach the domain itself. `*` covers every host, for an app such as a browser, and stands alone in the list. A host that resolves to an address on this computer or the local network is reached only when the list names that host itself; `*` and `*.example.com` never reach one.

## Services

`lifetime: "service"` keeps the backend running with no view open and no call in flight: for a watcher, a scheduler, or anything that acts on its own clock. It is a consent fact. A service starts when the app is enabled and each time the daemon starts. It stops when the app is disabled or quarantined for crashing and when the daemon shuts down. It also stops when a changed grant changes its mounts, and when its process exits; it then starts again on the next need, or at the next change of an app's state. Without it, a backend stops after a minute with no call in flight and starts again on the next need. A backend that ends on its own counts as a crash, and three crashes in five minutes quarantine the app, unless it is linked with `hearthscale dev`.

## Running programs

With `exec` in `uses`, `ctx.exec.run(argv, cwd, { wall })` runs a program in the sandbox, in a folder `cwd` inside a mount, and answers a run with `wait()`, `cancel()` and its output; see [Runs](/docs/developers/reference/context#runs). Inside a tool body, the tool must be declared `mutating`. The program sees the mounts the backend sees, and writes the `data` mount and the read-write ones. It reaches the hosts in `environment.network`, except from a tool body that is not declared `outbound`. It also reaches a host already allowed for its conversation, and every address while its level is Full access, but never the platform's own port. What the sandbox kept it from is decided at its level when it ends: Supervised asks the person, Auto sends it to the review, and Full access allows it; a folder that holds credentials or a browser profile stays refused at every level below Bypass all permissions. What is allowed reaches the later programs of the same conversation, or of the app outside one; run the program again. While the person has your app at Bypass all permissions, its programs run outside the sandbox, with the person's own access and environment.

The program runs through `bash`, with each item of `argv` quoted; on Windows that is the `bash` of Git for Windows. It starts with a small environment of its own: Hearthscale's `PATH` and locale, a home folder and a temporary folder of its own (`HOME` and `TMPDIR`), and the proxy that holds its network to its hosts. Both folders go when the run ends, so keep what must last in the `data` mount. On Windows, `TEMP` and `TMP` name one folder that every fenced program shares, which is `/tmp` in Git Bash, and Hearthscale removes what has been in it for more than a day when the fence starts.

## What an app cannot be

- **A server.** No release enforces `listen`, so a backend cannot open a port other programs connect to.
- **A native binary.** A backend and a bundled MCP server are JavaScript on Hearthscale's own engine; a manifest cannot name a program to install.
- **A way around the person.** A backend never receives the platform's tokens or a path outside its mounts; it asks through `ctx.roots.request` and `ctx.ask`, and the platform decides.
