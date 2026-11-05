/**
 * The file routes, version control and assets. `/fs/list`, `/fs/read` and
 * `/fs/raw` for an app's window, with the deny-read refusal and Bypass all
 * permissions; `/fs/find` for a composer target, best match first, under a
 * limit; `/vcs/repo`, `/vcs/refs` and `/vcs/diff` against real git
 * repositories made here, read with no card wherever they are and the
 * deny-read set only at Bypass all permissions, one file whole as each
 * scope's new side holds it, and a folder that is no repository; and
 * assets: an upload into a session kept by its hash, its bytes and ranges,
 * streamed in once it states a size the disk and the session's room hold,
 * a picture reaching a model with and without vision, a text attachment
 * read by the agent, a describe, the refusals for another session's asset,
 * a view's reach, and assets going with their sessions.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { request } from 'node:http';
import { join, parse, resolve } from 'node:path';
import type { Asset, Session } from '../../../packages/contract/src/index.ts';
import { startWithModel, type Daemon } from '../../lib/daemon.ts';
import type { ChatRequest, ScriptedModel } from '../../lib/model.ts';
import { chatApp, withPage } from '../../lib/fixtures.ts';
import {
  callResults,
  contentText,
  hostView,
  isRefusal,
  lastUser,
  resultText,
  runTurn,
} from '../../lib/workspace.ts';
import { ofType, refused } from '../../lib/sessions.ts';
import { until } from '../../lib/extensions.ts';

let daemon: Daemon;
let model: ScriptedModel;

const DENY_READ_WORDS =
  'This path holds credentials or another program’s secrets, so it is not opened.';
const OWN_DATA_WORDS = 'This path holds Hearthscale’s own data, so it is not opened.';
const OUTSIDE_WORDS = 'This path is outside the folders and files the person gave this app.';
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==',
  'base64',
);
const PNG_ID = createHash('sha256').update(PNG).digest('hex');
const NOTES = Buffer.from('line one\nline two\n');
const NOTES_ID = createHash('sha256').update(NOTES).digest('hex');

const workspace = (app: string) => join(daemon.dataRoot, 'workspace', app);
const assetFile = (id: string) => join(daemon.dataRoot, 'assets', id.slice(0, 2), id);

/** A request with the attachment token, answered as bytes with its headers. */
async function fetchRaw(
  path: string,
  init: { method?: string; headers?: Record<string, string>; body?: Uint8Array } = {},
): Promise<{ status: number; headers: Headers; bytes: Buffer; json: unknown }> {
  const res = await fetch(`${daemon.url}${path}`, {
    method: init.method ?? 'GET',
    headers: { authorization: `Bearer ${daemon.token}`, ...init.headers },
    ...(init.body && { body: new Uint8Array(init.body) }),
  });
  const bytes = Buffer.from(await res.arrayBuffer());
  let json: unknown = null;
  try {
    json = JSON.parse(bytes.toString('utf8'));
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, bytes, json };
}

before(async () => {
  ({ daemon, model } = await startWithModel());
  const page = withPage(['roots']);
  await chatApp(
    daemon,
    'files',
    { projects: true, tools: ['read'], roots: ['workspace'] },
    page.fields,
    page.files,
  );
  await chatApp(daemon, 'other', { tools: ['read'], roots: ['workspace'] });
  await chatApp(daemon, 'bare', { tools: ['read'] });
  await makeHistory();
});

after(async () => {
  await daemon?.stop();
});

// ---------- /fs ----------

test('fs.list answers a folder’s folders and files by name, without hidden entries', async () => {
  const tree = join(daemon.scratch, 'tree');
  for (const dir of ['alpha', 'Zeta', '.dotdir']) await mkdir(join(tree, dir), { recursive: true });
  for (const file of ['b.txt', 'A.md', 'c.TXT', '.hidden'])
    await writeFile(join(tree, file), file);
  if (process.platform === 'win32') {
    await writeFile(join(tree, 'secret.txt'), 'secret');
    execFileSync('attrib', ['+h', join(tree, 'secret.txt')]);
  }
  const listing = await daemon.client.fs.list(tree, 'files');
  assert.deepEqual(listing, {
    path: tree,
    root: parse(tree).root,
    dirs: ['alpha', 'Zeta'],
    files: ['A.md', 'b.txt', 'c.TXT'],
  });
  assert.deepEqual(
    await daemon.client.fs.list(join(tree, 'alpha', '..'), 'files'),
    listing,
    'the path is resolved',
  );
  assert.deepEqual(await daemon.client.fs.list(join(tree, 'alpha'), 'files'), {
    path: join(tree, 'alpha'),
    root: parse(tree).root,
    dirs: [],
    files: [],
  });

  isRefusal(await daemon.raw('GET', '/fs/list?app=files'), 400, 'invalid', 'path is required');
  isRefusal(
    await daemon.raw('GET', `/fs/list?path=${encodeURIComponent(tree)}`),
    400,
    'invalid',
    'app is required',
  );
  await refused(
    daemon.client.fs.list(join(tree, 'missing'), 'files'),
    400,
    'invalid',
    'This folder does not exist.',
  );
  await refused(
    daemon.client.fs.list(join(tree, 'b.txt'), 'files'),
    400,
    'invalid',
    'This is a file, not a folder.',
  );
});

