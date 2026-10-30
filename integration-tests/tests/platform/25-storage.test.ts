/**
 * What an app keeps: its own SQLite database through `ctx.db` and its
 * views' `hearthscale/db/*` (one statement, a schema, a batch that rolls
 * back, parameters by place and by name, bytes both ways, FTS5 and the
 * JSON functions, ATTACH and the folder pragmas refused, a query that
 * stops when its call is cancelled, requests that meet on a new database
 * waiting for each other, the file gone with the app's data);
 * byte files on its mounts through `ctx.fs` (ranges, stat, mkdir, rename,
 * remove, the mount itself refused, an export and the writes that name a
 * path making the folders above it, failures naming the path inside the
 * mount, writes to the data mount from any tool and elsewhere only from a
 * mutating one); its views reading its own
 * data folder and package files at the addresses the host context names;
 * and the space it uses on its environment.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { startWithModel, type Daemon } from '../../lib/daemon.ts';
import type { ScriptedModel } from '../../lib/model.ts';
import { PAGE_SURFACE, linkApp, writeApp } from '../../lib/fixtures.ts';
import { localLog, until } from '../../lib/extensions.ts';
import { ofType, pathHash, refused } from '../../lib/sessions.ts';
import { hostView } from '../../lib/workspace.ts';
import type { HostedView } from '../../../packages/contract/src/index.ts';

let daemon: Daemon;
let model: ScriptedModel;
/** The folder the person gave the files app to write. */
let granted = '';

const OWN_ONLY = { error: 'scope', message: 'a view reaches its own app only' };
const OUTSIDE_WORDS = 'This path is outside the folders and files the person gave this app.';
const NOT_MUTATING = 'capability.denied: this tool is not declared mutating';
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><rect width="4" height="4"/></svg>';

const appData = (app: string) => join(daemon.dataRoot, 'app-data', app);

/** A tool whose input is a list of steps, each run in turn. */
const stepsTool = (name: string, mutating: boolean) => ({
  name,
  title: name,
  description: `Runs the steps it is given (${name}).`,
  input: {
    type: 'object',
    properties: { steps: { type: 'array', items: { type: 'object' } } },
    required: ['steps'],
  },
  mutating,
  outbound: false,
});

const plainTool = (name: string, description: string) => ({
  name,
  title: name,
  description,
  input: { type: 'object', properties: {} },
  mutating: false,
  outbound: false,
});

/** A backend that answers each step's value or its failure in words. */
const ATTEMPT = `const attempt = async (fn) => {
  try {
    return { ok: (await fn()) ?? null };
  } catch (e) {
    return { error: e.message };
  }
};`;

const RECORDS_BACKEND = `'use strict';
let ctx;
${ATTEMPT}
module.exports = {
  activate(context) {
    ctx = context;
  },
  tools: {
    async db(input) {
      const results = [];
      for (const step of input.steps) {
        results.push(
          await attempt(() =>
            step.op === 'batch'
              ? ctx.db.batch(step.statements)
              : ctx.db[step.op](step.sql, step.params),
          ),
        );
      }
      return { results };
    },
    async bytes() {
      const kept = new Uint8Array([0, 1, 2, 127, 128, 254, 255]);
      await ctx.db.exec('CREATE TABLE IF NOT EXISTS blobs (id INTEGER PRIMARY KEY, data BLOB)');
      const { lastInsertRowid } = await ctx.db.exec('INSERT INTO blobs (data) VALUES (?)', [kept]);
      const [row] = await ctx.db.query(
        'SELECT data, typeof(data) AS kind, length(data) AS size FROM blobs WHERE id = :id',
        { id: lastInsertRowid },
      );
      return {
        id: lastInsertRowid,
        bytes: row.data instanceof Uint8Array,
        values: Array.from(row.data),
        kind: row.kind,
        size: row.size,
      };
    },
    async spin() {
      const started = Date.now();
      try {
        await ctx.db.query(
          'WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM c) SELECT count(*) FROM c',
        );
        await ctx.log('info', 'the endless query answered');
      } catch (e) {
        await ctx.log('info', 'the endless query stopped after ' + (Date.now() - started) + ' ms: ' + e.message);
      }
      return 'spun';
    },
  },
};
`;

const PLAIN_BACKEND = `'use strict';
let ctx;
module.exports = {
  activate(context) {
    ctx = context;
  },
  tools: {
    async look() {
      const query = await ctx.db.query('SELECT 1').then(
        () => 'answered',
        (e) => e.message,
      );
      return { db: typeof ctx.db, fs: typeof ctx.fs, query };
    },
  },
};
`;

