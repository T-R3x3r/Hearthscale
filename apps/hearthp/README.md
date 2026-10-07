# hearthp — the platform daemon and the `hearthscale` CLI

One bundle with one entry. `hearthscale serve` runs the daemon in the
foreground; the commands that run alone read files or build packages; every
other command is a client of the running daemon, found through the
discovery file `<data>/hearthp.json`. `apps/platform` is its port to Rust,
which replaces it in one cutover.

```
hearthscale serve [--data-root <dir>] [--port <n>] [--dev]   run the daemon; --dev admits dev-links
hearthscale stop                                     ask the daemon to drain and close
hearthscale doctor                                   the daemon, its attachments, the apps, the models, the engine
hearthscale authority                                follow the authority log
hearthscale model role <kind> [card]                 the cards of a kind; set the role
hearthscale level [app] [level] [--confirm]          the permission levels; set one, bypass after --confirm
hearthscale account [link|unlink|cancel]             the account link and the account's computers
hearthscale connector login <id>                     sign an http connector in from a computer with no window
hearthscale chat <text>                              one completion on the chat model, streamed
hearthscale dev [dir]                                build a project outside it, dev-link the build, rebuild on change
hearthscale logs [app]                               follow the daemon's local log, or one app's or connector's lines
hearthscale pack [dir]                               the release zips, the tag and the consent facts
hearthscale publish [dir]                            pack, tag, push and create the GitHub release
hearthscale import <dir>                             write the app.json of an OpenAI plugin folder
hearthscale sandbox status|setup                     the fence's probe; the one elevated step
hearthscale fsck                                     check and repair a data root while no daemon runs it
```

```
src/
  boot/        paths, the format file, the lock, discovery, the log, the
               keychain, the storage floor, and the boot sequence
  authority/   the append-only authority log, attachments and their tokens,
               grants, levels, the principals and scopes a route admits
  session/     the JSONL session store and its index, the event bus, the
               prompt, the model view of a session, the one token estimator,
               the turn runner with its tool loop, roots, memory, skills,
               the asset store, compaction, forks, titles, the budget of a
               turn and its helpers' work, the helpers an agent starts and
               steers and `finish`, recovery at boot
  models/      the provider registry (this device's Server, paired Servers, Ollama,
               LM Studio, OpenAI-compatible endpoints), the cards per kind, one
               streaming completion, the jobs, the image describer
  identity/    the iroh dialer that reaches a paired Server, and the account link
  apps/        the app catalogue (the scan of <data>/apps, the dev-links,
               states, reviews, updates, quarantine), the host supervisor,
               the core's side of the app channel, the apps' sign-ins to
               their own services, the app tools the loop runs, and the
               settings the person set, kept in <data>/app-settings.json
  env/         the environment provider interface, the process provider that
               forks the app host, the per-app network relay, the OAuth steps
               connectors and apps share, sandboxed runs, the fence over the
               sandbox runtime, terminals, git
  tools/       the core tools: read, write, edit, find, grep, bash and
               bash_wait, exec and exec_wait, generate, ask, memory,
               workspace_open, and the bridge (tool_search, tool_call); the
               helper tools live in session/
  capabilities/ the catalogue of what apps offer each other: app tools, the
               tools their MCP servers serve, views and skills, connector
               tools, and what Marketplace listings promise; the search, and
               the listing a turn's prefix carries
  harness/     the dispatcher: the one path of every tool call, from a turn,
               a tool body, a view, a window or a backend, with the call it
               runs under, the schemas, the consent, the records and the
               results; the programs `exec` runs, each a QuickJS cell on a
               worker thread whose tool calls take that path; the commands
               `bash` runs, which run on in the background past their yield
  connectors/  the MCP servers: one connection each (tools with their
               annotations and visibility, `ui://` views, resources, form
               elicitation), an app's own `mcp` servers held while it is
               enabled, the files a person opened in an app, which its
               views read, write and watch, and the connectors: an http server by address, or a
               JavaScript entry in <data>/connectors/<id>/ run by the
               connector host in its own environment; the pinned tools, the
               attachments per app, the bulk card over new tools, and the
               OAuth relay
  market/      the catalogue this machine reads (the copy and the
               refresh), installs of packages and connectors with the
               recommended ids, and the updates of what it installed
  consent/     the ladder, the judge, the reviewer and the durable asks
  surface/     surface commands: a tool body drives a tab on the session's
               executor window; the executor binding and the one dispatch
               per command
  projects/    the project records and their folders under an app's workspace
  readers/     the file formats installed apps' backends read for the read
               tool, and their promotion
  surfaces/    the HTTP server and its route files: sessions, models, apps,
               the authority (asks, grants, levels, the sandbox setup), the
               assets, projects, memory, skills, readers, connectors, the
               capabilities, the Marketplace, the account, the files,
               repositories and terminals a window and its views read,
               with the path rule of those reads (a view reads only inside
               its app's mounts, and only a repository whose top lies in
               one), the files that answer before any token (an app's
               pictures, the design system's and the MCP Apps SDK's
               builds), the views: an app's `ui://` resources, the
               instances a window hosts for a tool result or a view
               surface in a tab, the calls a hosted view makes, a view's
               own calls under `/view/<instance>`, where the window's
               attachment calls the routes of the extensions its app's
               `uses` names as that app, in the `view` scope
               (`view-caller.ts`), and
               the chips of their context, which a view whose chip the
               person removed adds again only after a click in it,
               and the workspace: the report each window sends with
               `PUT /workspace`, kept per attachment and framed as
               `workspace.changed`, whose words a turn reads as a fenced
               block and whose window `workspace_open` reaches; an app's
               settings, the calls the shell makes of an app's own tools
               (quick actions, settings buttons, the `@` search of
               `/mentions`, which the accepted fact `mentions:<tool>` lets
               run at every level, and the previews of an open form's
               resources), and `/opens`: a file opened in the view
               surface that opens its extension, and a `hearthscale://open`
               link checked
  commands/    the CLI commands