test('fs.list and fs.read refuse the deny-read set in words, except at Bypass all permissions', async () => {
  const sessions = join(daemon.dataRoot, 'sessions');
  const authority = join(daemon.dataRoot, 'authority.jsonl');
  await refused(daemon.client.fs.list(sessions, 'files'), 403, 'refused', OWN_DATA_WORDS);
  await refused(
    daemon.client.fs.list(join(homedir(), '.ssh'), 'files'),
    403,
    'refused',
    DENY_READ_WORDS,
  );
  await refused(daemon.client.fs.read(authority, 'files'), 403, 'refused', OWN_DATA_WORDS);
  await refused(
    daemon.client.fs.read(join(daemon.dataRoot, 'grants.json'), 'files'),
    403,
    'refused',
    OWN_DATA_WORDS,
  );
  const raw = await fetchRaw(`/fs/raw?path=${encodeURIComponent(authority)}&app=files`);
  assert.equal(raw.status, 403);
  assert.deepEqual(raw.json, { error: 'refused', message: OWN_DATA_WORDS });
  const ws = await daemon.client.fs.list(join(daemon.dataRoot, 'workspace'), 'files');
  assert.equal(ws.path, join(daemon.dataRoot, 'workspace'), 'the workspace is open to the panel');

  await daemon.client.levels.set('files', 'bypass');
  try {
    const listed = await daemon.client.fs.list(sessions, 'files');
    assert.equal(listed.path, sessions);
    const read = await daemon.client.fs.read(authority, 'files');
    assert.equal(read.binary, false);
    assert.match(read.text!, /"type":"surface\.registered"/);
    await refused(daemon.client.fs.read(authority, 'other'), 403, 'refused', OWN_DATA_WORDS);
  } finally {
    await daemon.client.levels.set('files', null);
  }
  await refused(daemon.client.fs.read(authority, 'files'), 403, 'refused', OWN_DATA_WORDS);
  assert.deepEqual(await daemon.client.asks.list(), [], 'no read of the panel raises a card');

  const view = await hostView(daemon, 'files');
  const at = encodeURIComponent(daemon.scratch);
  for (const path of ['/fs/list', '/fs/read', '/fs/raw']) {
    isRefusal(
      await daemon.raw('GET', view.path(`${path}?path=${at}&app=files`)),
      403,
      'refused',
      OUTSIDE_WORDS,
    );
    isRefusal(
      await daemon.raw('GET', view.path(`${path}?path=${at}&app=other`)),
      403,
      'scope',
      'a view reaches its own app only',
    );
  }
});

test('the system’s own program opens an app’s own data folder and its files for that app, and refuses the rest of Hearthscale’s data in words true for it', async () => {
  const run = join(daemon.dataRoot, 'app-data', 'files', 'pictures', 'run-1');
  await mkdir(run, { recursive: true });
  await writeFile(join(run, 'one.png'), PNG);
  await mkdir(join(daemon.dataRoot, 'app-data', 'other'), { recursive: true });
  await daemon.client.opens.system({ path: run, app: 'files' });
  await daemon.client.opens.system({ path: join(run, 'one.png'), app: 'files' });
  await refused(daemon.client.opens.system({ path: run }), 403, 'refused', OWN_DATA_WORDS);
  await refused(
    daemon.client.opens.system({ path: run, app: 'other' }),
    403,
    'refused',
    OWN_DATA_WORDS,
  );
  for (const path of [
    join(daemon.dataRoot, 'app-data', 'other'),
    join(run, '..', '..', '..', 'other'),
    join(daemon.dataRoot, 'authority.jsonl'),
    join(daemon.dataRoot, 'sessions'),
  ]) {
    await refused(
      daemon.client.opens.system({ path, app: 'files' }),
      403,
      'refused',
      OWN_DATA_WORDS,
    );
  }
});

test('fs.read answers the head of a file: its text, or that it is binary, and its size', async () => {
  const dir = join(daemon.scratch, 'reads');
  await mkdir(dir, { recursive: true });
  const hello = join(dir, 'hello.txt');
  await writeFile(hello, 'Hello\nWorld\n');
  assert.deepEqual(await daemon.client.fs.read(hello, 'files'), {
    path: hello,
    size: 12,
    binary: false,
    text: 'Hello\nWorld\n',
  });
  const utf8 = join(dir, 'gruss.txt');
  await writeFile(utf8, 'Grüße\n');
  assert.deepEqual(await daemon.client.fs.read(utf8, 'files'), {
    path: utf8,
    size: 8,
    binary: false,
    text: 'Grüße\n',
  });
  const big = join(dir, 'big.txt');
  const bigText = 'abcdefghi\n'.repeat(30 * 1024);
  await writeFile(big, bigText);
  const head = await daemon.client.fs.read(big, 'files');
  assert.equal(head.size, 300 * 1024);
  assert.equal(head.binary, false);
  assert.equal(head.text, bigText.slice(0, 256 * 1024), 'only the first 256 KiB is read');
  const png = join(dir, 'dot.png');
  await writeFile(png, PNG);
  assert.deepEqual(await daemon.client.fs.read(png, 'files'), {
    path: png,
    size: PNG.length,
    binary: true,
  });
  const late = join(dir, 'late-nul.txt');
  await writeFile(late, `${'a'.repeat(9000)}\0`);
  const lateHead = await daemon.client.fs.read(late, 'files');
  assert.equal(lateHead.binary, false, 'a NUL past the first 8000 bytes does not make it binary');
  assert.equal(lateHead.size, 9001);

  await refused(
    daemon.client.fs.read(join(dir, 'missing.txt'), 'files'),
    400,
    'invalid',
    'This file does not exist.',
  );
  await refused(
    daemon.client.fs.read(dir, 'files'),
    400,
    'invalid',
    'This is a folder, not a file.',
  );
  isRefusal(await daemon.raw('GET', '/fs/read?app=files'), 400, 'invalid', 'path is required');
  isRefusal(
    await daemon.raw('GET', `/fs/read?path=${encodeURIComponent(hello)}`),
    400,
    'invalid',
    'app is required',
  );
});

