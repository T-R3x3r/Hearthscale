# platform — the platform daemon

A Cargo workspace of its own. `hearthp` is the platform daemon and the
`hearthscale` command: it keeps the data root, hosts the apps and serves
the session API every surface speaks.

```
contract/    the wire types (serde + schemars), the source of the platform
             half of `packages/contract`: the session log's Entry union,
             the authority log, grants, levels, the attachment, /hello,
             the discovery file, the error shape, the event stream, assets,
             the app manifest and its record, the routes' bodies and
             answers, what the harness sends a model, what an app's
             backend reaches through `ctx`; `emit` writes the one JSON
             Schema document of them all and the manifest's published
             schema
ports/       the traits the crates reach the daemon through: the local log,
             and the ten the harness runs on (session log, models, tools,
             agents, capability index, policy, sandbox, cells, outlet,
             workspace)
toolkit/     the helpers the tools and the platform share: atomic writes
             and Node's error words, paths, ids, JavaScript's string rules,
             JSON Schema checks, the edit match and the folder walk
extract/     the text of PDFs (lopdf), Word documents, workbooks
             (calamine) and presentations as numbered pages with labels:
             each page of a PDF, the pages Word broke when it saved the
             file, each sheet with its cells named, each slide with its
             notes, read in a child process of the running program with
             its memory and time bounded; a password, a damaged file or
             one that unpacks or reads past its limits is an error in
             words
harness/     the agent loop behind the ports only: turns, the dispatcher
             every tool call takes with its consent check, the prompt and
             its fences, compaction, budgets, skills with the ones apps
             add while they run in `app-skills/`, memory, helpers, the
             commands `bash` starts, the programs `exec` runs, titles,
             recovery, and the core tools
sessions/    the routes under /sessions, /assets, /memory and /skills
store/       the JSONL session store and its SQLite index, the global
             sequence, the content-addressed assets and the data-root lock
authority/   the authority log, attachments and their tokens, grants,
             levels, principals and refusals, and the OS keychain
api/         the HTTP layer: the Host check, CORS, authentication, the
             one error shape, /hello, the attachments, the authority log,
             the grants, /shutdown, the event bus and GET /events
consent/     the policy port: the ladder every call of a turn climbs at
             its app's level, the cards in a conversation and outside one
             and their answers, the grants a yes mints, the levels with
             GET and PUT /levels, Auto's judge (tree-sitter-bash and
             its rule table, checked at boot) and reviewer
apps/        the manifest read and checked against the generated schema
             and the checks that are code, the consent facts, the
             catalogue of installed folders and dev-links with its folder
             watch and its lifecycle, the capability bus, settings,
             projects, readers, the triggers with their holders, the
             person's keys and the inbound secrets in `triggers.json`,
             their alarms in `alarms.json` and folder watches in
             `folder-watches.json`, the events one app publishes to
             another's triggers, the Marketplace's client, the calls a
             window makes of the apps' tools, file opens and deep links,
             the files and assets one app hands another, each handed
             grant kept with its giver in `hands.json`, and their
             routes; what it reaches of
             the backends and of the MCP side are two traits the JS host
             and the MCP crate implement
models/      the model registry (providers.json, this device's Server, a
             paired Server dialled over iroh, which an ask on the knock
             protocol has show its request again, the Servers of the
             linked account as paired Servers that come and go with the
             directory, Ollama and LM Studio found on
             their ports, OpenAI-compatible records), roles and app cards,
             the OpenAI v1 client, jobs (the Server render jobs it follows,
             kept in renders.json, cancelled at the next start when the
             daemon stopped following them), the transcription streams an
             app's backend opens on a Server and a window's dictations, the
             listener of the Servers on this device's network over mDNS,
             which advertises nothing, and the routes under /models, this
             device's Server's usage data, the Servers nearby, each
             Hearthscale Server's Discover, the Servers on other devices
             this device manages and the window's relay of their
             management routes, its body and answer streamed, among them;
             and the model API, off until the person turns it on in
             `model-api.json`: a listener on 127.0.0.1:7286, held from
             every fenced process, that takes its token from the keychain
             as a bearer token or `x-api-key`, lists the chat models of
             the Hearthscale Servers this device uses at `/v1/models`, each
             under an id of its own, and sends `/v1/chat/completions`,
             `/v1/messages`, `/v1/messages/count_tokens` and
             `/v1/responses`, a body of at most 50 MiB, to the Server of
             the model a request names, with that model's id there,
             streaming the answer back as it came; with the routes under
             `/model-api`, which no view reaches. A model takes its id the
             first time the model API names it: its name in lower case,
             each run of characters other than ASCII letters, digits, `.`
             and `_` one hyphen, then, for a model on another device, `@`
             and that device's name made the same way (`qwen3.5-2b`,
             `qwen3.5-2b@desk`), with `-2`, `-3` and on before the `@`
             where another model holds the id. `model-api.json` keeps
             every id with the card it names, so an id names the same
             model across restarts, new models, reconnects and a device's
             new name, and a request for a model whose device is off is
             answered 503 with that device's name; while the file cannot
             be read, the model API stays off and gives no id, so nothing
             writes over it, and it reads the file again at each state
             and switch; beside it, in
             `coding_tools.rs`, the one table of the coding tools
             `hearthscale launch` starts, with what each one gets: its
             variables, the variables kept from it and its arguments, the
             token in its environment alone
net/         the connections the platform makes: the HTTP client, over TCP
             or over one iroh connection, and the iroh dialer that reaches
             a peer by its endpoint id from one endpoint per key, which
             the model registry's paired Servers and the command line's
             devices share
fence/       the fence: the probe, each fenced command's policy and the
             refusals it read, the approvals of a scope, the proxy (HTTP
             and SOCKS5) every fenced process reaches the network through,
             the relay an app's backend reaches it through, which also
             listens on the loopback ports an app's manifest declares, the
             pinned downloads the platform makes itself, and the sandbox of
             each system: on Windows and Linux Microsoft's MXC, through the
             `hearthscale-fence` program built beside `hearthp`, and on
             Linux Landlock and seccomp too, with `hearthp` itself as the
             first program inside; on macOS sandbox-exec with a profile
             written for each command
jshost/      the JS host, the daemon's side: the worker process, started
             inside the fence, and one channel per isolate in it; the app
             backends' lifecycle (started on the first call, stopped idle
             unless a service, restarted on a new mount, and a service
             also after a crash, with a pause that doubles while it keeps
             crashing); the methods a backend's `ctx` reaches, each gated by `uses` and the calling
             body's flags; the tool port that sends an app's tool calls to
             its backend; the cells `exec` programs run in; the surface
             commands a backend sends the session's window; and the bundled
             MCP servers, each an isolate whose files, modules and fetch
             the daemon answers
jshost/worker/  `hearthscale-jshost`, the worker process: every V8 isolate
             (`deno_core`) of the backends, the programs and the bundled
             MCP servers, each on a thread of its own, with a heap cap and
             an array-buffer cap of an eighth each of the memory the machine
             has available when the isolate starts, reaching the daemon only
             through its channel; it is built beside `hearthp`
files/       the routes under /fs and /vcs: a folder's listing, a file's
             head and bytes, the composer's search, and what `git` says
             about a repository, a branch's commits and one commit's
             change among it, with the deny-read set and, for a view, its
             app's mounts
terminals/   the person's own shell on a pseudo-terminal (portable-pty,
             ConPTY on Windows) and the routes under /terminals: the byte
             stream with its keepalive and bound queue, and a view's open
             and lines at its app's level
views/       the views a window hosts: a view's document and what it may
             reach, the instances a window mints, a view's calls with the
             click rule, the resources it reads, writes and watches (assets,
             files opened in its app, its source's MCP resources), its
             chips with the removal rule, its messages and uploads, its
             store, and the window's calls on a view's behalf under
             /view/<instance>, each route opened by its app's `uses`;
             beside them, the workspace each window reports with
             PUT /workspace, and the previews of an open form under
             /asks/<id>/previews
peers/       rooms for apps over iroh and the routes under
             /apps/<id>/rooms: a room opened on an endpoint of its own,
             with a key made for it, that accepts only the room's protocol
             and relays its members' messages; a room joined by its ticket
             from an endpoint that accepts nothing, whose place the member
             keeps in `rooms.json` and takes up again after a drop or a
             restart; no message kept
remote/      the platform's API over iroh for paired devices, while the
             person's switch in `remote-control.json` lets paired
             devices control this one, off until they turn it on: an
             endpoint with a key of its own, found on the network over
             mDNS, that serves the router to each device in
             `paired.json`, request by request while it stays paired, and
             to any other device `POST /pair`, whose card only a window
             here answers, one pairing card at a time and one pairing
             request of any device every 30 seconds; the routes under
             /remote; the list of the devices this one drives,
             `remotes.json`. The key is this device's endpoint id on
             both sides: the command line dials the devices it drives
             with it
index/       the device's index: the places in `places.json` (folders the
             person added or an app asked for, or every fixed drive, with
             the exclusions of `exclusions.json`); `files.db`, derived
             from them and rebuilt when its format changes, with every
             file's name, the words of the files it reads as passages in
             FTS5, and their vectors from the device's embedding model on
             a Hearthscale Server; `search.db`, the documents apps put;
             the words, meanings and pages queues (the last has the vision
             model read pages with no text, in the background on a
             graphics card, else for a place the person asks for), which
             pause for a turn, on battery and for battery saver; the watches, the 30-minute sweep and the walk
             after a resume; the meanings in memory as int8, or bits with
             a rescore below 10 GB; the search that fuses both stores,
             filtered by what its asker may read now; the routes under
             /index. `HEARTHSCALE_DRIVES` names folders that stand for the
             device's drives, for a scratch daemon
sensors/     the broker of the person's sensors and actions: the
             device the last window reported, each request it sends that
             window, the uses that run now, the log in `sensors.jsonl`,
             the one switch in `sensors.json`, the last reported region
             in `region.json`, and the routes under
             /sensors
mcp/         MCP: the client of every MCP server (`rmcp`), a bundled one
             on its isolate's standard streams and a remote one over
             Streamable HTTP; the connectors, installed once and attached
             per app, with their pins and the review of tools that change,
             and kept loaded for an app's agent where the person says so;
             an app's own `mcp` servers, with their sign-ins and the review
             of their changed tools in `app-servers.json`; the OAuth of the
             http connectors, from their discovery or their package's own
             endpoints, and of the person's OAuth accounts; the accounts
             (`accounts.json`), attached to apps by `account` grants; the
             catalogue entries of their tools, the calls of them, their
             `ui://` views, the routes under /connectors, /accounts, /apps/login and
             /apps/:id/servers, and a server read once, outside any
             connection, for `hearthscale import`