const FILES_BACKEND = `'use strict';
let ctx;
${ATTEMPT}
const run = async (steps) => {
  const results = [];
  for (const s of steps) {
    results.push(
      await attempt(async () => {
        switch (s.op) {
          case 'writeBytes':
            return ctx.fs.writeBytes(s.at, new Uint8Array(s.bytes));
          case 'readBytes':
            return Array.from(await ctx.fs.readBytes(s.at, s.range));
          case 'write':
            return ctx.fs.write(s.at, s.text);
          case 'read':
            return ctx.fs.read(s.at);
          case 'stat':
            return ctx.fs.stat(s.at);
          case 'list':
            return ctx.fs.list(s.at);
          case 'mkdir':
            return ctx.fs.mkdir(s.at);
          case 'rename':
            return ctx.fs.rename(s.at, s.to);
          case 'remove':
            return ctx.fs.remove(s.at, s.options);
          case 'put':
            return ctx.assets.put(new Uint8Array(s.size).fill(7), 'application/octet-stream', 'filler.bin');
          case 'export':
            return ctx.fs.export(s.asset, s.at);
          default:
            throw new Error('no step ' + s.op);
        }
      }),
    );
  }
  return { results };
};
module.exports = {
  activate(context) {
    ctx = context;
  },
  tools: {
    look: (input) => run(input.steps),
    change: (input) => run(input.steps),
  },
};
`;

before(async () => {
  ({ daemon, model } = await startWithModel());
  await linkApp(
    daemon,
    await writeApp(
      daemon,
      {
        id: 'records',
        name: 'Records',
        version: '1.0.0',
        description: 'An app that keeps its records in its own database.',
        environment: { kind: 'process' },
        uses: ['db'],
        agent: { name: 'Records', model: { kind: 'chat', tools: true }, tools: ['spin'] },
        surfaces: [PAGE_SURFACE],
        tools: [
          stepsTool('db', false),
          plainTool('bytes', 'Keeps bytes in the database and reads them back.'),
          plainTool('spin', 'Runs a query that never ends on its own.'),
        ],
        capabilities: { tools: ['db', 'bytes'] },
      },
      { 'backend.js': RECORDS_BACKEND, 'views/page.js': 'export {};\n' },
    ),
  );
  await linkApp(
    daemon,
    await writeApp(
      daemon,
      {
        id: 'plain',
        name: 'Plain',
        version: '1.0.0',
        description: 'An app that names no database.',
        environment: { kind: 'process' },
        surfaces: [PAGE_SURFACE],
        tools: [plainTool('look', 'Says which namespaces the backend holds.')],
        capabilities: { tools: ['look'] },
      },
      { 'backend.js': PLAIN_BACKEND, 'views/page.js': 'export {};\n' },
    ),
  );
  granted = join(daemon.scratch, 'granted');
  await mkdir(granted, { recursive: true });
  await linkApp(
    daemon,
    await writeApp(
      daemon,
      {
        id: 'files',
        name: 'Files of bytes',
        version: '1.0.0',
        description: 'An app that keeps byte files on its mounts.',
        environment: { kind: 'process' },
        uses: ['db'],
        agent: { name: 'Files of bytes', model: { kind: 'chat', tools: true } },
        surfaces: [PAGE_SURFACE],
        tools: [stepsTool('look', false), stepsTool('change', true)],
        capabilities: { tools: ['look', 'change'] },
      },
      {
        'backend.js': FILES_BACKEND,
        'views/page.js': 'export {};\n',
        'assets/picture.svg': SVG,
      },
    ),
  );
  await daemon.client.grants.add({
    principal: { kind: 'app', id: 'files' },
    right: 'fs.write',
    subject: granted,
    label: 'Files of bytes may write its folder',
  });
  await daemon.client.levels.set('records', 'skip');
  await daemon.client.levels.set('files', 'skip');
});

after(async () => {
  await daemon?.stop();
});

// ---- Helpers ---------------------------------------------------------------

type Step = Record<string, unknown>;
type Outcome = { ok?: unknown; error?: string };

/** Runs steps through one of an app's tools, from the window. */
async function steps(app: string, tool: string, list: Step[]): Promise<Outcome[]> {
  const answer = await daemon.client.capabilities.call(app, `${app}_${tool}`, { steps: list });
  return (answer.structured as { results: Outcome[] }).results;
}

const db = (list: Step[]) => steps('records', 'db', list);
const look = (list: Step[]) => steps('files', 'look', list);
const change = (list: Step[]) => steps('files', 'change', list);

/** The handle of the folder the person gave the files app. */
const grantedRoot = () => `folder-${pathHash(granted)}`;

/** The bytes of every file under a folder, its links not followed. */
async function folderBytes(folder: string): Promise<number> {
  let total = 0;
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) total += await folderBytes(path);
    else if (entry.isFile()) total += (await stat(path)).size;
  }
  return total;
}

// ---- The database ------------------------------------------------------------

