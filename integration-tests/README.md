# Integration tests

Tests of the `hearthp` platform daemon, the desktop client and the `hearthd`
inference Server, run against the built programs of this checkout. No
build, workspace or script of the repository uses this folder: it has its
own `package.json`, installed with npm, and deleting it breaks nothing.

## Running

Build what the tests run, from the repository root. The platform's build
script copies the app UI kit's build beside `hearthp`, so the workspace's
build comes first:

```
pnpm install
pnpm build
cd apps/platform
cargo build --release
cd ../helper
cargo build --release
```

The tests start `apps/platform/target/release/hearthp` as the daemon and as
every CLI command, and a desktop client with no daemon on its data root
starts that same program. The client starts its native helper from
`apps/helper/target/release`, and `tests/platform/29-triggers` starts that
helper itself, as the client does, with program watches only: it reads the
process list and holds no key. Its program case runs two copies of Node,
with no window, from its temporary folder, and is skipped on a system other
than Windows, where the helper hears no programs.

On Windows, make the shell the fence runs commands through once, with
`node tools/release/shell.mjs`. On Windows and Linux, place the Python an
app's commands find once, with `node tools/release/python.mjs`. Many tests
need the fence enforced, and a machine without it fails them rather than
skipping them: parts of `01-attach`, `03-turns`,
`04-consent-auto`, `04-consent-floor` and `16-cli`, and every fence card
in `04-consent-supervised` and `23-fence`.

On Linux the fence needs bubblewrap, a kernel with Landlock and systemd's
`busctl`, and the platform needs a Secret Service on the session bus. WSL
has none: install `gnome-keyring`, then run the tests as a user other than
root inside `dbus-run-session`, after
`printf <password> | gnome-keyring-daemon --unlock --components=secrets`.

The Server suite's Servers ask a stand-in of the api on loopback
(`lib/models-api.ts`), which answers with `fixtures/models-answer.json`, so the
list of models needs no network.

Quit the Hearthscale Server before a run: the tests expect nothing on
`127.0.0.1:7283`, and every test fails at the start of its daemon while
that port is in use.

`tests/desktop/10-server-rung` puts a stub in the place of the Server
program, `apps/desktop/resources/inference/Hearthscale Server.exe`
(`hearthscale-server` on Linux), for its run, which records the arguments
of each start in `arguments.log` beside it: on Windows a program with no
window, compiled with the C# compiler of the .NET Framework that Windows
carries, and on Linux a shell script. A Server staged there is renamed to
`<program>.kept` before the stub goes in, and an empty `<program>.stub`
marks the stub. The file puts the path back
at its end, at the process's exit, on Ctrl+C and SIGTERM and on an
uncaught error. A process killed outright runs none of these, so the file
first heals what such a run left: a `.kept` goes back over whatever stands
at the path, and a marked stub with no `.kept` is removed.

Then, in this folder:

```
npm install
npm test                 # everything, one file at a time
npm run test:platform    # the daemon only
npm run test:desktop     # the desktop client only
npm run test:server      # the inference Server only
npm run typecheck
```

One file: `node --experimental-transform-types --no-warnings --test tests/platform/02-sessions.test.ts`.
Node 22.16 or later runs the TypeScript directly; `--experimental-transform-types`
is needed because the client's source uses parameter properties.

## How a test runs

- `lib/daemon.ts` starts the platform's build (`serve --dev`) on a fresh data
  root under the system's temporary folder, registers an attachment with the
  bootstrap token from the OS keychain, and hands back the typed client of
  `packages/client`. `stop()` shuts it down, deletes its keychain entries and
  removes the whole temporary folder. `daemon.scratch` is a folder beside the
  data root for a test's own files.
- `lib/model.ts` is a scripted OpenAI-compatible endpoint. `startWithModel()`
  adds it as a provider and puts its model on the chat role. A test queues
  the replies a turn gets and reads every request the daemon sent.
- `lib/fixtures.ts` writes app folders and links them the way
  `hearthscale dev` does, answering the link card as the person would.