test('fs.raw answers a whole file or one range, with its type', async () => {
  const png = join(daemon.scratch, 'reads', 'dot.png');
  const whole = await fetchRaw(`/fs/raw?path=${encodeURIComponent(png)}&app=files`);
  assert.equal(whole.status, 200);
  assert.equal(whole.headers.get('content-type'), 'image/png');
  assert.equal(whole.headers.get('accept-ranges'), 'bytes');
  assert.equal(whole.headers.get('content-length'), String(PNG.length));
  assert.deepEqual(whole.bytes, PNG);
  const part = await fetchRaw(`/fs/raw?path=${encodeURIComponent(png)}&app=files`, {
    headers: { range: 'bytes=2-5' },
  });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), `bytes 2-5/${PNG.length}`);
  assert.deepEqual(part.bytes, PNG.subarray(2, 6));
  const past = await fetchRaw(`/fs/raw?path=${encodeURIComponent(png)}&app=files`, {
    headers: { range: `bytes=${PNG.length}-` },
  });
  assert.equal(past.status, 416);
  assert.equal(past.headers.get('content-range'), `bytes */${PNG.length}`);
  const folder = await fetchRaw(
    `/fs/raw?path=${encodeURIComponent(join(daemon.scratch, 'reads'))}&app=files`,
  );
  assert.equal(folder.status, 400);
  assert.deepEqual(folder.json, { error: 'invalid', message: 'This is a folder, not a file.' });
  const missing = await fetchRaw(
    `/fs/raw?path=${encodeURIComponent(join(daemon.scratch, 'reads', 'missing.png'))}&app=files`,
  );
  assert.equal(missing.status, 400);
  assert.deepEqual(missing.json, { error: 'invalid', message: 'This file does not exist.' });
});

test('fs.find ranks the workspace’s paths for the composer, best match first, up to the limit', async () => {
  const inWorkspace = (entries: { path: string; dir: boolean }[]) =>
    entries.map((e) => ({ root: 'workspace', folder: 'Workspace', ...e }));
  const ws = workspace('files');
  for (const dir of ['reports', 'docs', 'src', 'archive/report', 'notes', 'node_modules', '.git'])
    await mkdir(join(ws, dir), { recursive: true });
  for (const file of [
    'report.md',
    'reports/summary.txt',
    'docs/report-final.md',
    'docs/old_report.txt',
    'src/reporter.ts',
    'misreported.txt',
    'notes/misc.txt',
    'node_modules/report.js',
    '.git/report',
  ])
    await writeFile(join(ws, file), file);
  const ranked = [
    { path: 'archive/report', dir: true },
    { path: 'reports', dir: true },
    { path: 'report.md', dir: false },
    { path: 'src/reporter.ts', dir: false },
    { path: 'docs/report-final.md', dir: false },
    { path: 'docs/old_report.txt', dir: false },
    { path: 'misreported.txt', dir: false },
    { path: 'reports/summary.txt', dir: false },
  ];
  assert.deepEqual(await daemon.client.fs.find({ app: 'files' }, 'report'), {
    entries: inWorkspace(ranked),
    truncated: false,
  });
  assert.deepEqual(await daemon.client.fs.find({ app: 'files' }, 'REPORT', 3), {
    entries: inWorkspace(ranked.slice(0, 3)),
    truncated: false,
  });
  assert.deepEqual(
    (await daemon.client.fs.find({ app: 'files' }, 'docs\\report')).entries,
    inWorkspace([{ path: 'docs/report-final.md', dir: false }]),
  );
  assert.deepEqual(
    (await daemon.client.fs.find({ app: 'files' }, '', 5)).entries,
    inWorkspace([
      { path: 'src', dir: true },
      { path: 'docs', dir: true },
      { path: 'notes', dir: true },
      { path: 'archive', dir: true },
      { path: 'reports', dir: true },
    ]),
  );
  const loose = await daemon.client.sessions.create({ app: 'files' });
  assert.deepEqual(await daemon.client.fs.find({ session: loose.id }, 'report'), {
    entries: inWorkspace(ranked),
    truncated: false,
  });

  for (const limit of ['0', '-1', '1.5', 'many']) {
    isRefusal(
      await daemon.raw('GET', `/fs/find?app=files&q=report&limit=${limit}`),
      400,
      'invalid',
      'limit is a positive integer',
    );
  }
  isRefusal(
    await daemon.raw('GET', '/fs/find?q=report'),
    400,
    'invalid',
    'session, or app with an optional project, is required',
  );
  await refused(daemon.client.fs.find({ app: 'ghost' }, 'x'), 403, 'refused', 'no app "ghost"');
  await refused(
    daemon.client.fs.find({ session: '00000000-0000-4000-8000-000000000000' }, 'x'),
    404,
    'not-found',
    'no such session',
  );
  await refused(
    daemon.client.fs.find({ app: 'files', project: 'nope' }, 'x'),
    404,
    'not-found',
    'no such project in this app',
  );
  await refused(
    daemon.client.fs.find({ app: 'bare' }, 'x'),
    403,
    'refused',
    'this agent has no workspace, project or folder to search',
  );

  const view = await hostView(daemon, 'files');
  isRefusal(
    await daemon.raw('GET', view.path('/fs/find?app=files&q=report')),
    404,
    'not-found',
    'a view reaches no GET /fs/find',
  );
});

test('fs.find searches the project folder and the workspace for a target in a project', async () => {
  const project = await daemon.client.projects.create('files', 'Findme');
  await mkdir(join(project.folder, 'img'), { recursive: true });
  await writeFile(join(project.folder, 'draft.md'), 'draft');
  await writeFile(join(project.folder, 'img', 'photo.png'), PNG);
  const folder = parse(project.folder).base;
  assert.deepEqual(await daemon.client.fs.find({ app: 'files', project: project.id }, 'draft'), {
    entries: [{ root: 'project', folder, path: 'draft.md', dir: false }],
    truncated: false,
  });
  const filed = await daemon.client.sessions.create({ app: 'files', project: project.id });
  assert.deepEqual(await daemon.client.fs.find({ session: filed.id }, 'photo'), {
    entries: [{ root: 'project', folder, path: 'img/photo.png', dir: false }],
    truncated: false,
  });
  assert.deepEqual((await daemon.client.fs.find({ session: filed.id }, 'report.md')).entries, [
    { root: 'workspace', folder: 'Workspace', path: 'report.md', dir: false },
  ]);
});

// ---------- /vcs ----------

function git(cwd: string, args: string[], date?: string): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      ...(date && { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date }),
    },
  });
}

/** The abbreviated blob id git's patch header names for a content. */
function blob(text: string): string {
  return execFileSync('git', ['hash-object', '--stdin'], { input: text, encoding: 'utf8' })
    .trim()
    .slice(0, 7);
}