account/     the account link and the routes under /account: the state
             answered offline, a link signed with the machine's iroh key
             and proved with PKCE, its poll until the approval, the device
             token in the keychain, the directory read every five minutes
             and whenever a surface asks, and kept, its Servers but this
             device's own handed to the registry as account providers,
             each kept until two background reads in a row miss it (the
             first read after the start counts as one), when one the
             directory added leaves and one the person added stays theirs,
             the unlink, and, on the installed data root alone, the
             companion sync that keeps this device's own Server on the
             same account as the platform's partner, linking or unlinking
             either side over the Server's loopback plane with no browser,
             its last reading of the two links, the Server's key and a
             fingerprint of the platform's token kept in `companion.json`.
             A linked Server that is not the platform's partner is linked
             again in place, keeping its link until the new one completes;
             a Server set up again with a new key is a new Server, which
             replaces the old one as the platform's partner. Partners are
             what the directory says once it was read, and only a read
             since the last round lowers them. This device's own
             Server is the holder of the key in its data folder's
             `device.key`: the sync acts only on an answer signed with it
hearthp/     the binary and the `hearthscale` command: `serve` boots the
             data root, builds the crates, runs the harness on the ladder
             and serves the api's router, `--dev` admitting dev-links;
             `sandbox`, `fsck`, `logs`, `pack`, `publish`, `import`,
             `backup`, `restore` and `pair` with an endpoint id run alone,
             `backup` and `restore` carrying a profile, the data root and
             the `shared` settings, to another device without this
             device's discovery, lock, logs, runs, staging, pairings,
             the remote control switch, the model API's switch, the
             companion sync's reading,
             rooms, triggers, render jobs, sensor log, walkthroughs and
             Server start, and without its keychain secrets; `restore
             --replace` puts the profile it replaces aside; `launch`
             starts a coding tool of that table in the person's terminal
             on the model API, set up by its environment and command line
             alone, so no file of the tool changes; every other
             command attaches to the running
             daemon through the discovery file and the bootstrap token, or
             with `--on` to a paired device's daemon over iroh as its
             peer, its requests sent straight over the connection with no
             loopback listener. Its build places beside it the kit every
             view loads, as `ui/`, and esbuild, which `pack` and `dev`
             bundle with and `pack` reads a bundled MCP server's imports
             with, refusing each Node built-in that `jshost`'s module
             loader refuses and each name imported from a built-in that
             its module does not export. On Windows the build embeds the
             version information the firewall dialog names the program by