test('a schema runs whole, a statement with parameters answers what it changed, and a query answers rows by column', async () => {
  const [schema, first, second, third, rows, named, at, dollar, json, index] = await db([
    {
      op: 'exec',
      sql: `CREATE TABLE notes (id INTEGER PRIMARY KEY, title TEXT, body TEXT, done INTEGER, score REAL);
CREATE INDEX notes_title ON notes (title);`,
    },
    {
      op: 'exec',
      sql: 'INSERT INTO notes (title, body, done, score) VALUES (?, ?, ?, ?)',
      params: ['Plan', 'Book the room', true, 1.5],
    },
    {
      op: 'exec',
      sql: 'INSERT INTO notes (title, body, done, score) VALUES (?1, ?2, ?3, NULL)',
      params: ['Shop', 'Bread and milk', false],
    },
    {
      op: 'exec',
      sql: 'INSERT INTO notes (title, body, done) VALUES (:title, @body, $done)',
      params: { title: 'Call', body: 'Ring the plumber', done: 0 },
    },
    { op: 'query', sql: 'SELECT id, title, done, score FROM notes ORDER BY id' },
    {
      op: 'query',
      sql: 'SELECT title FROM notes WHERE done = :done ORDER BY id',
      params: { done: 0 },
    },
    { op: 'query', sql: 'SELECT body FROM notes WHERE title = @title', params: { title: 'Plan' } },
    { op: 'query', sql: 'SELECT count(*) AS n FROM notes WHERE id > $since', params: { since: 1 } },
    {
      op: 'query',
      sql: "SELECT json_extract(?, '$.where.room') AS room, json_array_length(?) AS n",
      params: ['{"where":{"room":"B2"}}', '[1,2,3]'],
    },
    { op: 'query', sql: "SELECT name FROM sqlite_master WHERE type = 'index' ORDER BY name" },
  ]);
  assert.deepEqual(schema, { ok: { changes: 0, lastInsertRowid: 0 } });
  assert.deepEqual(index, { ok: [{ name: 'notes_title' }] }, 'every statement of the schema ran');
  assert.deepEqual(first, { ok: { changes: 1, lastInsertRowid: 1 } });
  assert.deepEqual(second, { ok: { changes: 1, lastInsertRowid: 2 } });
  assert.deepEqual(third, { ok: { changes: 1, lastInsertRowid: 3 } });
  assert.deepEqual(rows, {
    ok: [
      { id: 1, title: 'Plan', done: 1, score: 1.5 },
      { id: 2, title: 'Shop', done: 0, score: null },
      { id: 3, title: 'Call', done: 0, score: null },
    ],
  });
  assert.deepEqual(named, { ok: [{ title: 'Shop' }, { title: 'Call' }] });
  assert.deepEqual(at, { ok: [{ body: 'Book the room' }] });
  assert.deepEqual(dollar, { ok: [{ n: 2 }] });
  assert.deepEqual(json, { ok: [{ room: 'B2', n: 3 }] });
  assert.ok(
    existsSync(join(appData('records'), 'db.sqlite')),
    'the database is a file of the data folder',
  );
});

test('full-text search with FTS5 finds and ranks the records that hold the words', async () => {
  const [made, filled, found, none] = await db([
    {
      op: 'exec',
      sql: "CREATE VIRTUAL TABLE notes_text USING fts5(title, body, content='notes', content_rowid='id');",
    },
    { op: 'exec', sql: "INSERT INTO notes_text (notes_text) VALUES ('rebuild')" },
    {
      op: 'query',
      sql: "SELECT rowid, title, highlight(notes_text, 1, '[', ']') AS hit FROM notes_text WHERE notes_text MATCH ? ORDER BY rank",
      params: ['plumber OR milk'],
    },
    {
      op: 'query',
      sql: 'SELECT rowid FROM notes_text WHERE notes_text MATCH ?',
      params: ['harbour'],
    },
  ]);
  assert.equal(made!.error, undefined, made!.error);
  assert.equal(filled!.error, undefined, filled!.error);
  assert.deepEqual(
    (found!.ok as { rowid: number; title: string; hit: string }[]).sort(
      (a, b) => a.rowid - b.rowid,
    ),
    [
      { rowid: 2, title: 'Shop', hit: 'Bread and [milk]' },
      { rowid: 3, title: 'Call', hit: 'Ring the [plumber]' },
    ],
  );
  assert.deepEqual(none, { ok: [] });
});

test('a batch changes everything or nothing, and answers what each statement changed', async () => {
  const [kept, rolled, count] = await db([
    {
      op: 'batch',
      statements: [
        { sql: "INSERT INTO notes (title) VALUES ('Batch one')" },
        { sql: 'UPDATE notes SET done = ? WHERE title = ?', params: [1, 'Shop'] },
      ],
    },
    {
      op: 'batch',
      statements: [
        { sql: "INSERT INTO notes (title) VALUES ('Never kept')" },
        { sql: "INSERT INTO nowhere (title) VALUES ('fails')" },
      ],
    },
    { op: 'query', sql: "SELECT title FROM notes WHERE title IN ('Batch one', 'Never kept')" },
  ]);
  assert.deepEqual(kept, {
    ok: [
      { changes: 1, lastInsertRowid: 4 },
      { changes: 1, lastInsertRowid: 4 },
    ],
  });
  assert.match(rolled!.error ?? '', /no such table: nowhere/);
  assert.deepEqual(count, { ok: [{ title: 'Batch one' }] }, 'the failed batch left nothing');
});