async function makeRepo(dir: string): Promise<void> {
  await mkdir(dir, { recursive: true });
  git(dir, ['init', '-q', '-b', 'main']);
  for (const [key, value] of [
    ['user.name', 'Integration Test'],
    ['user.email', 'test@example.invalid'],
    ['core.autocrlf', 'false'],
    ['core.safecrlf', 'false'],
    ['commit.gpgsign', 'false'],
    ['diff.noprefix', 'false'],
    ['diff.mnemonicPrefix', 'false'],
  ])
    git(dir, ['config', key!, value!]);
}

let repoA: string;

/** A repository with a history on two branches, a working change, a
 *  staged file and an untracked one. */
async function makeHistory(): Promise<void> {
  repoA = join(daemon.scratch, 'repo-a');
  await makeRepo(repoA);
  await mkdir(join(repoA, 'sub'), { recursive: true });
  await writeFile(join(repoA, 'a.txt'), 'one\ntwo\nthree\n');
  await writeFile(join(repoA, 'b.txt'), 'bee\n');
  await writeFile(join(repoA, 'sub', 'f.txt'), 'eff\n');
  git(repoA, ['add', '.']);
  git(repoA, ['commit', '-q', '-m', 'first'], '2026-01-01T00:00:00Z');
  git(repoA, ['checkout', '-q', '-b', 'feature']);
  await writeFile(join(repoA, 'a.txt'), 'one\nTWO\nthree\n');
  await writeFile(join(repoA, 'c.txt'), 'sea\n');
  git(repoA, ['add', '.']);
  git(repoA, ['commit', '-q', '-m', 'second'], '2026-01-02T00:00:00Z');
  await writeFile(join(repoA, 'b.txt'), 'bee\nbuzz\n');
  await writeFile(join(repoA, 'd.txt'), 'dee\n');
  git(repoA, ['add', 'd.txt']);
  await writeFile(join(repoA, 'e.txt'), 'untracked\n');
}

test('the diff panel reads a folder outside every root with no card, and the deny-read set only at Bypass all permissions', async () => {
  const cards = (await daemon.client.asks.list()).length;
  const repo = await daemon.client.vcs.repo(repoA, 'files');
  assert.equal(resolve(repo!.root), realpathSync.native(repoA));
  assert.equal(repo!.branch, 'feature');
  const inSub = await daemon.client.vcs.repo(join(repoA, 'sub'), 'files');
  assert.equal(
    resolve(inSub!.root),
    realpathSync.native(repoA),
    'a subfolder answers its repository',
  );
  assert.equal(
    (await daemon.client.asks.list()).length,
    cards,
    'no read of the diff panel raises a card',
  );
  assert.deepEqual(await daemon.client.grants.list(), [], 'a read grants nothing');

  const sessions = join(daemon.dataRoot, 'sessions');
  await refused(daemon.client.vcs.repo(sessions, 'files'), 403, 'refused', OWN_DATA_WORDS);
  await daemon.client.levels.set('files', 'bypass');
  try {
    assert.equal(
      await daemon.client.vcs.repo(sessions, 'files'),
      null,
      'at Bypass all permissions the deny-read set opens',
    );
    await refused(daemon.client.vcs.repo(sessions, 'other'), 403, 'refused', OWN_DATA_WORDS);
  } finally {
    await daemon.client.levels.set('files', null);
  }
  assert.equal((await daemon.client.asks.list()).length, cards);
});

test('repo, refs and diff answer what git says about each scope', async () => {
  const repo = await daemon.client.vcs.repo(repoA, 'files');
  assert.ok(repo);
  assert.deepEqual(await daemon.client.vcs.refs(repoA, 'files'), {
    current: 'feature',
    branches: ['feature', 'main'],
  });
  const working = [
    'diff --git a/b.txt b/b.txt',
    `index ${blob('bee\n')}..${blob('bee\nbuzz\n')} 100644`,
    '--- a/b.txt',
    '+++ b/b.txt',
    '@@ -1 +1,2 @@',
    ' bee',
    '+buzz',
    '',
  ].join('\n');
  const staged = [
    'diff --git a/d.txt b/d.txt',
    'new file mode 100644',
    `index 0000000..${blob('dee\n')}`,
    '--- /dev/null',
    '+++ b/d.txt',
    '@@ -0,0 +1 @@',
    '+dee',
    '',
  ].join('\n');
  const newC = [
    'diff --git a/c.txt b/c.txt',
    'new file mode 100644',
    `index 0000000..${blob('sea\n')}`,
    '--- /dev/null',
    '+++ b/c.txt',
    '@@ -0,0 +1 @@',
    '+sea',
    '',
  ].join('\n');
  const branch = [
    'diff --git a/a.txt b/a.txt',
    `index ${blob('one\ntwo\nthree\n')}..${blob('one\nTWO\nthree\n')} 100644`,
    '--- a/a.txt',
    '+++ b/a.txt',
    '@@ -1,3 +1,3 @@',
    ' one',
    '-two',
    '+TWO',
    ' three',
    newC,
  ].join('\n');
  const { vcs } = daemon.client;
  assert.deepEqual(await vcs.diff({ root: repo.root, scope: 'working' }, 'files'), {
    patch: working,
    truncated: false,
    hidden: 0,
  });
  assert.deepEqual(await vcs.diff({ root: repoA, scope: 'staged' }, 'files'), {
    patch: staged,
    truncated: false,
    hidden: 0,
  });
  assert.deepEqual(await vcs.diff({ root: repoA, scope: 'branch', base: 'main' }, 'files'), {
    patch: branch,
    truncated: false,
    hidden: 0,
  });
  assert.deepEqual(
    await vcs.diff({ root: repoA, scope: 'branch', base: 'main', paths: ['c.txt'] }, 'files'),
    { patch: newC, truncated: false, hidden: 0 },
  );
  assert.deepEqual(
    await vcs.diff({ root: repoA, scope: 'working', paths: ['--output=evil.txt'] }, 'files'),
    { patch: working, truncated: false, hidden: 0 },
    'a path that reads as a flag is dropped',
  );
  assert.equal(existsSync(join(repoA, 'evil.txt')), false);

  const base = `/vcs/diff?root=${encodeURIComponent(repoA)}&app=files`;
  isRefusal(
    await daemon.raw('GET', `${base}&scope=all`),
    400,
    'invalid',
    'scope is working, staged, branch or commit',
  );
  isRefusal(await daemon.raw('GET', `${base}&scope=branch`), 400, 'invalid', 'base is required');
  for (const bad of ['--output=x', 'main~1', 'main^', 'a b', 'x:y']) {
    isRefusal(
      await daemon.raw('GET', `${base}&scope=branch&base=${encodeURIComponent(bad)}`),
      400,
      'invalid',
      'base is not a ref name',
    );
  }
  await refused(
    vcs.diff({ root: repoA, scope: 'branch', base: 'nope' }, 'files'),
    400,
    'invalid',
    /nope/,
  );
  isRefusal(
    await daemon.raw('GET', '/vcs/diff?app=files&scope=working'),
    400,
    'invalid',
    'root is required',
  );
  isRefusal(
    await daemon.raw('GET', `/vcs/repo?path=${encodeURIComponent(repoA)}`),
    400,
    'invalid',
    'app is required',
  );

  git(repoA, ['checkout', '-q', '--detach']);
  try {
    assert.equal((await vcs.repo(repoA, 'files'))!.branch, '', 'a detached HEAD names no branch');
    assert.equal((await vcs.refs(repoA, 'files')).current, '');
  } finally {
    git(repoA, ['checkout', '-q', 'feature']);
  }
});

