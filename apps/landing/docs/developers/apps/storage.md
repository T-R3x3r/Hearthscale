---
title: Store data and run the backend
description: Choose where your app keeps data, start the backend quickly and stop it cleanly.
---

Choose storage by data ownership and sensitivity. App data is shared with
views; credentials stay in the system keychain.

| Data                                | Where                                      | Needs in `uses`                                      |
| ----------------------------------- | ------------------------------------------ | ---------------------------------------------------- |
| Small app-wide values               | `ctx.store`                                | `store`                                              |
| Records you query and search        | `ctx.db`                                   | `db`                                                 |
| Passwords, keys and tokens          | `ctx.secrets`                              | `secrets`                                            |
| The user's accounts                 | `ctx.accounts`                             | `accounts` in the manifest                           |
| Pictures, documents and other blobs | `ctx.assets`                               | `roots` to import from or export to a granted folder |
| Files the backend keeps for itself  | The app's data folder, the `data` mount    |                                                      |
| Files the user works with           | A mount the user granted, through `ctx.fs` | `roots`                                              |
| What a view keeps for its next load | `hearthscale/ui/set-widget-state`          |                                                      |

## Store app-wide values {#store-app-state}

```json title="app.json"
"uses": ["store"]
```

```javascript
await ctx.store.set('preferredFormat', 'markdown');
const format = (await ctx.store.get('preferredFormat')) ?? 'plain';
await ctx.store.delete('preferredFormat');
```

The store holds JSON; missing keys return `null`. Backend and view writes
are serialized. Every write reads and writes the whole store again, so keep
settings and small state in it, not many records. Avoid duplicating platform
data such as conversations.

Views use `hearthscale/store/get`, `set` and `delete` with the same namespace.
Shared keys must be 1–128 ASCII letters, digits, `_`, `.`, `:` or `-`.
View writes have a 2 MiB serialized request limit, including the value wrapper.
Oversized writes store nothing.