scripts/     the contract pipeline's Node half (its own npm package): the
             generated `packages/contract/src/platform.ts`,
             `packages/contract/src/names.ts`,
             `apps/landing/public/app.schema.json` and
             `apps/api/src/routes/market.components.json`, and their check
```

```
cargo build --release                        # target/release/hearthp(.exe)
cd scripts && npm install && npm run contract
```

`npm run contract` runs `emit` into `target/contract/`, compiles its one
document with json-schema-to-typescript into
`packages/contract/src/platform.ts`, each definition one exported type of
the same name, formats it with the repository's prettier, writes the
names of the crate's `names` module to `packages/contract/src/names.ts`,
and copies the manifest's published schema to
`apps/landing/public/app.schema.json` and the Marketplace entry's
schemas, which the api's `/openapi.json` serves, to
`apps/api/src/routes/market.components.json`. Two Rust types of one
name fail `emit`. `npm run contract:check` writes
nothing and exits 1, naming each committed file that differs from what the
Rust types make; run it after a change to the `contract` crate.

The integration suite starts the release build as the daemon and as
every CLI command:

```
cd integration-tests
node --experimental-transform-types --no-warnings --test tests/platform/00-smoke.test.ts
```

## A module's routes and events

A module crate exposes an axum `Router` with its own state and no
fallback. `hearthp`'s boot adds it, one line per module, to one of three
routers: `open`, whose routes answer before any token (the kit under `/ui`,
an app's files under `/apps/<id>/ui`, and the bytes of the assets a hosted
view reads under `/apps/<id>/views/<instance>/assets`, which `views::routes`
hands back beside its own); `reachable`, the routes a view
may reach, which `views::routes` serves as they are and under
`/view/<instance>` (`.nest("/models", models::routes(..))`); and
`modules`, every other one. `api::router` puts every route of `modules`
behind the authentication, so a handler reads
`Extension<authority::principals::Caller>`, and an unknown path or method
answers `unauthorized` or `not-found`. A crate raises events through a callback it takes at start; boot
wires it to `EventBus::emit`, the one funnel every stream reads.

## Traps

- `deno_core` is pinned with `=`: its API moves between releases, and the
  `v8` crate it pulls downloads a prebuilt library of about 40 MB on a
  clean build, which `RUSTY_V8_ARCHIVE` can name instead.
- `hearthp`'s build script downloads esbuild's program for the target
  from npm, checks it against the digest pinned in `hearthp/build.rs`,
  and writes it beside `hearthp`, so a release ships it from there. The
  CLI drives it over its service protocol (`esbuild_client`), which
  refuses a program of another version than the one `bundle.rs` names:
  a bump changes both files, and the digests.
- A command that acts and then waits for the card or the event its act
  raises opens its event stream first: the daemon follows its bus for a
  stream before it answers the stream's request, and an event before
  that is lost.
- The worker's standard output is its channel to the daemon: nothing in
  it prints there but the writer thread, and an isolate's `console`
  reaches the log through an op.
- An isolate's requests wait on an async op for their answers, not on a
  promise its own code resolves: a program's top-level await that waits
  on nothing deno_core knows of ends with "Top-level await promise never
  resolved".
- A program's calls are ordered when the worker hands them over, before
  their futures run, so calls that change something keep the order the
  program made them in.
- A server's `require`, module resolution and sync `fs` block its isolate's
  thread on the daemon's answer, which the worker's reader hands straight
  to the waiting op (ids from 2^31 up), because a blocked isolate cannot
  read its inbox: a daemon handler of a server never waits on that isolate.

- A connector's entry imports the MCP SDK and zod the platform lends it:
  `mcp` copies them into `<data>/connectors/.sdk` from the
  `node_modules/@modelcontextprotocol/sdk` it finds upward from its own
  program's folder (the workspace's root in a build), so a release ships
  that tree beside `hearthp`.
- `rmcp` sends the `initialize` handshake of 2025-11-25 and reads each
  answer into its own types before the platform reads it as JSON: what the
  platform reads (a tool's annotations and `_meta`, the content parts, the
  structured content, a resource's `_meta`) is in them, but a content part
  of a kind `rmcp` does not know fails the whole answer.

- On Windows a fenced command starts through
  `target/release/hearthscale-fence.exe`, built beside `hearthp`, and runs
  through the shell in `target/release/shell`, which
  `tools/release/shell.mjs` makes: a stock Git Bash does not start in a
  container. Its checks run only from a shell outside Claude Code's sandbox.
  The shell's `usr\bin\bash.exe` finds `ls`, `grep` or `git` only on the
  path, so a run outside the fence starts from `fence::runs::unfenced`,
  which puts the shell's two folders first.
- An app's commands, through `bash` and an app's programs, find the Python
  that `tools/release/python.mjs` places in `target/release/python`, and
  over it the app's own environment, `<data>/python/<app>/env`, with its
  caches in `<data>/python/<app>/cache`. The environment is outside the
  app's data folder, which the backend writes with no fence, because a
  command outside the fence finds its programs first on the path.
  `fence/src/python.rs` makes it with the shipped uv when it is missing or
  was made over another version of Python, and points it at the shipped
  Python again, with its packages, when that Python moved: an AppImage
  mounts at a new folder at each start. pip installs into it; uv installs
  the base packages into it again, because it does not read the packages of
  the Python under it. The bytecode of the shipped Python checks no source:
  an install does not keep the files' times.
- A Windows container cannot enter a folder it only reads, and `git` enters
  its work tree, so a fenced git read for a view writes the repository's
  top. Every git read therefore turns off what the repository's config can
  make `git` start (`files/src/git.rs`).
- The probe's fenced keychain try lists `bootstrap.*` with `cmdkey`; the
  daemon reads its own credential in process rather than through a second
  `cmdkey`, whose listing of every data root's credential takes seconds on
  a busy machine. On Linux the try is `busctl --user` (systemd), on macOS
  `security`.
- The probe runs once, after the listener serves, because its port try
  must get no answer from the daemon's own `/hello`. Until then the fence
  reads as not enforced, so what starts earlier waits on `Fence::known`,
  which never starts a probe: the JS host's worker does, since the first
  catalogue read can install an app update and start a service host
  before the probe ends.
- On Windows `hearthscale-fence` starts itself again on a desktop of the
  command's own, because a container on the person's desktop can read their
  screen, and a process takes its desktop from its parent's start. A window a
  fenced program opens shows on that desktop, not to the person.
- On Linux a fenced process has no network of its own. The first program
  inside the container, `hearthp` started with `fence-inside`, opens the
  process's two proxy ports on the namespace's loopback and passes them to
  the daemon over a unix socket in a folder of the daemon's own under the
  system's temp folder, before seccomp refuses the process every new unix
  socket. A folder the container does not bind reads "No such file or
  directory", which raises no card, so the folders of people are bound and
  Landlock closes them. A blocked write reads "Read-only file system" and a
  blocked read "Permission denied". The platform needs a Secret Service (GNOME Keyring
  or KWallet) on Linux: WSL has none until `gnome-keyring` is installed
  and running on a session bus (`dbus-run-session`).
- No sandbox tells the daemon what it refused a command, so the fence reads
  it from the command's error output, for every program alike: the errno
  names and numbers and the Windows codes, which no language changes, and
  the system's own words for a refused access, asked of the system for the
  command's language (`FormatMessageW` on Windows, `strerror` under the
  command's locale elsewhere). MXC's `captureDenials` answers 0x80004001
  from Windows' Learning Mode trace on build 26300, and MXC then starts no
  container; Landlock's audit records reach only root. A refusal on Windows
  says the same for a read and a write, so the fence counts one as a write
  only where something shows it: a read-only file system's code, a program
  that only writes, a path inside the folders it reads, a path that does not
  exist, or a `>` to it. Any other refusal is a read, which raises no card;
  a card's write grant on a folder lasts. A bare path in a refusal runs to
  the end of its `: ` field, since a folder name can hold a space.
- The macOS profile is written by `fence/src/seatbelt.rs`, which every
  system compiles; nothing of it has run on a Mac.
- The keychain crates are the ones `@napi-rs/keyring` 2 links
  (keyring-core 1, windows-native-keyring-store 1.1), so a token the
  daemon writes is the token the desktop client and the tests read: the
  Windows target is `<account>.<service>`.
- A session line is kept by the log's own rule (an object with a string
  `id` and a numeric `seq`) before it is read as a typed entry, and a line
  that passes and is no entry of this contract fails the read before the
  torn tail is cut, so a newer writer's line is never cut away.
- `rank` is a `JsNumber`: a whole value is written without a fraction, as
  JavaScript writes it.
- serde_json runs with `preserve_order`: an app's `data` and a tool's
  `structured` keep their key order through a read and a write.
- A replayed entry is sent as its file holds it, never parsed and written
  again.
- A transport failure of a provider reads in the words of Node's fetch
  (`connect ECONNREFUSED <ip>:<port>`, `getaddrinfo ENOTFOUND <host>`),
  because a row's message and the suite's assertions carry them. A
  connection the far side ended before it answered reads
  `other side closed` whether a close, a reset or an abort reached this
  side: which one arrives is a race with the request, and a row's words
  that moved with it would send `provider.changed` while nothing changed.
- A completion stream that ends with neither `[DONE]` nor a choice's
  `finish_reason` was cut, and fails as `upstream_unavailable`, "The
  answer stopped before it finished. Send the request again.": a stand-in
  provider ends its stream with one of the two. An event that states an
  `error` ends the stream with that failure (`stream_chat`).
- A paired Server is reached through a loopback proxy that pipes each
  socket through one iroh bi-stream, so the one HTTP client serves every
  provider. Every dial of a Server, an ask included, leaves from the
  registry's one endpoint of the machine's iroh key, bound at the first
  dial: the relay routes a key's traffic to the newest endpoint of the
  key, so a second endpoint would take the first one's answers. A newly
  bound endpoint waits at most five seconds to reach its relay, then
  dials anyway: on a network with no internet the peer's mDNS record still
  gives its addresses. A dial's endpoint publishes no address, so a
  command that dials with the key of the running remote endpoint leaves
  that endpoint's record as it is.
- A manifest is read as `JSON.parse` reads it before it is checked:
  integer-like keys first, whole numbers without a fraction. A refusal
  words each problem as the manifest parser of `packages/contract` does
  and in its order, so a change to a manifest type changes that parser's
  words too, beside the types `npm run contract` generates.
- A schema a manifest declares is checked as Ajv checks it: a schema
  whose `$schema` names 2020-12 against that draft's meta-schema, every
  other one against Ajv's own copy of the draft-07 meta-schema, with no
  format asserted, its
  problems in the meta-schema's keyword order, and `multipleOf` decided by
  `parseInt`.
- The consent facts are compared byte for byte by the installer: they sort
  by UTF-16 code units, as JavaScript's default sort does.
- The judge parses with the native build of tree-sitter-bash, whose
  scanner asks the C library which characters are white space. On Windows
  it splits a word at U+00A0, U+1680, U+180E, U+2007 and U+202F, and at a
  code point above U+FFFF whose low 16 bits are white space. Such a split
  can only make the judge abstain on a command, never clear one.
- The harness counts, cuts and sorts text as JavaScript does: lengths and
  slices in UTF-16 code units, `localeCompare` as ICU's root collation,
  `trim` with JavaScript's white space, and a file error in Node's words
  (`ENOENT: no such file or directory, open '<path>'`), because the
  prompt, the tool results and the suite's assertions carry them
  (`toolkit/src/js.rs`, `toolkit/src/files.rs`).
- Every backend runs in one worker process, so a restarted backend keeps
  its `pid` in `GET /apps/:id/environment`; its `since` moves.
- A call outside a running turn has no scope: the policy port's `outside`
  decides it, and it records nothing in a session unless it names one.
  A call made inside a body runs under that body's invocation, which the
  dispatcher holds in its running set only while the body runs.
- The harness depends on `ports`, `toolkit` and plain libraries only; a
  platform crate reaches a turn through `Harness`'s methods, never the
  other way round.
- portable-pty creates a Windows pseudo-console that inherits the
  cursor's position: ConPTY asks for it (`ESC[6n`) before it draws
  anything and waits for the answer. The terminals answer it themselves
  and keep the question out of the stream and the scrollback, so a window
  that replays the scrollback does not answer it a second time.
- A room's endpoint waits up to five seconds for its relay before the
  ticket reads its address: a ticket made with no internet names only this
  machine's own addresses, which reach it on the same network alone.
- The kit every view loads (`/ui/*`: the app UI kit's sheets, fonts and marks,
  and the MCP Apps SDK's browser build) is served from `ui/` beside the
  binary. `hearthp`'s build script copies it there from
  `packages/app-ui/dist` and the SDK's package, so the workspace's
  `pnpm build` runs before `cargo build`; a build without it fails.
- A route a view reaches answers under `/view/<instance>` too, where axum
  nests the view's own parameter beside the route's: a handler reads its
  path parameters by name, never as one tuple. A path no route under the
  prefix serves is answered by a catch-all route of the nested router: a
  fallback there would run past the authentication, which the api lays on
  routes alone.