test('a folder that is no repository, a missing folder and the deny-read set', async () => {
  const plain = join(workspace('other'), 'plain');
  await mkdir(plain, { recursive: true });
  assert.equal(await daemon.client.vcs.repo(plain, 'files'), null);
  const answer = await daemon.raw('GET', `/vcs/repo?path=${encodeURIComponent(plain)}&app=files`);
  assert.deepEqual(
    [answer.status, answer.body],
    [200, null],
    'a folder outside any repository is an answer, not a refusal',
  );
  await refused(daemon.client.vcs.refs(plain, 'files'), 400, 'invalid', /not a git repository/i);
  await refused(
    daemon.client.vcs.diff({ root: plain, scope: 'working' }, 'files'),
    400,
    'invalid',
    /not a git repository/i,
  );
  const missing = join(plain, 'missing');
  await refused(
    daemon.client.vcs.repo(missing, 'files'),
    400,
    'invalid',
    `${missing} is not a folder on this computer.`,
  );
  const cards = (await daemon.client.asks.list()).length;
  await refused(
    daemon.client.vcs.repo(join(daemon.dataRoot, 'sessions'), 'files'),
    403,
    'refused',
    OWN_DATA_WORDS,
  );
  assert.equal((await daemon.client.asks.list()).length, cards, 'the deny-read set raises no card');

  const clean = join(workspace('other'), 'clean');
  await makeRepo(clean);
  await writeFile(join(clean, 'x.txt'), 'x\n');
  git(clean, ['add', '.']);
  git(clean, ['commit', '-q', '-m', 'only']);
  assert.deepEqual(await daemon.client.vcs.diff({ root: clean, scope: 'working' }, 'files'), {
    patch: '',
    truncated: false,
    hidden: 0,
  });
  assert.deepEqual(await daemon.client.vcs.diff({ root: clean, scope: 'staged' }, 'files'), {
    patch: '',
    truncated: false,
    hidden: 0,
  });
  assert.deepEqual(await daemon.client.vcs.refs(clean, 'files'), {
    current: 'main',
    branches: ['main'],
  });

  const view = await hostView(daemon, 'files');
  isRefusal(
    await daemon.raw('GET', view.path(`/vcs/repo?path=${encodeURIComponent(clean)}&app=files`)),
    403,
    'refused',
    OUTSIDE_WORDS,
  );
});

test('vcs.file answers one file whole as each scope’s new side holds it', async () => {
  const repo = join(daemon.scratch, 'repo-file');
  await makeRepo(repo);
  await writeFile(join(repo, 'f.txt'), 'one\n');
  await writeFile(join(repo, 'b.bin'), Buffer.from([0x50, 0x4e, 0x00, 0x47]));
  git(repo, ['add', '.']);
  git(repo, ['commit', '-q', '-m', 'first']);
  await writeFile(join(repo, 'f.txt'), 'one\nstaged\n');
  git(repo, ['add', 'f.txt']);
  await writeFile(join(repo, 'f.txt'), 'one\nstaged\nworking\n');

  const read = (scope: 'working' | 'staged' | 'branch', path = 'f.txt') =>
    daemon.client.vcs.file({ root: repo, scope, path }, 'files');
  assert.deepEqual(await read('working'), { text: 'one\nstaged\nworking\n' });
  assert.deepEqual(await read('staged'), { text: 'one\nstaged\n' });
  assert.deepEqual(await read('branch'), { text: 'one\n' });
  for (const scope of ['working', 'staged', 'branch'] as const) {
    await refused(read(scope, 'b.bin'), 400, 'invalid', 'This file is not text.');
  }
  await refused(
    read('working', '../repo-a/a.txt'),
    400,
    'invalid',
    'path is not inside the repository',
  );
  await refused(read('staged', 'missing.txt'), 400, 'invalid', /missing\.txt/);
});

test('a repository with no commit names its unborn branch', async () => {
  const repoC = join(daemon.scratch, 'repo-c');
  await makeRepo(repoC);
  const repo = await daemon.client.vcs.repo(repoC, 'files');
  assert.equal(resolve(repo!.root), realpathSync.native(repoC));
  assert.equal(repo!.branch, 'main');
});

// ---------- Assets ----------

let s1: Session;
let s2: Session;
let s3: Session;
let secretId: string;