test('bytes go in as a Uint8Array and come back as one', async () => {
  const answer = await daemon.client.capabilities.call('records', 'records_bytes', {});
  assert.deepEqual(answer.structured, {
    id: 1,
    bytes: true,
    values: [0, 1, 2, 127, 128, 254, 255],
    kind: 'blob',
    size: 7,
  });
});

test('the database reaches no other file: ATTACH and the pragmas that name a folder are refused', async () => {
  const elsewhere = join(daemon.scratch, 'elsewhere.sqlite');
  const [attach, attachMemory, temp, store, harmless, statementError] = await db([
    { op: 'exec', sql: `ATTACH DATABASE '${elsewhere.replace(/'/g, "''")}' AS other` },
    { op: 'query', sql: "ATTACH DATABASE ':memory:' AS other" },
    { op: 'exec', sql: `PRAGMA temp_store_directory = '${daemon.scratch.replace(/'/g, "''")}'` },
    { op: 'exec', sql: `PRAGMA data_store_directory = '${daemon.scratch.replace(/'/g, "''")}'` },
    { op: 'query', sql: 'PRAGMA user_version' },
    { op: 'query', sql: 'SELEC nothing' },
  ]);
  for (const [name, outcome] of [
    ['an attach of a file', attach],
    ['an attach in memory', attachMemory],
    ['the temp folder pragma', temp],
    ['the data folder pragma', store],
  ] as const) {
    assert.equal(outcome!.ok, undefined, name);
    assert.match(outcome!.error ?? '', /not authorized/, name);
  }
  assert.equal(existsSync(elsewhere), false, 'no other database file was made');
  assert.deepEqual(harmless, { ok: [{ user_version: 0 }] }, 'other pragmas run');
  assert.match(statementError!.error ?? '', /syntax error/);
});

test('a query stops when its call is cancelled, and the database answers the next request', async () => {
  const session = await daemon.client.sessions.create({ app: 'records' });
  model.queue({ toolCalls: [{ name: 'spin', arguments: {} }] }, { text: 'Stopped.' });
  await daemon.client.sessions.post(session.id, {
    type: 'user.message',
    parts: [{ kind: 'text', text: 'Count everything.' }],
  });
  await daemon.waitFor(session.id, (es) => ofType(es, 'call.dispatched').length > 0);
  await new Promise((r) => setTimeout(r, 1_000));
  const interrupted = Date.now();
  await daemon.client.sessions.post(session.id, { type: 'user.interrupt' });
  const line = await until(
    'the query to stop',
    async () => /the endless query stopped after (\d+) ms: (.+)/.exec(await localLog(daemon)),
    15_000,
  );
  assert.ok(Number(line[1]) >= 1_000, 'the query ran until the cancel');
  assert.match(line[2]!, /interrupted/);
  assert.ok(Date.now() - interrupted < 10_000, 'the query ended soon after the cancel');
  assert.ok(!(await localLog(daemon)).includes('the endless query answered'));
  const [after] = await db([{ op: 'query', sql: 'SELECT count(*) AS n FROM notes' }]);
  assert.deepEqual(after, { ok: [{ n: 4 }] });
  await daemon.waitFor(session.id, (es) => ofType(es, 'turn.finished').length > 0);
});