- `lib/desktop.ts` launches the built desktop client (`apps/desktop/out/main`)
  through Playwright's Electron driver, on a temporary home of its own and
  the data root the test names, and holds the Server's port with a listener
  that drops every connection, or with a test's stand-in that answers as
  the Server, so the client starts no Server.

- `lib/scratch-window.ts` opens a window of another program with one text box,
  and presses keys with no mark, as a keyboard or a remapper does.
  `tests/platform/34-helper-input` and `tests/desktop/22-typing` send real keys
  to the system through it, and put text on the clipboard for a moment. Keep off
  the keyboard during those two files: a key pressed meanwhile lands in the box
  and fails the case.

The tests use the real Windows sandbox, the real keychain and real
processes; they need no network and no model on the machine. They do not
touch the data root the desktop client uses day to day.

## The Server suite

`tests/server/` runs the Server's release build,
`apps/inference/target/release/hearthd.exe`
(`cargo build --release -p hearthd --bin hearthd` in `apps/inference`), on
real runtimes and small models. Those come from a cache the Server fills
through its own routes, once, with the network:

```
npm run server-cache
```

It downloads about 14 GB into `.cache/server/`: the runtimes this
device takes by default, a second build of whisper.cpp for the update
cases, and Qwen3 0.6B, Qwen3 Embedding 0.6B, Whisper tiny.en for
whisper.cpp and for sherpa-onnx (which hears a long recording in parts),
Moonshine tiny and Moonshine streaming tiny for transcribe.cpp, Sortformer, HTDemucs, Real-ESRGAN, the Amy voice, Stable Diffusion 1.5 in 4 bits,
FLUX.2 klein 4B in 4 bits with Qwen3 4B and its VAE (5.3 GB, for the
reference pictures), Wan 2.1 T2V 1.3B in 3 bits with UMT5 in 3 bits and its
VAE (3.8 GB, for the video jobs) and Stable Audio 3 Small. A run refuses a cache filled
for another engine set or catalogue, or one that lacks a model the tests
run; fill it again then.

- Every Server, the cache's too, runs one program:
  `.cache/server/bin/hearthd.exe`, a hard link of the build with the
  catalogue beside it, linked again only when the build's bytes differ.
  The path never changes, so Windows Firewall asks about the Server once,
  the first time it listens on the network.
- `lib/server.ts` starts `hearthd run` with `LOCALAPPDATA` on a fresh root
  beside the cache, seeded with hard links of the cache's runtimes and
  models. It stamps every runtime source as read and every model's identity as
  resolved, and turns the usage data switch off before the start, so a run
  reads neither GitHub nor Hugging Face and sends no usage event. The
  Server's iroh endpoint still reaches its relays and announces itself on
  the local network at start; no test depends on it.
- The token is the keychain's one inference token, which the person's own
  Server shares; the tests read it and never change it.
- Jobs and loads meet the real memory broker. Where the memory free at the
  moment cannot hold one, the test checks the broker's refusal in its
  words and reports it as a diagnostic.
- `11-uploads` also starts the platform's build beside the Server, as this
  device's Server and as a paired one it reaches over iroh, so the
  platform's release build is needed too.
- `17-manage` manages the Server over iroh through the platform's relay.
  Its first platform keeps its data root where an installed one does,
  inside the Server's root, which is what lets it link the Server as its
  partner; a second platform plays another device of the account. The
  account service is the stand-in of `lib/account.ts`, and the Server
  serves its setup page on a free loopback port.
- `21-download-place` runs the desktop client on the Server, with the same
  Server as a paired device's over iroh, so the desktop client's build is
  needed too. It reads Hugging Face, so it needs the network.
- `18-server-updates` stands in for the release's `server.json` on
  `127.0.0.1:7284`, the address `HEARTHSCALE_MOCK_UPDATES` names, so that
  port must be free too.

The Server binds `127.0.0.1:7283`, which the platform and desktop tests
expect free, so quit the Hearthscale Server, and never run this suite
beside another.