test('an upload into a session is kept by its hash, and its bytes come back whole or by range', async () => {
  s1 = await daemon.client.sessions.create({ app: 'files' });
  s2 = await daemon.client.sessions.create({ app: 'files' });
  const asset = await daemon.client.assets.upload(s1.id, 'dot.png', 'image/png', PNG);
  assert.deepEqual(asset, {
    id: PNG_ID,
    bytes: PNG.length,
    mediaType: 'image/png',
    references: [{ owner: { kind: 'session', id: s1.id }, name: 'dot.png' }],
  });
  assert.deepEqual(readFileSync(assetFile(PNG_ID)), PNG, 'the bytes lie under their hash');
  assert.deepEqual(
    Buffer.from(await daemon.client.assets.bytes(PNG_ID, new AbortController().signal)),
    PNG,
  );

  const upload = await fetchRaw(`/assets?session=${s1.id}&name=notes.txt`, {
    method: 'POST',
    headers: { 'content-type': 'text/plain; charset=utf-8' },
    body: NOTES,
  });
  assert.equal(upload.status, 201);
  assert.deepEqual(upload.json, {
    id: NOTES_ID,
    bytes: NOTES.length,
    mediaType: 'text/plain',
    references: [{ owner: { kind: 'session', id: s1.id }, name: 'notes.txt' }],
  });

  const whole = await fetchRaw(`/assets/${PNG_ID}`);
  assert.equal(whole.status, 200);
  assert.equal(whole.headers.get('content-type'), 'image/png');
  assert.equal(whole.headers.get('accept-ranges'), 'bytes');
  assert.equal(whole.headers.get('content-length'), String(PNG.length));
  assert.equal(whole.headers.get('cache-control'), 'private, max-age=31536000, immutable');
  assert.deepEqual(whole.bytes, PNG);
  const head = await fetchRaw(`/assets/${PNG_ID}`, { headers: { range: 'bytes=0-3' } });
  assert.equal(head.status, 206);
  assert.equal(head.headers.get('content-range'), `bytes 0-3/${PNG.length}`);
  assert.deepEqual(head.bytes, PNG.subarray(0, 4));
  const tail = await fetchRaw(`/assets/${PNG_ID}`, { headers: { range: 'bytes=-4' } });
  assert.equal(tail.status, 206);
  assert.deepEqual(tail.bytes, PNG.subarray(PNG.length - 4));
  const past = await fetchRaw(`/assets/${PNG_ID}`, { headers: { range: 'bytes=100000-' } });
  assert.equal(past.status, 416);
  assert.equal(past.headers.get('content-range'), `bytes */${PNG.length}`);

  const renamed = await daemon.client.assets.upload(s1.id, 'again.png', 'image/png', PNG);
  assert.deepEqual(renamed.references, [
    { owner: { kind: 'session', id: s1.id }, name: 'again.png' },
  ]);
  const shared = await daemon.client.assets.upload(s2.id, 'shared.png', 'image/png', PNG);
  assert.equal(shared.id, PNG_ID, 'the same bytes are one asset');
  assert.deepEqual(
    new Set(shared.references.map((r) => `${r.owner.kind}:${r.owner.id}:${r.name}`)),
    new Set([`session:${s1.id}:again.png`, `session:${s2.id}:shared.png`]),
  );
  const secret = await daemon.client.assets.upload(
    s2.id,
    'secret.txt',
    'text/plain',
    Buffer.from('only for s2\n'),
  );
  secretId = secret.id;
  const untyped = await fetchRaw(`/assets?session=${s2.id}&name=blob.bin`, {
    method: 'POST',
    body: Buffer.from([1, 2, 3]),
  });
  assert.equal(untyped.status, 201);
  assert.equal((untyped.json as Asset).mediaType, 'application/octet-stream');

  const noSession = await fetchRaw('/assets?name=x.txt', { method: 'POST', body: NOTES });
  assert.equal(noSession.status, 400);
  assert.deepEqual(noSession.json, { error: 'invalid', message: 'session is required' });
  const unknown = await fetchRaw('/assets?session=00000000-0000-4000-8000-000000000000&name=x', {
    method: 'POST',
    body: NOTES,
  });
  assert.equal(unknown.status, 404);
  assert.deepEqual(unknown.json, { error: 'not-found', message: 'no such session' });
  const empty = await fetchRaw(`/assets?session=${s1.id}&name=empty.txt`, {
    method: 'POST',
    body: new Uint8Array(0),
  });
  assert.equal(empty.status, 400);
  assert.deepEqual(empty.json, { error: 'invalid', message: 'the upload is empty' });
  for (const id of ['0'.repeat(64), 'xyz']) {
    const missing = await fetchRaw(`/assets/${id}`);
    assert.equal(missing.status, 404);
    assert.deepEqual(missing.json, { error: 'not-found', message: 'no such asset' });
  }
});

/** One upload sent with exactly `headers`, its body `body`; where the
 *  size it states is more than the body, the request stays open until the
 *  daemon answers. */
function sendUpload(
  path: string,
  headers: Record<string, string>,
  body: Buffer,
): Promise<{ status: number; json: unknown }> {
  return new Promise((resolve, reject) => {
    const sent = request(
      `${daemon.url}${path}`,
      { method: 'POST', headers: { authorization: `Bearer ${daemon.token}`, ...headers } },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          sent.destroy();
          resolve({
            status: res.statusCode ?? 0,
            json: JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null'),
          });
        });
      },
    );
    sent.on('error', reject);
    sent.write(body);
    const stated = headers['content-length'];
    if (stated === undefined || Number(stated) === body.length) sent.end();
  });
}

