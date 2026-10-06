---
title: Environments
description: Where an app's code runs, what its environment enforces, services, network, and what an app cannot be.
---

An app's backend and its bundled MCP servers run in an environment: a boundary Hearthscale enforces around the app's code. The manifest declares the kind; the platform states what the kind enforces on this computer, and an app whose manifest relies on more than the environment enforces is unavailable with the reason.

## The kinds

| Kind      | What it is                                                                                              |
| --------- | ------------------------------------------------------------------------------------------------------- |
| `process` | On this computer, inside the sandbox fence, reaching the app's mounts and the hosts the manifest names. |
| `vm`      | A virtual machine of its own. The kind is named so a manifest can ask for it; no release runs it yet.   |

Every release runs `process`. An app that declares `vm` is unavailable until a platform provides it.

In the `process` kind, Hearthscale runs every app's backend and bundled MCP servers in one worker process inside the fence, each in an isolated JavaScript engine of its own, and never in the daemon. An isolate reaches nothing but the platform: no file, no socket and no program of its own. See [the engine](/docs/developers/reference/context#engine) for what a backend runs with, and [a bundled server](/docs/developers/apps/mcp#bundled) for what a server runs with. The app's views run in sandboxed frames of the desktop window, and their network is the same list; see [the network of a view](/docs/developers/views/context#network).

## What the environment enforces

`hearthscale doctor` and the app's settings page report what the environment enforces on this computer:

```text
environment process: files true, network true, children true, listen false
```

| Enforcement | Meaning                                                                                       |
| ----------- | --------------------------------------------------------------------------------------------- |
| `files`     | The app's code reads its own package and its mounts, and writes only its read-write mounts.   |
| `network`   | The backend reaches only the hosts in `environment.network`, through the platform's relay.    |
| `children`  | A program the backend runs stays inside the same fence.                                       |
| `listen`    | The backend may open a listening port. No release enforces it, so no manifest may rely on it. |

On Windows the fence runs every process as Hearthscale's sandbox account, with file permissions and a network fence, provisioned by one elevated step at install. The folders a process gets stay with that account until their app or conversation is removed, so on Windows a fenced process reaches the folders any other one was given. On macOS and Linux the fence is the operating system's sandbox, and each process reaches only its own folders. A computer where the fence is not set up runs backends unfenced, and the settings page says so. There, an app that lists hosts in `environment.network`, and a connector that runs from a folder, are unavailable, and an app's bundled MCP server does not start: nothing would hold their network to the list.

## Network

`environment.network` lists the hosts the app may reach: its backend, its bundled MCP servers, its views and its web pages. `ctx.net.fetch` and `ctx.net.connect` go through the platform's relay, which refuses any other host, and Hearthscale's own port on this computer even when you list `localhost`. A program the backend runs reaches the hosts in `environment.network`, except from a tool body that is not declared `outbound`. It also reaches a host already allowed for its conversation, and every address while its level is Full access. A backend with no `network` reaches nothing through the relay, and `ctx.net` is absent. Declare a host as `api.example.com`, `*.example.com` for its subdomains, or `example.com:8443` for one port; list `example.com` as well as `*.example.com` to reach the domain itself. `*` alone covers every host, for an app such as a browser.

## Services

`lifetime: "service"` keeps the backend running with no view open and no call in flight: for a watcher, a scheduler, or anything that acts on its own clock. A service starts when the app is enabled and each time the daemon starts. It stops when the app is disabled or quarantined for crashing and when the daemon shuts down. It also stops when a changed grant changes its mounts, and when its process exits; it then starts again on the next need, or at the next change of an app's state. Without it, a backend stops after a minute idle and starts again on the next need.

## Running programs

With `exec` in `uses`, `ctx.exec.run(argv, cwd)` runs a program inside a mount, in the sandbox, and answers a run with `wait()`, `cancel()` and its output. The program sees the mounts the backend sees. It reaches the hosts in `environment.network`, except from a tool body that is not declared `outbound`. It also reaches a host already allowed for its conversation, and every address while its level is Full access, but never the platform's own port. What the sandbox kept it from is decided at its level when it ends: Supervised asks the person, Auto sends it to the review, and Full access allows it. What is allowed reaches the later programs of the same conversation, or of the app outside one; run the program again.

## What an app cannot be

- **A server.** No release enforces `listen`, so a backend cannot open a port other programs connect to.
- **A native binary.** A backend and a bundled MCP server are JavaScript on Hearthscale's own engine; a manifest cannot name a program to install.
- **A way around the person.** A backend never receives the platform's tokens or a path outside its mounts; it asks through `ctx.roots.request` and `ctx.ask`, and the platform decides.
