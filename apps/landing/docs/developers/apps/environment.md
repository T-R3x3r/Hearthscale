---
title: Environments
description: Where an app's code runs, what Hearthscale enforces around it, and how to declare network hosts, services and programs.
---

An app's backend and its bundled MCP servers run in an environment: a boundary Hearthscale enforces around the app's code. Declare `environment` when the package holds a backend, views, web surfaces or bundled MCP servers, and only then.

```json
"environment": { "kind": "process", "network": ["api.example.com"] }
```

The manifest declares the kind. Hearthscale reports what the environment enforces on this computer. If the manifest relies on more than the environment enforces, the app is unavailable, with the reason.

## Environment kinds {#the-kinds}

| Kind      | What it is                                                                                                                                 |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `process` | On this computer, inside the sandbox fence. The code reaches the app's mounts and the hosts the manifest names.                            |
| `vm`      | A separate virtual machine. No release runs it: an app that declares it is unavailable, with the reason `the vm environment is not built`. |

Every release runs `process`.

In `process`, Hearthscale runs every app's backend and bundled MCP servers in one worker process inside the fence. Each runs in a separate isolated JavaScript engine, never in the daemon. An isolate reaches nothing but Hearthscale: it opens no file, no socket and no program by itself. See [the engine](/docs/developers/reference/context#engine) for what a backend runs with, and [a bundled server](/docs/developers/apps/mcp#bundled) for what a server runs with.

The app's views run in sandboxed frames in the desktop window, and their network is the same list. See [the network of a view](/docs/developers/views/context#network).

## Check what the environment enforces {#what-the-environment-enforces}

```sh
hearthscale doctor
```

```text
environment process: files true, network true, children true, listen false
```

`hearthscale doctor` reports what the environment enforces on this computer. Where the network is not enforced, the line ends with the reason, such as `no fence is enforced on this machine`. The **Sandbox** row on the app's settings page shows the same in plain words.

| Enforcement | Meaning                                                                                                             |
| ----------- | ------------------------------------------------------------------------------------------------------------------- |
| `files`     | The app's code reaches files only in its package, to read, and in its mounts. It writes only its read-write mounts. |
| `network`   | The backend reaches only the hosts in `environment.network`, through Hearthscale's relay.                           |
| `children`  | A program the backend runs is fenced too.                                                                           |
| `listen`    | The backend may open a listening port. No release enforces it, so no manifest may rely on it.                       |

## The sandbox on Windows, Linux and macOS

On Windows, the fence runs every process as Hearthscale's sandbox account, with file permissions and a network fence. The account comes from one elevated step. The user takes it during onboarding, under **Settings → Permissions**, or with `hearthscale sandbox setup`, and Hearthscale applies it when it starts again. The folders a process gets stay with that account until their app or conversation is removed. So on Windows, a fenced process reaches the folders any other fenced process was given.

On Linux, the fence is bubblewrap with Landlock and seccomp. On macOS, it is the system's `sandbox-exec`. On both, a process reads the system's folders. In the users' home folders, the temporary folders and other drives, it reaches only the folders it was given.

On a computer where the fence is not set up, backends run unfenced, and the settings page says so. There, an app that lists hosts in `environment.network` is unavailable, and so is a connector that runs from a folder. An app's bundled MCP server does not start.

## Declare network hosts {#network}

`environment.network` lists the hosts the app may reach: its backend, its bundled MCP servers, its views and its web pages. Each host is a consent fact.

- `ctx.net.fetch` and `ctx.net.connect` go through Hearthscale's relay. The relay refuses any other host. It also refuses Hearthscale's port on this computer, even when you list `localhost`.
- Inside a tool's function, they need the tool declared `outbound`.
- A backend with no `network` reaches nothing through the relay, and `ctx.net` is absent.

A program the backend runs reaches the hosts in `environment.network`, except from the function of a tool that is not declared `outbound`. It also reaches a host already allowed for its conversation, and every address while its level is Full access.

Declare a host by its name or its IPv4 address, with no scheme and no path:

- `api.example.com`: every port of that host.
- `example.com:8443`: one port.
- `*.example.com`: its subdomains at any depth. List `example.com` as well to reach the domain itself.
- `*`: every host, for an app such as a browser. It stands alone in the list.

A host that resolves to an address on this computer or the local network is reached only when the list names that host itself. `*` and `*.example.com` never reach one.

## Keep the backend running (`lifetime`) {#services}

```json
"environment": { "kind": "process", "lifetime": "service" }
```

`lifetime: "service"` keeps the backend running with no view open and no call in flight. Use it for a watcher, a scheduler, or anything that acts on a timer. It is a consent fact.

- A service starts when the app is enabled, and each time the daemon starts.
- It stops when the app is disabled or quarantined for crashing, and when the daemon shuts down.
- It also stops when a changed grant changes its mounts, and when its process exits. It then starts again when it is next needed, or at the next change of an app's state.

Without `lifetime`, Hearthscale stops the backend after a minute with no call in flight, and starts it again when it is next needed.

A backend that ends by itself counts as a crash. Three crashes in five minutes quarantine the app, unless you linked it with `hearthscale dev`.

## Run programs from the backend (`exec`) {#running-programs}

```javascript
const run = await ctx.exec.run(['ls', '-l'], { root: 'data', path: '' }, { wall: 30000 });
const { exitCode, output } = await run.wait();
```

With `exec` in `uses`, `ctx.exec.run(argv, cwd, { wall })` runs a program in the sandbox, in a folder `cwd` inside a mount. It returns a run with `wait()`, `cancel()` and its output. See [Runs](/docs/developers/reference/context#runs). Inside a tool's function, the tool must be declared `mutating`.

The program sees the mounts the backend sees. It writes the `data` mount and the read-write mounts. It reaches:

- the hosts in `environment.network`, except from the function of a tool that is not declared `outbound`
- a host already allowed for its conversation
- every address while its level is Full access

It never reaches Hearthscale's port.

When the program ends, its level decides what the sandbox kept it from: Supervised asks the user, Auto sends it to the review, and Full access allows it. A folder that holds credentials or a browser profile stays refused at every level below Bypass all permissions. What is allowed reaches the later programs of the same conversation, or of the app outside a conversation, so run the program again.

While the user has your app at Bypass all permissions, its programs run outside the sandbox, with the user's own access and environment.

The program runs through `bash`, with each item of `argv` quoted. On Windows, that is the `bash` of Git for Windows. It starts with a small environment:

- Hearthscale's `PATH` and locale
- a home folder and a temporary folder for this run (`HOME` and `TMPDIR`)
- the proxy that holds its network to its hosts

Both folders go when the run ends, so keep what must last in the `data` mount. On Windows, `TEMP` and `TMP` name one folder that every fenced program shares, which is `/tmp` in Git Bash. Hearthscale removes what has been in it for more than a day when the fence starts.

## Limits of an environment {#what-an-app-cannot-be}

- **No server.** No release enforces `listen`, so a backend cannot open a port that other programs connect to.
- **No native binary.** A backend and a bundled MCP server are JavaScript on Hearthscale's engine. A manifest cannot name a program to install.
- **No way around the user.** A backend never receives Hearthscale's tokens or a path outside its mounts. It asks through `ctx.roots.request` and `ctx.ask`, and Hearthscale decides.