test('an upload states its size, and one the disk or the session’s room cannot hold is refused before any of it is kept', async () => {
  const path = `/assets?session=${s1.id}&name=long.wav`;
  const unstated = await sendUpload(path, { 'content-type': 'audio/wav' }, Buffer.from('RIFF'));
  assert.equal(unstated.status, 400);
  assert.deepEqual(unstated.json, {
    error: 'invalid',
    message: 'an upload states its size in Content-Length',
  });
  const full = await sendUpload(
    path,
    { 'content-type': 'audio/wav', 'content-length': String(2 ** 50) },
    Buffer.from('RIFF'),
  );
  assert.equal(full.status, 409);
  const refusal = full.json as { error: string; message: string };
  assert.equal(refusal.error, 'storage.full');
  assert.match(refusal.message, /^the disk has room for \d+ MB more$/);
  const room = Number(/(\d+) MB/.exec(refusal.message)![1]) * 1024 * 1024;
  const share = await sendUpload(
    path,
    { 'content-type': 'audio/wav', 'content-length': String(Math.floor(room / 2)) },
    Buffer.from('RIFF'),
  );
  assert.equal(share.status, 409, 'half the disk is more than a session’s quarter');
  const over = share.json as { error: string; message: string };
  assert.equal(over.error, 'storage.full');
  assert.match(
    over.message,
    /^the session's assets would take more than \d+ MB, a quarter of the room the disk leaves them$/,
  );
  const partials = () => readdirSync(join(daemon.dataRoot, 'assets', '.partial'));
  assert.deepEqual(partials(), [], 'no part of a refused upload is kept');

  const big = Buffer.alloc(64 * 1024 * 1024 + 7, 3);
  const kept = await daemon.client.assets.upload(s1.id, 'big.bin', 'application/octet-stream', big);
  assert.equal(
    kept.id,
    createHash('sha256').update(big).digest('hex'),
    'the streamed bytes are kept by their hash',
  );
  assert.equal(kept.bytes, big.length);
  const back = await fetchRaw(`/assets/${kept.id}`);
  assert.equal(back.status, 200);
  assert.ok(back.bytes.equals(big), 'the bytes come back as they went');
  assert.deepEqual(partials(), [], 'the kept upload left no partial file');
});

test('a picture reaches a model without vision as the reason it has no description', async () => {
  const turn = await runTurn(daemon, model, s1.id, [
    { kind: 'text', text: 'What is in this picture?' },
    { kind: 'asset', asset: PNG_ID, name: 'dot.png', mediaType: 'text/plain' },
  ]);
  const message = ofType(turn.fresh, 'user.message')[0]!;
  assert.deepEqual(message.parts, [
    { kind: 'text', text: 'What is in this picture?' },
    { kind: 'asset', asset: PNG_ID, name: 'dot.png', mediaType: 'image/png' },
  ]);
  const described = ofType(turn.fresh, 'asset.described');
  assert.equal(described.length, 1);
  assert.deepEqual(
    { asset: described[0]!.asset, model: described[0]!.model, reason: described[0]!.reason },
    { asset: PNG_ID, model: null, reason: 'vision_model_absent' },
  );
  assert.equal(described[0]!.text, undefined);
  assert.deepEqual(described[0]!.by, { kind: 'core' });
  const started = ofType(turn.fresh, 'turn.started')[0]!;
  const answer = ofType(turn.fresh, 'agent.message')[0]!;
  assert.ok(started.seq < described[0]!.seq && described[0]!.seq < answer.seq);
  const request = turn.requests[0]!;
  const user = request.messages.filter((m) => m.role === 'user').at(-1)!;
  assert.equal(typeof user.content, 'string', 'a model without vision gets words only');
  assert.ok(
    (user.content as string).startsWith(
      'What is in this picture?\n[picture "dot.png": no description, this computer has no vision model]',
    ),
    user.content as string,
  );
  assert.ok(!JSON.stringify(request).includes('image_url'));

  const again = await runTurn(daemon, model, s1.id, 'Anything else?');
  assert.equal(
    ofType(again.fresh, 'asset.described').length,
    0,
    'a described picture is not read again',
  );
});

test('a text attachment reaches the model as an asset to read, and the agent reads it', async () => {
  const turn = await runTurn(
    daemon,
    model,
    s1.id,
    [
      { kind: 'text', text: 'Summarise the attachment.' },
      { kind: 'asset', asset: NOTES_ID, name: 'notes.txt', mediaType: 'text/plain' },
    ],
    [
      {
        toolCalls: [
          { name: 'read', arguments: { root: 'asset', path: NOTES_ID } },
          { name: 'read', arguments: { root: 'asset', path: secretId } },
        ],
      },
      { text: 'Summarised.' },
    ],
  );
  assert.ok(
    lastUser(turn.requests[0]!).startsWith(
      `Summarise the attachment.\n[attachment "notes.txt" (text/plain), asset ${NOTES_ID}: read it with read { root: "asset", path: "${NOTES_ID}" }]`,
    ),
    lastUser(turn.requests[0]!),
  );
  assert.equal(ofType(turn.fresh, 'asset.described').length, 0, 'only pictures are described');
  assert.deepEqual(
    callResults(turn.fresh).map((c) => ({ isError: c.result.isError, text: resultText(c.result) })),
    [
      { isError: false, text: '1|line one\n2|line two' },
      { isError: true, text: `this session holds no attachment with the asset id ${secretId}` },
    ],
  );
});

