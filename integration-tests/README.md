# Integration tests

Tests of the `hearthp` platform daemon and the desktop client, run against
the built programs of this checkout. Nothing else in the repository knows
this folder: it has its own `package.json`, installed with npm, and deleting
it breaks nothing.

## Running

Build what the tests run, from the repository root:

```
pnpm install
pnpm --filter hearthp build
pnpm --filter @hearthscale/desktop build
```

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
