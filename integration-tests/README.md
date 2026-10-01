# Integration tests

Tests of the `hearthp` platform daemon and the desktop client, run against
the built programs of this checkout. No build, workspace or script of the
repository uses this folder: it has its own `package.json`, installed with
npm, and deleting it breaks nothing.

## Running

Build what the tests run, from the repository root. On Windows the
daemon's build copies the sandbox helper beside its bundle, so the helper
is built first:

```
pnpm install
cd apps/srt-win
cargo build --release
cd ../..
pnpm --filter hearthp build
pnpm --filter @hearthscale/desktop build
node tools/release/link-resources.mjs
```

The last line links the daemon's bundle into `apps/desktop/resources/hearthp`,
where a client with no daemon on its data root starts its own; without it the
owned-daemon tests of `09-lifecycle` fail. A fresh checkout or worktree needs
it once.

Set up the sandbox once, with its one elevated step:

```
pnpm --filter hearthp cli sandbox setup
```

Many tests need the fence enforced, and a machine without it fails them
rather than skipping them: parts of `01-attach`, `03-turns`,
`04-consent-auto`, `04-consent-floor` and `16-cli`, and every fence card
in `04-consent-supervised` and `23-fence`.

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

`HEARTHSCALE_HEARTHP` names a program the suite starts in place of the
bundle, such as the Rust build of `apps/platform`
(`HEARTHSCALE_HEARTHP=../apps/platform/target/release/hearthp.exe`). A
relative path resolves against the folder the tests run from. It replaces the daemon and the
CLI commands the tests start themselves (`lib/daemon.ts`, `lib/cli.ts`,
`lib/market.ts`); a desktop client that starts its own daemon still runs
the linked bundle.

## How a test runs

- `lib/daemon.ts` starts the built daemon (`serve --dev`) on a fresh data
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

The tests use the real Windows sandbox, the real keychain and real
processes; they need no network and no model on the machine. They do not
touch the data root the desktop client uses day to day.