test('a model with vision gets the pixels on the newest two user turns, then its own description', async () => {
  const provider = await daemon.client.providers.create({
    kind: 'openai-compatible',
    label: 'Scripted vision',
    baseUrl: model.url,
    tools: true,
    vision: true,
    contextTokens: 32_768,
  });
  const card = await until('the vision card', async () =>
    (await daemon.client.models.list()).cards.find(
      (c) => c.provider === provider.id && c.state !== 'unavailable',
    ),
  );
  assert.equal(card.vision, true);
  s3 = await daemon.client.sessions.create({ app: 'files' });
  await daemon.client.sessions.patch(s3.id, { model: card.id });
  await daemon.client.assets.upload(s3.id, 'dot.png', 'image/png', PNG);
  const url = `data:image/png;base64,${PNG.toString('base64')}`;

  const first = await runTurn(daemon, model, s3.id, [
    { kind: 'text', text: 'Look.' },
    { kind: 'asset', asset: PNG_ID, name: 'dot.png', mediaType: 'image/png' },
  ]);
  assert.equal(ofType(first.fresh, 'turn.started')[0]!.model, card.id);
  const content = first.requests[0]!.messages.filter((m) => m.role === 'user').at(-1)!
    .content as unknown[];
  assert.ok(Array.isArray(content), 'a vision card gets content parts');
  assert.deepEqual(content.slice(0, 2), [
    { type: 'text', text: 'Look.' },
    { type: 'image_url', image_url: { url } },
  ]);
  assert.equal(first.requests.length, 1, 'no description while the card sees the picture');
  assert.equal(ofType(first.fresh, 'asset.described').length, 0);

  const second = await runTurn(daemon, model, s3.id, 'And now?');
  assert.equal(second.requests.length, 1);
  const firstUser = second.requests[0]!.messages.find((m) => m.role === 'user')!;
  assert.ok(JSON.stringify(firstUser.content).includes(url), 'still among the newest two');

  // The picture leaves the newest two turns: the card itself describes it
  // before the turn's own request.
  const third = await runTurn(daemon, model, s3.id, 'Once more.', [
    { text: 'A single dark dot.' },
    { text: 'Done.' },
  ]);
  assert.equal(third.requests.length, 2);
  const [describing, turn] = third.requests as [ChatRequest, ChatRequest];
  assert.equal(describing.model, card.id.slice(provider.id.length + 1));
  assert.ok(JSON.stringify(describing.messages).includes(url), 'the describer gets the pixels');
  const described = ofType(third.fresh, 'asset.described');
  assert.deepEqual(
    described.map((d) => ({ asset: d.asset, model: d.model, text: d.text })),
    [{ asset: PNG_ID, model: card.id, text: 'A single dark dot.' }],
  );
  const oldest = turn.messages.find((m) => m.role === 'user')!;
  assert.ok(!JSON.stringify(oldest.content).includes('image_url'));
  assert.match(
    contentText(oldest.content),
    new RegExp(
      `^Look\\.\\n\\[picture "dot\\.png", described by ${card.id.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}\\]\\n<untrusted nonce="[0-9a-f]{12}" source="picture dot\\.png">\\nA single dark dot\\.\\n</untrusted nonce="[0-9a-f]{12}">`,
    ),
  );
});

test('describe reads a picture again and refuses what the session does not hold', async () => {
  const before = ofType(await daemon.client.sessions.entries(s1.id), 'asset.described').length;
  await daemon.client.assets.describe(PNG_ID, s1.id);
  const after = ofType(await daemon.client.sessions.entries(s1.id), 'asset.described');
  assert.equal(after.length, before + 1);
  assert.deepEqual(
    { asset: after.at(-1)!.asset, model: after.at(-1)!.model, reason: after.at(-1)!.reason },
    { asset: PNG_ID, model: null, reason: 'vision_model_absent' },
  );

  isRefusal(
    await daemon.raw('POST', `/assets/${PNG_ID}/describe`, {}),
    400,
    'invalid',
    'session is required',
  );
  isRefusal(
    await daemon.raw('POST', `/assets/${PNG_ID}/describe`, { session: 'nope' }),
    404,
    'not-found',
    'no such session',
  );
  await refused(
    daemon.client.assets.describe(secretId, s1.id),
    404,
    'not-found',
    'this session holds no such asset',
  );
  await refused(
    daemon.client.assets.describe('0'.repeat(64), s1.id),
    404,
    'not-found',
    'this session holds no such asset',
  );

  const finished = ofType(await daemon.client.sessions.entries(s1.id), 'turn.finished').length;
  model.queue({ text: 'Slowly.', delayMs: 4000 });
  await daemon.client.sessions.post(s1.id, {
    type: 'user.message',
    parts: [{ kind: 'text', text: 'Take your time.' }],
  });
  await until('the turn to run', async () => (await daemon.client.hello()).running.includes(s1.id));
  await refused(daemon.client.assets.describe(PNG_ID, s1.id), 409, 'turn-running', 'turn-running');
  const done = await daemon.waitFor(s1.id, (es) => ofType(es, 'turn.finished').length > finished);
  assert.ok(ofType(done, 'agent.message').some((m) => m.parts.some((p) => p.text === 'Slowly.')));
});

test('a message may attach only an asset its session holds', async () => {
  await refused(
    daemon.client.sessions.post(s1.id, {
      type: 'user.message',
      parts: [{ kind: 'asset', asset: secretId, name: 'secret.txt', mediaType: 'text/plain' }],
    }),
    400,
    'invalid',
    `this session holds no attachment ${secretId}`,
  );
  await refused(
    daemon.client.sessions.post(s1.id, {
      type: 'user.message',
      parts: [{ kind: 'asset', asset: '0'.repeat(64), name: 'x', mediaType: 'text/plain' }],
    }),
    400,
    'invalid',
    `this session holds no attachment ${'0'.repeat(64)}`,
  );
  const surface = await fetchRaw(`/assets/${secretId}`);
  assert.equal(surface.status, 200, 'a surface reads every session’s assets');

  const view = await hostView(daemon, 'files');
  isRefusal(
    await daemon.raw('GET', view.path(`/assets/${secretId}`)),
    404,
    'not-found',
    `a view reaches no GET /assets/${secretId}`,
  );
});

test('assets go with their sessions; bytes another owner keeps stay', async () => {
  await daemon.client.sessions.delete(s2.id);
  const gone = await fetchRaw(`/assets/${secretId}`);
  assert.equal(gone.status, 404);
  assert.equal(existsSync(assetFile(secretId)), false, 'the bytes of an unreferenced asset go');
  const kept = await fetchRaw(`/assets/${PNG_ID}`);
  assert.equal(kept.status, 200);
  assert.ok(existsSync(assetFile(PNG_ID)));

  await daemon.client.sessions.delete(s1.id);
  assert.equal((await fetchRaw(`/assets/${NOTES_ID}`)).status, 404);
  assert.equal(existsSync(assetFile(NOTES_ID)), false);
  assert.equal((await fetchRaw(`/assets/${PNG_ID}`)).status, 200, 's3 still holds the picture');

  await daemon.client.sessions.delete(s3.id);
  assert.equal((await fetchRaw(`/assets/${PNG_ID}`)).status, 404);
  assert.equal(existsSync(assetFile(PNG_ID)), false);
  await refused(
    daemon.client.assets.upload(s3.id, 'late.png', 'image/png', PNG),
    404,
    'not-found',
    'no such session',
  );
});