test('a view reaches its own app’s database with the same requests, bytes as base64', async () => {
  const view = await hostView(daemon, 'records');
  const route = (op: string) => view.path(`/apps/records/db/${op}`);
  const query = await daemon.raw('POST', route('query'), {
    sql: 'SELECT title FROM notes WHERE id = ?',
    params: [1],
  });
  assert.deepEqual([query.status, query.body], [200, { rows: [{ title: 'Plan' }] }]);
  const exec = await daemon.raw('POST', route('exec'), {
    sql: 'INSERT INTO blobs (data) VALUES (:data)',
    params: { data: { $bytes: Buffer.from('from the view').toString('base64') } },
  });
  assert.deepEqual([exec.status, exec.body], [200, { changes: 1, lastInsertRowid: 2 }]);
  const read = await daemon.raw('POST', route('query'), {
    sql: 'SELECT data FROM blobs ORDER BY id',
  });
  assert.deepEqual(read.body, {
    rows: [
      { data: { $bytes: Buffer.from([0, 1, 2, 127, 128, 254, 255]).toString('base64') } },
      { data: { $bytes: Buffer.from('from the view').toString('base64') } },
    ],
  });
  const batch = await daemon.raw('POST', route('batch'), {
    statements: [
      { sql: "INSERT INTO notes (title) VALUES ('From the view')" },
      { sql: 'DELETE FROM notes WHERE title = ?', params: ['Batch one'] },
    ],
  });
  assert.deepEqual(
    [batch.status, batch.body],
    [
      200,
      {
        results: [
          { changes: 1, lastInsertRowid: 5 },
          { changes: 1, lastInsertRowid: 5 },
        ],
      },
    ],
  );
  const [seen] = await db([{ op: 'query', sql: 'SELECT title FROM notes ORDER BY id' }]);
  assert.deepEqual(
    seen,
    { ok: [{ title: 'Plan' }, { title: 'Shop' }, { title: 'Call' }, { title: 'From the view' }] },
    'the backend reads what the view wrote',
  );

  const bad = await daemon.raw('POST', route('query'), { sql: 'SELECT * FROM missing' });
  assert.equal(bad.status, 400);
  assert.equal((bad.body as { error: string }).error, 'invalid');
  assert.match((bad.body as { message: string }).message, /no such table: missing/);
  const attach = await daemon.raw('POST', route('exec'), { sql: "ATTACH ':memory:' AS other" });
  assert.equal(attach.status, 400);
  assert.match((attach.body as { message: string }).message, /not authorized/);
  const unknown = await daemon.raw('POST', route('drop'), { sql: 'SELECT 1' });
  assert.deepEqual(
    [unknown.status, unknown.body],
    [404, { error: 'not-found', message: 'a view reaches no POST /apps/records/db/drop' }],
  );
});

test('requests that meet on a new database wait for each other, and none is refused as locked', async () => {
  await linkApp(
    daemon,
    await writeApp(
      daemon,
      {
        id: 'ledger',
        name: 'Ledger',
        version: '1.0.0',
        description: 'An app whose first requests meet on its new database.',
        environment: { kind: 'process' },
        uses: ['db'],
        surfaces: [PAGE_SURFACE],
      },
      { 'views/page.js': 'export {};\n' },
    ),
  );
  const view = await hostView(daemon, 'ledger');
  const route = (op: string) => view.path(`/apps/ledger/db/${op}`);
  for (let round = 0; round < 20; round++) {
    for (const side of ['', '-wal', '-shm', '-journal']) {
      await rm(join(appData('ledger'), `db.sqlite${side}`), { force: true });
    }
    const answers = await Promise.all([
      daemon.raw('POST', route('exec'), {
        sql: 'CREATE TABLE IF NOT EXISTS entries (id INTEGER PRIMARY KEY, title TEXT); CREATE TABLE IF NOT EXISTS tags (id INTEGER PRIMARY KEY, name TEXT);',
      }),
      ...Array.from({ length: 4 }, () =>
        daemon.raw('POST', route('query'), { sql: 'SELECT count(*) AS n FROM sqlite_master' }),
      ),
      daemon.raw('POST', route('batch'), {
        statements: [
          { sql: 'CREATE TABLE IF NOT EXISTS notes (id INTEGER PRIMARY KEY)' },
          { sql: 'INSERT INTO notes DEFAULT VALUES' },
        ],
      }),
    ]);
    for (const answer of answers)
      assert.equal(answer.status, 200, `round ${round}: ${answer.text}`);
  }
});

test('a database is reached by its own app’s views only, and by an app that names it', async () => {
  const records = await hostView(daemon, 'records');
  const files = await hostView(daemon, 'files');
  const plain = await hostView(daemon, 'plain');
  const other = await daemon.raw('POST', files.path('/apps/records/db/query'), { sql: 'SELECT 1' });
  assert.deepEqual([other.status, other.body], [403, OWN_ONLY]);
  const unnamed = { error: 'refused', message: 'the app does not name "db" in "uses"' };
  for (const target of ['plain', 'records']) {
    const answer = await daemon.raw('POST', plain.path(`/apps/${target}/db/query`), {
      sql: 'SELECT 1',
    });
    assert.deepEqual([answer.status, answer.body], [403, unnamed], target);
  }
  await refused(
    daemon.client.db.query('records', 'SELECT 1'),
    403,
    'scope',
    'this route is not open to the surface scope',
  );
  assert.equal(
    (await daemon.raw('POST', records.path('/apps/records/db/query'), { sql: 'SELECT 1 AS one' }))
      .status,
    200,
  );
  const namespaces = await daemon.client.capabilities.call('plain', 'plain_look', {});
  assert.deepEqual(namespaces.structured, {
    db: 'object',
    fs: 'object',
    query: 'capability.denied: the manifest does not use "db"',
  });
  assert.equal(existsSync(join(appData('plain'), 'db.sqlite')), false);
});

// ---- Byte files on mounts ----------------------------------------------------------