```

`host/app-host.cjs` is the app host: plain CommonJS that runs outside the
bundle, under Node's permission model and inside the fence where the
machine runs Node in it. It gives a backend's `ctx` a gated namespace
(`store`, `events`, `models`, `jobs`, `roots` and the rest) only when the
manifest's `uses` names it, and `apps/channel.ts` refuses a call to a
namespace `uses` does not name. `ctx.settings` is on every backend and
refuses for an app that declares no settings.
`host/connector-host.cjs` is the same host for a
stdio connector and for an app's bundled MCP server: it runs the entry on
the standard streams and relays them over the app channel. A bundled
server's home folder is its app's data folder, the one folder it writes. `host/iroh-endpoint.cjs` is the iroh
dialer's worker. `host/program-worker.mjs` runs one program cell: QuickJS
compiled to WebAssembly, reaching nothing but the functions it is given.
`build.mjs` copies the four to `dist/host/`; the app UI kit's sheets and
fonts (`packages/app-ui/dist`), the MCP Apps SDK's browser build,
`mcp-apps.js`, and the views' sandbox proxy and first page to `dist/ui/`; and on
Windows the sandbox helper `srt-win.exe` to `dist/sandbox/`, all beside the
bundle.

In the workspace: `pnpm --filter hearthp cli <command>`, or
`node apps/hearthp/bin/hearthscale.mjs <command>` from any directory; both run
the TypeScript source through tsx.

## Traps

- The data root is per OS (`%LOCALAPPDATA%\Hearthscale\platform` on
  Windows); `HEARTHSCALE_DATA_ROOT` or `--data-root` points a scratch daemon
  elsewhere. A folder with files and no `format.json` of this format is
  refused: nothing is migrated. The format is its own number, apart from the
  session API's major, and stays under the key `api` in that file.
- The lock is an exclusive SQLite handle, so a second `serve` on the same
  root is refused with the holder's pid and port, and a dead holder leaves
  no stale lock.
- `pack` builds under the OS temp path, keyed by the project path, never
  inside the project folder. A bundled MCP server's entry below the
  package root carries its whole folder: the server reads the files
  beside it, such as its `ui://` documents. `pack` refuses an entry that
  imports, or requires by name, a Node built-in outside the contract's
  `SERVER_BUILTINS`; esbuild reads the entry with every import kept
  outside, so only the entry's own code counts.
