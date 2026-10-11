---
title: Environments
description: Choose an app environment, declare network access and run services or programs from your backend.
---

An app's backend and its bundled MCP servers run in an environment: a boundary Hearthscale enforces around the app's code. Declare `environment` if your package includes a backend, a local view file, a web surface or a bundled MCP server. Omit it otherwise; a remote MCP `ui://` view alone does not require one.

```json
"environment": { "kind": "process", "network": ["api.example.com"] }
```

Your manifest selects the environment kind. Hearthscale checks what that environment can enforce on the current computer. If it cannot meet the manifest's requirements, Hearthscale marks the app unavailable and shows the reason.

## Environment kinds {#the-kinds}

| Kind      | What it is                                                                                                                                              |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `process` | On this computer, inside the sandbox where it is configured. The code reaches the app's mounts and the hosts the manifest names.                        |
| `vm`      | A separate virtual machine. Not implemented in this release: an app that declares it is unavailable, with the reason `the vm environment is not built`. |

Every release runs `process`.

In `process`, Hearthscale runs every app's backend and bundled MCP servers in one worker process inside the fence. Each runs in a separate isolated JavaScript engine, never in the daemon. Each isolate accesses files, sockets and programs through the platform APIs rather than opening them directly. See [the engine](/docs/developers/reference/context#engine) for what a backend runs with, and [a bundled server](/docs/developers/apps/mcp#bundled) for what a server runs with.

Views run in sandboxed frames in the desktop window and use the same declared network hosts. See [the network of a view](/docs/developers/views/context#network).

## Check what the environment enforces {#what-the-environment-enforces}

```sh
hearthscale doctor
```

```text
environment process: files true, network true, children true, listen false
```

`hearthscale doctor` reports what the environment enforces on this computer. Where the network is not enforced, the line ends with the reason, such as `no fence is enforced on this machine`. The **Sandbox** row on the app's settings page shows the same in plain words.

| Enforcement | Meaning                                                                                                                          |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `files`     | The app's code reaches files only in its package, to read, and in its mounts. It writes only its read-write mounts.              |
| `network`   | The backend reaches only the hosts in `environment.network`, through Hearthscale's relay.                                        |
| `children`  | A program the backend runs is fenced too.                                                                                        |
| `listen`    | Whether the environment supports opening a listening port. This release reports `false`; backends cannot listen for connections. |

## The sandbox on Windows, Linux and macOS

On Windows, the fence runs every process as Hearthscale's sandbox account, with file permissions and a network fence. The user creates the sandbox account in a single setup step requiring administrator access, during onboarding, under **Settings → Permissions**, or with `hearthscale sandbox setup`. Restart Hearthscale to apply it. Folder permissions remain on that account until the corresponding app or conversation is removed. As a result, a sandboxed process on Windows can access folders granted to other sandboxed processes.

On Linux, the fence is bubblewrap with Landlock and seccomp. On macOS, it is the system's `sandbox-exec`. On both, a process reads the system's folders. In the users' home folders, the temporary folders and other drives, it reaches only the folders it was given.

On a computer where the fence is not set up, backends run unfenced, and the settings page says so. There, an app that lists hosts in `environment.network` is unavailable, and so is a connector that runs from a folder. An app's bundled MCP server does not start.

## Declare network hosts {#network}

`environment.network` lists the hosts the app may reach: its backend, its bundled MCP servers, its views and its web pages. Each host appears on the enable card for the user to approve.

- `ctx.net.fetch` and `ctx.net.connect` go through Hearthscale's relay. The relay refuses any other host. It also refuses Hearthscale's port on this computer, even when you list `localhost`.
- Calls inside a tool function require `outbound: true`.
- A backend with no `network` reaches nothing through the relay, and `ctx.net` is absent.

Programs started by the backend can reach the declared hosts unless the calling tool has `outbound: false`. They can also reach hosts already allowed for their conversation. At Full access, they can contact any address except the platform's own port.

Declare a host by its name or its IPv4 address, with no scheme and no path:

- `api.example.com`: every port of that host.
- `example.com:8443`: one port.
- `*.example.com`: its subdomains at any depth. List `example.com` as well to reach the domain itself.
- `*`: every host, for an app such as a browser. It stands alone in the list.

For addresses on this computer or the local network, list the host explicitly. Wildcards such as `*` and `*.example.com` do not grant access to those addresses.

## Keep the backend running (`lifetime`) {#services}

```json
"environment": { "kind": "process", "lifetime": "service" }
```

`lifetime: "service"` keeps the backend running with no view open and no call in flight. Use it for a watcher, a scheduler, or anything that acts on a timer. The enable card lists this lifetime for the user to approve.

- A service starts when the app is enabled, and each time the daemon starts.
- It stops when the app is disabled or quarantined for crashing, and when the daemon shuts down.
- Changes to its mounted folders and process exits also stop it. It restarts when next needed or when an app's state changes.

Without `lifetime`, Hearthscale stops the backend after a minute with no call in flight, and starts it again when it is next needed.

An unexpected backend exit counts as a crash. Three crashes in five minutes quarantine the app, unless you linked it with `hearthscale dev`.

## Run programs from the backend (`exec`) {#running-programs}

```javascript
const run = await ctx.exec.run(['ls', '-l'], { root: 'data', path: '' }, { wall: 30000 });
const { exitCode, output } = await run.wait();
```

Add `exec` to `uses` to call `ctx.exec.run(argv, cwd, { wall })`. It starts a program in the sandbox, with `cwd` identifying a folder inside a mount. `wall` is a time limit in milliseconds; the example uses 30,000 ms (30 seconds). The returned run provides `wait()`, `cancel()` and output events. See [Runs](/docs/developers/reference/context#runs). Inside a tool's function, the tool must be declared `mutating`.

The program can access the backend's mounts and write to `data` and other read-write mounts. It can contact:

- hosts in `environment.network`, unless the calling tool has `outbound: false`
- hosts already allowed for its conversation
- every address while its level is Full access

Sandboxed programs cannot reach the platform's own port, including at Full access.

After the program ends, Hearthscale handles any access blocked by the sandbox according to the permission level: Supervised asks the user, Auto reviews the request, and Full access allows it. A folder that holds credentials or a browser profile stays refused at every level below Bypass all permissions. Allowed access applies to later programs in the same conversation, or to the app's later programs when there is no conversation. Run the program again to use it.

While the user has your app at Bypass all permissions, its programs run outside the sandbox, with the user's own access and environment.

Programs run through `bash`, with each item of `argv` quoted. On Windows, that is the `bash` of Git for Windows. Sandboxed programs start with a limited environment:

- Hearthscale's `PATH` and locale
- a home folder and a temporary folder for this run (`HOME` and `TMPDIR`)
- a proxy that restricts network access to allowed hosts

The per-run home and temporary folders are removed when the run ends. Save persistent files in the `data` mount. On Windows, `TEMP` and `TMP` name one folder that every fenced program shares, which is `/tmp` in Git Bash. Hearthscale removes what has been in it for more than a day when the fence starts.

## Limits of an environment {#what-an-app-cannot-be}

- **No server.** The environment does not support `listen`, so a backend cannot open a port for other programs to connect to.
- **No native binary.** A backend and a bundled MCP server are JavaScript on Hearthscale's engine. A manifest cannot name a program to install.
- **Access requires a grant.** A backend never receives Hearthscale's tokens or a path outside its mounts. It asks through `ctx.roots.request` and `ctx.ask`, and Hearthscale decides.