test('byte files on the data mount: write, read whole and by range, stat, list, from a tool that changes nothing', async () => {
  const at = { root: 'data', path: 'cache/blob.bin' };
  const before = Date.now();
  const [mkdirred, written, whole, range, cut, past, statted, folder, missing, listed] = await look(
    [
      { op: 'mkdir', at: { root: 'data', path: 'cache' } },
      { op: 'writeBytes', at, bytes: [0, 10, 20, 30, 40, 50, 60, 70, 80, 90] },
      { op: 'readBytes', at },
      { op: 'readBytes', at, range: { offset: 2, length: 3 } },
      { op: 'readBytes', at, range: { offset: 8, length: 100 } },
      { op: 'readBytes', at, range: { offset: 50, length: 4 } },
      { op: 'stat', at },
      { op: 'stat', at: { root: 'data', path: 'cache' } },
      { op: 'stat', at: { root: 'data', path: 'cache/none.bin' } },
      { op: 'list', at: { root: 'data', path: 'cache' } },
    ],
  );
  assert.deepEqual(mkdirred, { ok: null });
  assert.deepEqual(written, { ok: null });
  assert.deepEqual(whole, { ok: [0, 10, 20, 30, 40, 50, 60, 70, 80, 90] });
  assert.deepEqual(range, { ok: [20, 30, 40] });
  assert.deepEqual(cut, { ok: [80, 90] }, 'a range is cut to the file');
  assert.deepEqual(past, { ok: [] });
  const file = statted!.ok as { kind: string; size: number; modified: string };
  assert.equal(file.kind, 'file');
  assert.equal(file.size, 10);
  assert.ok(Date.parse(file.modified) >= before - 2_000, file.modified);
  assert.equal((folder!.ok as { kind: string }).kind, 'folder');
  assert.deepEqual(missing, { ok: null }, 'stat answers null where nothing is');
  assert.deepEqual(listed, { ok: { dirs: [], files: ['blob.bin'] } });
  assert.deepEqual(
    [...(await readFile(join(appData('files'), 'cache', 'blob.bin')))],
    [0, 10, 20, 30, 40, 50, 60, 70, 80, 90],
  );
});

test('rename moves a file or a folder inside its mount, mkdir makes the folders above, and nothing moves into itself', async () => {
  const [made, file, moved, folder, into, outside, gone, there] = await look([
    { op: 'mkdir', at: { root: 'data', path: 'a/b/c' } },
    { op: 'write', at: { root: 'data', path: 'a/b/c/note.txt' }, text: 'kept' },
    { op: 'rename', at: { root: 'data', path: 'a/b/c/note.txt' }, to: 'moved/deep/note.txt' },
    { op: 'rename', at: { root: 'data', path: 'a/b' }, to: 'z' },
    { op: 'rename', at: { root: 'data', path: 'z' }, to: 'z/inner' },
    { op: 'rename', at: { root: 'data', path: 'z' }, to: '../escaped' },
    { op: 'stat', at: { root: 'data', path: 'a/b' } },
    { op: 'read', at: { root: 'data', path: 'moved/deep/note.txt' } },
  ]);
  assert.deepEqual(
    [made, file, moved, folder],
    [{ ok: null }, { ok: null }, { ok: null }, { ok: null }],
  );
  assert.match(into!.error ?? '', /cannot move into itself$/);
  assert.deepEqual(outside, { error: '"../escaped" leaves the mount' });
  assert.deepEqual(gone, { ok: null });
  assert.deepEqual(there, { ok: 'kept' });
  assert.ok(existsSync(join(appData('files'), 'z', 'c')), 'the folder moved with what it held');
  assert.equal(existsSync(join(appData('files'), 'z', 'inner')), false);
});

test('remove takes a file, an empty folder, or with recursive a whole folder; a missing path is no error and a mount itself stays', async () => {
  const [file, full, recursive, empty, missing, dataRoot, dot] = await look([
    { op: 'remove', at: { root: 'data', path: 'moved/deep/note.txt' } },
    { op: 'remove', at: { root: 'data', path: 'z' } },
    { op: 'remove', at: { root: 'data', path: 'z' }, options: { recursive: true } },
    { op: 'remove', at: { root: 'data', path: 'moved/deep' } },
    { op: 'remove', at: { root: 'data', path: 'never/was.txt' } },
    { op: 'remove', at: { root: 'data', path: '' }, options: { recursive: true } },
    { op: 'remove', at: { root: 'data', path: '.' }, options: { recursive: true } },
  ]);
  assert.deepEqual(file, { ok: null });
  assert.ok(full!.error, 'a folder that holds files is not removed without recursive');
  assert.deepEqual(recursive, { ok: null });
  assert.deepEqual(empty, { ok: null });
  assert.deepEqual(missing, { ok: null });
  assert.deepEqual(dataRoot, { error: 'a mount itself is not removed' });
  assert.deepEqual(dot, { error: 'a mount itself is not removed' });
  assert.equal(existsSync(join(appData('files'), 'z')), false);
  assert.ok(existsSync(join(appData('files'), 'moved')), 'only the empty folder named went');
  assert.ok(existsSync(appData('files')), 'the data folder stays');
});

