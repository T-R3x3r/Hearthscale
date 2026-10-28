# Integration tests

Tests of the `hearthp` platform daemon and the desktop client, run against
the built programs of this checkout. No build, workspace or script of the
repository uses this folder: it has its own `package.json`, installed with
npm, and deleting it breaks nothing.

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
`apps/helper/target/release`.

Set up the sandbox once, with its one elevated step:

```
apps/platform/target/release/hearthp sandbox setup
```

Many tests need the fence enforced, and a machine without it fails them
rather than skipping them: parts of `01-attach`, `03-turns`,
`04-consent-auto`, `04-consent-floor` and `16-cli`, and every fence card
in `04-consent-supervised` and `23-fence`.

On Linux the fence needs bubblewrap, a kernel with Landlock and systemd's
`busctl`, and the platform needs a Secret Service on the session bus. WSL
has none: install `gnome-keyring`, then run the tests as a user other than
root inside `dbus-run-session`, after
`printf <password> | gnome-keyring-daemon --unlock --components=secrets`.
The publish test of `16-cli` stands in a Windows `gh.exe` and fails there.

Quit the Hearthscale Server before a run: the tests expect nothing on
`127.0.0.1:7283`, and every test fails at the start of its daemon while
that port is in use.

Then, in this folder:

```
npm install
npm test                 # everything, one file at a time
npm run test:platform    # the daemon only
npm run test:desktop     # the desktop client only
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
  that drops every connection, so the client starts no Server.

The tests use the real Windows sandbox, the real keychain and real
processes; they need no network and no model on the machine. They do not
touch the data root the desktop client uses day to day.