- `import` runs each local MCP server of the plugin once to read its
  tools, as the connector host runs it: Node's permission model, the
  folder to read, a temporary home as its working folder. A server that
  fails there fails in the platform too.
- An attachment token lives in memory for one boot, so every surface
  registers again after a restart; a client that carries an old token gets
  `unauthorized`, logged once per token.
- `serve` in the workspace runs the source through tsx; the desktop spawns
  the esbuild bundle `dist/hearthp.mjs`, so a daemon change reaches the dev
  desktop only through `pnpm --filter hearthp build` (the desktop's `dev`
  script runs it).
- The fence's probe runs two shell tries inside the fence and outside it,
  and reports `enforced` only when both reach their target outside and
  neither inside. Inside Git Bash `cmdkey /list` needs `MSYS_NO_PATHCONV=1`
  or `/list` becomes a path, and a fenced `curl` answers the fence proxy's
  403 with exit code 0, so the port try reads the HTTP status.
- The data root's own entries are deny-read and deny-write at every level
  below Bypass all permissions, except `workspace`, where agents work, and
  the memory stores under `roots`, which the memory tool writes;
  `protectedDataRootEntries` in `boot/paths.ts` is that list.
- Every attachment lives while its event stream is open; a client that
  registers and never opens the stream is ended after the 10 s grace, and
  its token answers `unauthorized` from then. A terminal belongs to the
  attachment that opened it and closes with it; every other attachment
  gets `terminal.bound` on its routes.
- Assets are content-addressed under `assets/<xx>/<sha256>` with their rows
  and references in `assets.db`; a session's delete releases every
  reference it holds, and the bytes go with the last reference. The bytes
  are written before the row, so a crash between the two leaves a file
  with no row, which `fsck` reports and the boot's sweep removes.
- `fsck` refuses to run while a daemon holds the root's lock; it rebuilds
  `index.db` from the session folders, so references, which live in
  `assets.db`, survive the rebuild.
- The app channel is a named pipe on Windows and a socket in the temp
  folder elsewhere, created by the host and connected by the core, because
  the Windows fence blocks every loopback socket, and only the host's own
  listener crosses it. The pipe's name crosses as a plain word: a path in a
  fenced command's environment loses its backslashes on the way through
  the shell.
- The fence forwards no environment to a fenced child. Everything a host or
  the Node probe needs, `ELECTRON_RUN_AS_NODE` included, rides inside the
  command line as shell assignments.
- The fence's read grants are ACL stamps on Windows. A stamp on a tree
  every local account already reads (`Program Files`, `ProgramData`,
  `Windows`) fails without an administrator, so the helper tries each read
  grant and goes on past one that fails. Before every run the helper
  compares the file ids of what it stamped (`holder_current`), so a folder
  removed and made again gets its grant on the next run.
- A change to an app's `app.json`, `backend.js`, `views/` or `assets/`,
  or under the top-level file or folder that holds a packaged view
  surface or a bundled MCP server's entry, is an update,
  which stops the host and ends the app's turns with `app_update`; a
  change under `prompt/` or `skills/` only moves the revision, which the
  next turn adopts.
- On Windows node-pty ends a terminal by forking its
  `conpty_console_list_agent.js` on `process.execPath`. Electron's
  node-mode start wraps `child_process.fork` to add `ELECTRON_RUN_AS_NODE=1`,
  so the helper runs as Node, never as an Electron app. Its "AttachConsole
  failed" in the log is the helper finding the shell already gone, and is
  harmless.
- The close fits `SHUTDOWN_MS` from the contract, which the desktop also
  waits before it kills the daemon's process tree: the drain takes all of
  it but `TEARDOWN_MS`, and every later step is bounded and logged as
  `closed <step>` or with what stopped it.