test('export and the writes that name a path make the folders above it, and a failure names the path inside its mount', async () => {
  // The bytes the space test below puts, so the app holds one asset across the file.
  const [asset] = await look([{ op: 'put', size: 3000 }]);
  const id = asset!.ok as string;
  const [exported, written, bytes, read, missing, underFile] = await look([
    { op: 'export', asset: id, at: { root: 'data', path: 'pictures/run-1/out.bin' } },
    { op: 'write', at: { root: 'data', path: 'notes/2026/10/today.md' }, text: 'kept' },
    { op: 'writeBytes', at: { root: 'data', path: 'blobs/a/b.bin' }, bytes: [1, 2, 3] },
    { op: 'read', at: { root: 'data', path: 'notes/2026/10/today.md' } },
    { op: 'read', at: { root: 'data', path: 'nothing/here.txt' } },
    { op: 'write', at: { root: 'data', path: 'notes/2026/10/today.md/inside.txt' }, text: 'x' },
  ]);
  assert.deepEqual(
    [exported, written, bytes, read],
    [{ ok: null }, { ok: null }, { ok: null }, { ok: 'kept' }],
  );
  assert.deepEqual(
    [...(await readFile(join(appData('files'), 'pictures', 'run-1', 'out.bin')))],
    new Array(3000).fill(7),
  );
  assert.deepEqual([...(await readFile(join(appData('files'), 'blobs', 'a', 'b.bin')))], [1, 2, 3]);
  assert.deepEqual(missing, {
    error: "ENOENT: no such file or directory, open 'nothing/here.txt'",
  });
  assert.match(underFile!.error ?? '', /^E[A-Z]+: .+, mkdir 'notes\/2026\/10\/today\.md'$/);
  for (const failed of [missing, underFile]) {
    assert.ok(!failed!.error!.includes(daemon.dataRoot), failed!.error);
  }
});

test('a write to a mount the person gave needs a mutating tool; a read does not', async () => {
  const root = grantedRoot();
  const refusedSteps = await look([
    { op: 'writeBytes', at: { root, path: 'picked.bin' }, bytes: [1, 2, 3] },
    { op: 'write', at: { root, path: 'picked.txt' }, text: 'no' },
    { op: 'mkdir', at: { root, path: 'made' } },
    { op: 'rename', at: { root, path: 'x' }, to: 'y' },
    { op: 'remove', at: { root, path: 'x' } },
  ]);
  assert.deepEqual(
    refusedSteps,
    refusedSteps.map(() => ({ error: NOT_MUTATING })),
  );
  assert.deepEqual(await readdir(granted), [], 'nothing was written there');
  const [written, made, renamed, root1, root2] = await change([
    { op: 'writeBytes', at: { root, path: 'picked.bin' }, bytes: [1, 2, 3, 4] },
    { op: 'mkdir', at: { root, path: 'made/inner' } },
    { op: 'rename', at: { root, path: 'picked.bin' }, to: 'made/inner/picked.bin' },
    { op: 'remove', at: { root, path: '' }, options: { recursive: true } },
    { op: 'remove', at: { root, path: '.' } },
  ]);
  assert.deepEqual([written, made, renamed], [{ ok: null }, { ok: null }, { ok: null }]);
  assert.deepEqual(
    [root1, root2],
    [{ error: 'a mount itself is not removed' }, { error: 'a mount itself is not removed' }],
  );
  const [read, statted] = await look([
    {
      op: 'readBytes',
      at: { root, path: 'made/inner/picked.bin' },
      range: { offset: 1, length: 2 },
    },
    { op: 'stat', at: { root, path: 'made/inner/picked.bin' } },
  ]);
  assert.deepEqual(read, { ok: [2, 3] });
  assert.equal((statted!.ok as { size: number }).size, 4);
  assert.ok(existsSync(granted), 'the folder the person gave stays');
  const [removed] = await change([
    { op: 'remove', at: { root, path: 'made' }, options: { recursive: true } },
  ]);
  assert.deepEqual(removed, { ok: null });
  assert.deepEqual(await readdir(granted), []);
});

// ---- What a view reads of its app ----------------------------------------------------