Use [browser storage](/docs/developers/views/display#storage) for local view
data and [widget state](/docs/developers/views/display#state) for a tab's position.

## Keep records in a database {#database}

```json title="app.json"
"uses": ["db"]
```

Each app has a separate SQLite database. Use it for records you look up, sort
or search, such as messages, notes or a library:

```javascript
await ctx.db.exec(`
  CREATE TABLE IF NOT EXISTS notes (id INTEGER PRIMARY KEY, title TEXT, body TEXT, updated INTEGER);
  CREATE VIRTUAL TABLE IF NOT EXISTS notes_text USING fts5(title, body, content='notes', content_rowid='id');
`);
const { lastInsertRowid } = await ctx.db.exec(
  'INSERT INTO notes (title, body, updated) VALUES (?, ?, ?)',
  ['Plan', 'Book the room', Date.now()],
);
const rows = await ctx.db.query('SELECT id, title FROM notes WHERE updated > :since', {
  since: Date.now() - 86_400_000,
});
```

- `query(sql, params?)` runs one statement and returns its rows, each an
  object keyed by column name.
- `exec(sql, params?)` runs one statement with its parameters and returns
  `{ changes, lastInsertRowid }`. Without parameters, it runs every statement
  in the text, which suits a schema.
- `batch([{ sql, params? }, …])` runs statements in one transaction: either
  all of them change the database or none does. It returns
  `{ changes, lastInsertRowid }` for each.

Parameters are an array for `?` and `?1`, or an object for `:name`, `@name`
and `$name`. Values are `null`, booleans (stored as 0 and 1), numbers,
strings and bytes (`Uint8Array`). Integers above 2^53 lose precision in
JavaScript, so store such numbers as text. The database has FTS5 full-text
search and the JSON functions. It cannot attach another database.

Views use `hearthscale/db/query`, `exec` and `batch` with the same
arguments, on the same database. In a view, bytes are `{ "$bytes": "<base64>" }`.
A request stops when its call ends.

Requests that meet, from the backend and the views alike, wait for each other
up to 5 seconds, also on the first use of a new database. A request that
waits longer fails with `the database stayed busy for 5 s: another request of
the app held it that long`. A `batch` takes the database for writing as it
begins.

The database is the file `db.sqlite` in the app's data folder, so it
survives uninstall with the rest of the folder.

## Store secrets

Declare `secrets` for `ctx.secrets.get`, `set` and `delete`:

```javascript
await ctx.secrets.set('API_KEY', key);
```

Missing names return `null`. Secrets survive uninstall until the user deletes
the app's **Left behind** data in Permissions. Never copy secrets into the
manifest, store, events, results or logs. Use the user's
[accounts](/docs/developers/apps/accounts) for their mail, calendars and other
services; Hearthscale holds their passwords and sign-ins.

## Store pictures and documents as assets {#keep-blobs-as-assets}

`ctx.assets.put(bytes, mediaType, name?)` returns an ID; `get(id)` retrieves it.
`import(path, mediaType)` copies from a mount, and `ctx.fs.export(asset, path)`
writes to a read-write mount, making the folders above the path. Exporting to
a mount other than `data` inside a tool requires `mutating`.

Returned assets belong to the calling conversation and appear in its transcript.
Save user-facing files in a folder the user granted.

Assets are kept on the disk, so they survive a restart. Each one has owners:
`put` and `import` give it to your app, and a tool result that returns it
gives it to that conversation as well. An asset your app holds stays until
`ctx.assets.release(id)`, also after your app is removed, until the user
deletes its **Left behind** data. An asset a conversation holds goes when
the conversation is deleted. The bytes go once no owner holds them. Media
your app keeps for a long time, such as songs the user made, can live as
files in its [data folder](#data) instead.

Assets can use the free space of the disk down to 500 MiB. Your app, and each
of its conversations, holds at most a quarter of the space assets have: the
bytes all assets hold now, plus the free space above those 500 MiB. With
10 GiB of assets and 40.5 GiB free, the assets have 50 GiB, and your app
holds at most 12.5 GiB. A `put`, an `import` or a view's upload past either
limit fails with an error that says so, before a byte is kept. An upload
that sends nothing for a minute fails too. The app's settings page shows
the space it uses: its data folder, with its database, and the assets it
holds itself.

## Keep files in the app's data folder {#data}

Every backend has a read-write `data` mount for indexes, caches and app files.
Use `ctx.fs` with `{ root: 'data', path }`; it needs no `uses` entry, and its
writes there need no mutating tool. Programs require `exec` and a mutating
tool when called from one. Bundled servers see this folder as `/home`.
Views reach the same folder; see [Files of the app](/docs/developers/views/context#app-files).

Keep large media your app owns, such as a song library or recordings, as
files here: a job's `save` writes them there, and a view plays them from
the folder's streamed address, by range. A file stays until your app
removes it, also after the app is removed, until the user deletes the app's
**Left behind** data.

`ctx.fs.write`, `writeBytes`, `export` and `rename` make the folders above the
path they write. A failed file operation names the path inside its mount, as
Node does, such as `ENOENT: no such file or directory, open 'notes/today.md'`.

Do not edit its `store.json` or `db.sqlite`; use `ctx.store` and `ctx.db`.
Invalid JSON breaks store calls.
The folder survives uninstall until retained data is deleted.

## Work with files the user granted {#files-the-person-granted}

Use `ctx.fs` with `{ root: mount.handle, path }`. Writes need read-write
mounts and mutating tools. See [Files and folders](/docs/developers/apps/roots).

## Send data to the views {#talk-to-the-views}

Views call backend tools through `tools/call`; use `visibility: ["app"]` for
UI-only operations. The store is shared by both sides.

Declare `events` to emit changes with `ctx.events.emit`. Views receive
`hearthscale/events/event`, except durable events with a session, which become
conversation entries instead.

## Start the backend quickly {#start-promptly}

`activate(ctx)` has five seconds. Save the context, read state and return.
Put work requiring user input in tools.

```javascript
let ctx;

export default {
  async activate(context) {
    ctx = context;
    const index = await ctx.store.get('index');
    const entries = Array.isArray(index) ? index : [];
    await ctx.log('info', 'Loaded ' + entries.length + ' entries');
  },
  tools: {/* … */},
};
```

Backends start on demand and stop after a minute without active calls.
Service backends start on enablement and daemon startup. Keep persistent
state in storage; see [Services](/docs/developers/apps/environment#services).

## Stop cleanly {#stop-cleanly}

`ctx.signal` aborts before `deactivate()`, which has two seconds to stop timers,
close connections and cancel requests. Stops occur on disablement, updates,
removal, mount changes, idle timeout, activation failure and daemon shutdown.
Each tool also has a separate `run.signal` for stopping its call.
