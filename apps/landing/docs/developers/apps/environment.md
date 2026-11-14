---
title: Environments
description: Choose an app environment, declare network access and run services or programs from your backend.
---

Declare an environment for backends, local views, web surfaces and bundled
MCP servers. A remote `ui://` view alone needs none, unless it reaches hosts:
then the environment names them in `network`.

```json
"environment": { "kind": "process", "network": ["api.example.com"] }
```

Apps are unavailable where Hearthscale cannot enforce their requirements.

## Environment kinds {#the-kinds}

| Kind      | What it is                                                                                                                                              |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `process` | On this device, inside the sandbox where it is configured. The code reaches the app's mounts and the hosts the manifest names.                          |
| `vm`      | A separate virtual machine. Not implemented in this release: an app that declares it is unavailable, with the reason `the vm environment is not built`. |

Process backends and bundled servers run in separate V8 isolates in one
fenced worker, outside the daemon. They access resources through platform
APIs. See [backend globals](/docs/developers/reference/context#engine) and
[bundled server APIs](/docs/developers/apps/mcp#bundled). Views use sandboxed
frames with the same declared hosts.

## Check what the environment enforces {#what-the-environment-enforces}

```sh
hearthscale doctor
```

```text
environment process: files true, network true, children true, listen true
```

The command reports missing enforcement and its reason. The app's
**Sandbox** settings row shows the same status.

| Enforcement | Meaning                                                                                                                        |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `files`     | The app's code reaches files only in the app's package, to read, and in the app's mounts. It writes only to read-write mounts. |
| `network`   | The backend reaches only the hosts in `environment.network`, through Hearthscale's relay.                                      |
| `children`  | A program the backend runs is fenced too.                                                                                      |
| `listen`    | The backend takes connections only on the ports in `environment.listen`, on `127.0.0.1`, through Hearthscale's relay.          |

## The sandbox on Windows, Linux and macOS

Windows uses a Windows container from Microsoft's MXC, which needs Windows 11
24H2 with the August 2026 update or later. Linux uses a bubblewrap container
from MXC, with Landlock and seccomp inside it; macOS uses `sandbox-exec`.
Processes can read system folders. Access to home folders, temporary folders
and other drives is limited to grants.

Without a fence, backends run unfenced. Apps declaring network hosts or
listening ports and connectors running from folders become unavailable;
bundled MCP servers do not start.

## Python in commands {#python}

On Windows and Linux, every command your agent and your backend run finds
Python 3.14 first on the path, as `python` and `python3`, with uv and these
packages: NumPy, pandas, Matplotlib, Pillow, openpyxl, XlsxWriter,
python-docx, python-pptx, pypdf, pdfplumber, Requests, Beautiful Soup and
tabulate. Matplotlib draws into files, and text is UTF-8. The agent's
[`python` tool](/docs/developers/apps/agent#python) runs code with the same
Python.

Each app has one Python environment over that Python, which Hearthscale
keeps outside the app's data folder. A package that `pip install` adds stays
for the app's later commands. A command reaches `pypi.org` and `files.pythonhosted.org` as it
reaches any other host, under the app's
[permission level](/docs/developers/apps/permissions#levels). The
environment is removed with the app and left out of a
[backup](/docs/developers/reference/cli#backup). Where it cannot be made,
`python`, `python3`, `pip`, `pip3` and `uv` say why and fail, and every
other program runs.

In the Windows sandbox, `asyncio` and the libraries built on it hang until a
Windows update fixes that, and a program cannot listen on a port, so a
Jupyter kernel or a local web server does not start. `shutil.disk_usage` of a
drive's root fails. No Python ships for macOS.

## Declare network hosts {#network}

Hosts cover backends, bundled servers, views and web pages. Users review
each host when enabling the app:

- `api.example.com`: every port.
- `example.com:8443`: that port only.
- `*.example.com`: subdomains at any depth, excluding the bare domain.
- `*`: all public hosts; it must stand alone.

Use names or IPv4 addresses without schemes or paths. Local and private
network hosts require explicit entries; wildcards do not grant them.

`ctx.net` uses Hearthscale's relay. Calls inside tools require `outbound: true`.
Without a declared or granted host, a declared port or `net.ask` in `uses`, its
calls reject with `capability.denied`. The relay always refuses the platform's own port.

## Reach a server the user names {#hosts-the-user-names}

Some servers are known only to the user, such as a calendar server on a home
NAS or a self-hosted service. Add `"net.ask"` to `uses`, let the user type the
address in your view, and ask for it from the tool the view calls:

```javascript
const allowed = await ctx.net.ask({
  host: 'nas.local:5232',
  purpose: 'Your calendars on your NAS',
  tls: true,
});
if (allowed) {
  const answer = await ctx.net.fetch({ url: 'https://nas.local:5232/' });
}
```

Hearthscale shows a card at every permission level, because only the user can
name the server. It asks only inside a call that a user's click started; at
other times the call is refused. When the user allows the host, the grant
lasts, your backend reaches the host at once, private and local addresses
included, and the next `ask` for the same host answers `true` without a card.
The user can remove the grant in Settings.

Hearthscale reaches the host only after the user allows it. With `tls: true`,
it then looks at the certificate the server presents on that port, 443 if you
name none. If no authority the system trusts signed it, a second card shows
its SHA-256 fingerprint, and allowing it trusts that certificate for the host;
if the user refuses it, `ask` answers `false`. When the server gets a new
certificate, requests fail until you ask again and the user accepts the new
one.

## Keep the backend running (`lifetime`) {#services}

```json
"environment": { "kind": "process", "lifetime": "service" }
```

Services start on enablement and daemon startup. They stop on disablement,
quarantine or daemon shutdown. A mount change restarts a service at once. A
service that crashes starts again after one second; if it keeps crashing, the
pause doubles each time, up to five minutes.

Without `lifetime`, an idle backend stops after one minute without active
calls. Three crashes in five minutes quarantine an app, except development-linked apps.

## Take connections from programs (`listen`) {#listen}

A service can take connections from other programs on the same device, such
as a tool that speaks its protocol. Declare each port:

```json
"environment": { "kind": "process", "lifetime": "service", "listen": [4318] }
```

Then listen in `activate`:

```javascript
const listener = await ctx.net.listen(4318, (connection) => {
  connection.on('data', (bytes) => connection.write(bytes));
});
```

Hearthscale opens the port on `127.0.0.1` itself and relays each connection as
a [connection](/docs/developers/reference/context#connections). Programs on other
devices cannot reach it, and the backend cannot listen on a port the manifest
does not declare. Users review each port when enabling the app.

A manifest cannot declare 7283, 11434 or 1234: the Hearthscale Server, Ollama
and LM Studio serve there, and Hearthscale sends them prompts and the Server
its token.

Set a connection's hooks in the callback: they receive every byte from the
first. `listener.close()` stops new connections and keeps the open ones. A port
another program holds fails with `listen EADDRINUSE`. The port closes when the
backend stops.

## Run programs from the backend (`exec`) {#running-programs}

Declare `exec` in `uses`; tools starting programs must also be `mutating`:

```javascript
const run = await ctx.exec.run(['ls', '-l'], { root: 'data', path: '' }, { wall: 30000 });
const { exitCode, output } = await run.wait();
```

`cwd` identifies a mounted folder; `wall` is the time limit in milliseconds.
The returned run supports waiting, cancellation and output events.
See [Runs](/docs/developers/reference/context#runs).

Programs read mounts and write read-write mounts, including `data`. They can
reach declared hosts unless their tool has `outbound: false`, plus hosts
already approved for the conversation. Full access permits every address
except Hearthscale's port.

After a blocked attempt, Supervised asks, Auto reviews and Full access allows
additional access. Credential and browser-profile folders remain protected
below Bypass. Allowed access applies to later runs in the conversation, or
the app when no conversation exists. Retry the program to use it.

Programs run through `bash` (on Windows, the shell that ships with Hearthscale), with quoted arguments.
Their environment contains Hearthscale's PATH and locale, per-run HOME and
TMPDIR folders, and the network proxy. Per-run folders are deleted on exit;
save persistent files in `data`.

Bypass runs programs with the user's own access and environment, outside the sandbox.

## Limits of an environment {#what-an-app-cannot-be}

Backends cannot ship as native binaries, and they listen only on the ports
`environment.listen` declares. They receive no platform token or access
outside mounts. Request folders through
`ctx.roots.request` and handoffs through `ctx.ask`.