test('a view reads its own data folder at the address the host context names, and no other app’s', async () => {
  assert.deepEqual(
    await look([
      { op: 'mkdir', at: { root: 'data', path: 'shown' } },
      { op: 'writeBytes', at: { root: 'data', path: 'shown/picture.bin' }, bytes: [9, 8, 7, 6, 5] },
    ]),
    [{ ok: null }, { ok: null }],
  );
  const hosted: HostedView = await daemon.client.views.instance({ app: 'files', view: 'page' });
  assert.equal(hosted.data, appData('files'));
  const path = (route: string) => `/view/${hosted.instance}${route}`;
  const list = await daemon.raw(
    'GET',
    path(`/fs/list?path=${encodeURIComponent(join(hosted.data, 'shown'))}&app=files`),
  );
  assert.equal(list.status, 200, list.text);
  const listing = list.body as { dirs: string[]; files: string[] };
  assert.deepEqual([listing.dirs, listing.files], [[], ['picture.bin']]);
  const file = join(hosted.data, 'shown', 'picture.bin');
  const raw = await fetch(
    `${daemon.url}${path(`/fs/raw?path=${encodeURIComponent(file)}&app=files`)}`,
    {
      headers: { authorization: `Bearer ${daemon.token}` },
    },
  );
  assert.equal(raw.status, 200);
  assert.deepEqual([...Buffer.from(await raw.arrayBuffer())], [9, 8, 7, 6, 5]);
  const part = await fetch(
    `${daemon.url}${path(`/fs/raw?path=${encodeURIComponent(file)}&app=files`)}`,
    {
      headers: { authorization: `Bearer ${daemon.token}`, range: 'bytes=1-2' },
    },
  );
  assert.equal(part.status, 206);
  assert.deepEqual([...Buffer.from(await part.arrayBuffer())], [8, 7]);

  for (const target of [
    appData('records'),
    join(appData('records'), 'db.sqlite'),
    daemon.dataRoot,
  ]) {
    const answer = await daemon.raw(
      'GET',
      path(`/fs/list?path=${encodeURIComponent(target)}&app=files`),
    );
    assert.deepEqual(
      [answer.status, answer.body],
      [403, { error: 'refused', message: OUTSIDE_WORDS }],
      target,
    );
  }
  const theirs = await daemon.raw(
    'GET',
    path(`/fs/raw?path=${encodeURIComponent(join(appData('records'), 'db.sqlite'))}&app=files`),
  );
  assert.deepEqual(
    [theirs.status, theirs.body],
    [403, { error: 'refused', message: OUTSIDE_WORDS }],
  );
  const asOther = await daemon.raw(
    'GET',
    path(`/fs/list?path=${encodeURIComponent(appData('records'))}&app=records`),
  );
  assert.deepEqual([asOther.status, asOther.body], [403, OWN_ONLY]);
});

test('a view reads its own package files at the address the host context names, whole or by range', async () => {
  const hosted = await daemon.client.views.instance({ app: 'files', view: 'page' });
  assert.equal(hosted.assets, `http://127.0.0.1:${daemon.port}/apps/files/ui/assets/`);
  const whole = await fetch(`${hosted.assets}picture.svg`);
  assert.equal(whole.status, 200);
  assert.equal(whole.headers.get('content-type'), 'image/svg+xml');
  assert.equal(await whole.text(), SVG);
  const part = await fetch(`${hosted.assets}picture.svg`, { headers: { range: 'bytes=5-8' } });
  assert.equal(part.status, 206);
  assert.equal(await part.text(), SVG.slice(5, 9));
  for (const name of ['app.json', 'backend.js', 'views/page.js']) {
    const outside = await fetch(new URL(`../${name}`, hosted.assets));
    assert.equal(outside.status, 404, name);
  }
  assert.equal((await fetch(`${hosted.assets}missing.svg`)).status, 404);
});

// ---- The space an app uses ----------------------------------------------------------

test('an app’s environment answers the space its data folder and its own assets take', async () => {
  const [made, written, put] = await look([
    { op: 'mkdir', at: { root: 'data', path: 'space' } },
    {
      op: 'writeBytes',
      at: { root: 'data', path: 'space/one.bin' },
      bytes: new Array(4096).fill(1),
    },
    { op: 'put', size: 3000 },
  ]);
  assert.deepEqual([made, written], [{ ok: null }, { ok: null }]);
  assert.equal(put!.error, undefined, put!.error);
  const [asset] = (await look([{ op: 'put', size: 3000 }])).map((o) => o.ok as string);
  assert.match(asset!, /^[0-9a-f]{64}$/);
  const environment = await daemon.client.apps.environment('files');
  assert.equal(environment.space, (await folderBytes(appData('files'))) + 3000);
  const plain = await daemon.client.apps.environment('plain');
  assert.equal(plain.space, await folderBytes(appData('plain')));
});

// ---- The database goes with the app's data -------------------------------------------

test('the database file goes with the app’s data, though the backend ran a moment before', async () => {
  const [counted] = await db([{ op: 'query', sql: 'SELECT count(*) AS n FROM notes' }]);
  assert.deepEqual(counted, { ok: [{ n: 4 }] });
  assert.ok((await daemon.client.apps.environment('records')).host, 'the backend runs');
  await daemon.client.apps.remove('records');
  const leftover = (await daemon.client.apps.leftovers()).find((l) => l.id === 'records');
  assert.equal(leftover?.appData, true, 'the data folder is left behind');
  assert.ok(existsSync(join(appData('records'), 'db.sqlite')));
  await daemon.client.apps.removeLeftover('records');
  assert.equal(existsSync(appData('records')), false, 'the folder and its database are gone');
});
