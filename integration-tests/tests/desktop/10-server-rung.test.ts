/**
 * The Server's rung on the rail's ladder, as the health answer on the
 * Server's port decides it. A stand-in on that port answers
 * `/control/health` as each case needs, and every other route with 404.
 * A Server that lists runtime families with a newer build puts their
 * names in the rung's label and a dot on the rung and on the folded
 * ladder, and the press opens the Server window at its Runtime page,
 * with `--start-stopped` too while Start Server automatically is off; a
 * Server that lists none leaves a plain rung; a health answer without
 * the list is an older Server, named on the rung, on its dot and on the
 * This device row of Settings, Providers; Get more models in an app's
 * model picker opens the window at its Explore page at the task of the
 * picker's kind; and a port that answers as another program opens nothing
 * on a press.
 *
 * The client starts the Server program from its resources tree,
 * `apps/desktop/resources/inference`. For this file a stub stands there,
 * which appends the arguments of each start to `arguments.log` beside
 * itself and ends: on Windows a program with no window, compiled with the
 * C# compiler of the .NET Framework that Windows carries, and on Linux a
 * shell script. A Server staged there waits beside it as
 * `<program>.kept`, and the empty file `<program>.stub` marks the stub,
 * where the program is `Hearthscale Server.exe` on Windows and
 * `hearthscale-server` on Linux. The path is put back at
 * the file's end, at the process's exit, on SIGINT and SIGTERM and on an
 * uncaught error, and first of all at the file's start, where a `.kept`
 * left by a run that stopped part way wins over a stub there.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import type { RequestListener } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { ENGINE_PORT, startDaemon, type Daemon } from '../../lib/daemon.ts';
import {
  launchDesktop,
  openSettings,
  pressLadderRung,
  readClientFile,
  until,
  visible,
  type Desktop,
} from '../../lib/desktop.ts';
import { linkApp, writeApp } from '../../lib/fixtures.ts';
import { desktopDir, removeTree } from '../../lib/repo.ts';

/** The Server program a development run of the client starts. */
const SERVER_DIR = join(desktopDir, 'resources', 'inference');
const SERVER_PROGRAM = join(
  SERVER_DIR,
  process.platform === 'win32' ? 'Hearthscale Server.exe' : 'hearthscale-server',
);
/** Where a staged Server waits while the stub stands in for it. */
const KEPT = `${SERVER_PROGRAM}.kept`;
/** Present while the stub stands at the program's path. */
const STUB_MARK = `${SERVER_PROGRAM}.stub`;
/** The stub's record: the arguments of each start, one line each. */
const STARTS = join(SERVER_DIR, 'arguments.log');

/** Whether this run made the folder, which goes again once empty. */
let madeFolder = false;

/** Runs a file operation again while a program that just ended, or a
 *  scan of the file, still holds it. */
function persist(work: () => void): void {
  for (let attempt = 0; ; attempt++) {
    try {
      work();
      return;
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (attempt >= 50 || !['EBUSY', 'EPERM', 'EACCES'].includes(code ?? '')) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
  }
}

/** Puts the Server's path back as it was before any run of this file: a
 *  staged Server waiting aside goes back over the stub, and a stub with
 *  no Server behind it goes. It runs at once, so a run that stopped part
 *  way heals at the next start, and it is synchronous, so the process's
 *  end runs it too. */
function putBack(): void {
  if (existsSync(KEPT)) {
    persist(() => rmSync(SERVER_PROGRAM, { force: true }));
    rmSync(STUB_MARK, { force: true });
    persist(() => renameSync(KEPT, SERVER_PROGRAM));
  } else if (existsSync(STUB_MARK)) {
    persist(() => rmSync(SERVER_PROGRAM, { force: true }));
    rmSync(STUB_MARK, { force: true });
  }
  persist(() => rmSync(STARTS, { force: true }));
  if (madeFolder && existsSync(SERVER_DIR) && readdirSync(SERVER_DIR).length === 0) {
    rmdirSync(SERVER_DIR);
  }
}

putBack();
process.on('exit', putBack);
process.on('uncaughtExceptionMonitor', putBack);
for (const [signal, code] of [
  ['SIGINT', 130],
  ['SIGTERM', 143],
] as const) {
  process.once(signal, () => {
    putBack();
    process.exit(code);
  });
}

let daemon: Daemon;
let desktop: Desktop | null = null;

const STUB_SOURCE = `using System;
using System.IO;

static class Stub
{
    static void Main(string[] args)
    {
        File.AppendAllText(
            Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "arguments.log"),
            string.Join("\\t", args) + "\\n");
    }
}
`;

const STUB_SCRIPT = `#!/bin/sh
(IFS='\t'; printf '%s\\n' "$*") >> "$(dirname "$0")/arguments.log"
`;

/** Makes the stub in a folder of its own, on Windows a program with no
 *  window and on Linux a shell script; answers its path and the folder. */
async function compileStub(): Promise<{ program: string; folder: string }> {
  if (process.platform !== 'win32') {
    const folder = await mkdtemp(join(tmpdir(), 'hs-stub-'));
    const program = join(folder, 'stub');
    await writeFile(program, STUB_SCRIPT, { mode: 0o755 });
    return { program, folder };
  }
  const csc = join(
    process.env.SystemRoot ?? 'C:\\Windows',
    'Microsoft.NET',
    'Framework64',
    'v4.0.30319',
    'csc.exe',
  );
  if (!existsSync(csc)) {
    throw new Error(`the stub of the Server program is compiled with ${csc}, which is missing`);
  }
  const folder = await mkdtemp(join(tmpdir(), 'hs-stub-'));
  const source = join(folder, 'stub.cs');
  const program = join(folder, 'stub.exe');
  await writeFile(source, STUB_SOURCE);
  const made = spawnSync(csc, ['/nologo', '/target:winexe', `/out:${program}`, source], {
    encoding: 'utf8',
    windowsHide: true,
  });
  if (made.status !== 0 || !existsSync(program)) {
    throw new Error(`the stub did not compile:\n${made.stdout}${made.stderr}`);
  }
  return { program, folder };
}

/** Puts the stub where the client finds the Server program. A staged
 *  Server goes aside before the mark is made, so no state between the
 *  steps lets `putBack` remove it. */
async function standIn(stub: string): Promise<void> {
  madeFolder = !existsSync(SERVER_DIR);
  await mkdir(SERVER_DIR, { recursive: true });
  if (existsSync(SERVER_PROGRAM)) renameSync(SERVER_PROGRAM, KEPT);
  writeFileSync(STUB_MARK, '');
  await copyFile(stub, SERVER_PROGRAM);
}

/** The arguments of each start of the stub so far. */
async function starts(): Promise<string[][]> {
  const text = await readFile(STARTS, 'utf8').catch(() => '');
  return text
    .split('\n')
    .filter(Boolean)
    .map((line) => line.split('\t'));
}

/** What `/control/health` answers now. */
let health: Record<string, unknown> = {};

/** The Server's port as each case needs it: the health answer the case
 *  set, and 404 for every other route, the daemon's greeting among them. */
const engine: RequestListener = (req, res) => {
  if (req.method === 'GET' && req.url === '/control/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(health));
    return;
  }
  res.writeHead(404);
  res.end();
};

/** The Server app as the client's supervision reports it. */
type ServerState =
  | { kind: 'starting' }
  | { kind: 'running' | 'attached'; runtimeUpdates: string[] }
  | { kind: 'older'; version: string }
  | { kind: 'conflict'; reason: string }
  | { kind: 'stopped'; exit: unknown };

interface ServerBridge {
  server: { state(): Promise<ServerState> };
  serverAutomatic(): Promise<boolean>;
}

const serverState = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { hearthscale: ServerBridge }).hearthscale.server.state(),
  );

/** Waits until supervision reports this state. */
async function stateIs(page: Page, expected: ServerState): Promise<void> {
  await until(page, `the Server state ${JSON.stringify(expected)}`, async () => {
    const state = await serverState(page);
    return JSON.stringify(state) === JSON.stringify(expected) ? true : null;
  });
}

const rung = (page: Page) => page.locator('.hs-ladder .hs-ladder-rung[aria-label^="Server"]');

/** Waits until the Server's rung carries this label. */
async function rungSays(page: Page, label: string): Promise<void> {
  await until(page, `the Server rung to say “${label}”`, async () =>
    (await rung(page).getAttribute('aria-label')) === label ? true : null,
  );
}

/** Whether the rung and the folded ladder each carry their dot. */
async function dots(page: Page): Promise<{ rung: number; ladder: number }> {
  return {
    rung: await rung(page).locator('.hs-fan-item-dot').count(),
    ladder: await page.locator('.hs-ladder > .hs-fan-dot').count(),
  };
}

/** Presses the Server's rung on the unfolded ladder; answers the
 *  arguments of the start it made, or null when none came in `ms`. */
async function pressRung(page: Page, ms = 15_000): Promise<string[] | null> {
  const before = (await starts()).length;
  // The ladder unfolds as the pointer comes onto it, and a press folds it.
  await page.mouse.move(0, 0);
  await pressLadderRung(page, rung(page));
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const now = await starts();
    if (now.length > before) {
      assert.equal(now.length, before + 1, 'one press, one start');
      return now.at(-1)!;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  return null;
}

/** The sub line of the This device row on Settings, Providers. */
async function deviceSub(page: Page): Promise<string> {
  await openSettings(page, 'Providers');
  const sub = page.locator('[data-row="device"] .hs-setting-sub');
  await visible(page, sub, 'the sub line of the This device row');
  return (await sub.innerText()).trim();
}

let stubFolder: string | null = null;

before(async () => {
  const stub = await compileStub();
  stubFolder = stub.folder;
  await standIn(stub.program);
  health = {
    ok: true,
    version: '0.3.0',
    engines: [],
    runtimeUpdates: ['llama.cpp', 'nemo-speech'],
  };
  daemon = await startDaemon();
  await linkApp(
    daemon,
    await writeApp(daemon, {
      id: 'explorer',
      name: 'Explorer',
      version: '1.0.0',
      description: 'An app that runs an image model.',
      models: { image: { required: false } },
    }),
  );
  desktop = await launchDesktop({ dataRoot: daemon.dataRoot, engine });
});

after(async () => {
  await desktop?.close();
  await daemon?.stop();
  putBack();
  if (stubFolder) await removeTree(stubFolder);
});

test('a Server with newer runtime builds names them on the rung, with a dot on the rung and the ladder', async () => {
  assert.ok(desktop);
  const page = desktop.page;
  await stateIs(page, { kind: 'attached', runtimeUpdates: ['llama.cpp', 'nemo-speech'] });
  await rungSays(page, 'Server: update llama.cpp and NeMo-Speech.cpp');
  assert.deepEqual(await dots(page), { rung: 1, ladder: 1 });
  assert.deepEqual(await starts(), [], 'the client started no Server of its own');
});

test('a press of the rung opens the Server window at its Runtime page', async () => {
  assert.ok(desktop);
  assert.deepEqual(await pressRung(desktop.page), ['--show', '--runtime']);
});

test('with Start Server automatically off, the press opens the window and starts no engine', async () => {
  assert.ok(desktop);
  const page = desktop.page;
  await openSettings(page, 'General');
  const automatic = page.locator('[data-row="server-startup"] [role="switch"]');
  await visible(page, automatic, 'the Start Server automatically switch');
  assert.equal(await automatic.getAttribute('aria-checked'), 'true');
  await automatic.click();
  await until(page, 'the switch to show off', async () =>
    (await automatic.getAttribute('aria-checked')) === 'false' ? true : null,
  );
  assert.equal(
    await page.evaluate(() =>
      (window as unknown as { hearthscale: ServerBridge }).hearthscale.serverAutomatic(),
    ),
    false,
  );
  assert.deepEqual(await readClientFile(desktop, 'server-startup.json'), { automatic: false });

  assert.deepEqual(await pressRung(page), ['--show', '--runtime', '--start-stopped']);

  await automatic.click();
  await until(page, 'the switch to show on again', async () =>
    (await automatic.getAttribute('aria-checked')) === 'true' ? true : null,
  );
  assert.deepEqual(await readClientFile(desktop, 'server-startup.json'), { automatic: true });
});

test('once the person has seen every new build, the rung is plain and opens the window', async () => {
  assert.ok(desktop);
  const page = desktop.page;
  health = { ok: true, version: '0.3.0', engines: [], runtimeUpdates: [] };
  await stateIs(page, { kind: 'attached', runtimeUpdates: [] });
  await rungSays(page, 'Server');
  assert.deepEqual(await dots(page), { rung: 0, ladder: 0 });
  assert.deepEqual(await pressRung(page), ['--show']);
});

test('Get more models, last in an app’s model picker, opens the Server window at its Explore page at the task of the picker’s kind', async () => {
  assert.ok(desktop);
  const page = desktop.page;
  await openSettings(page, 'Explorer');
  const trigger = page.locator('[data-row="model-image"] .hs-model-trigger');
  await visible(page, trigger, 'the picker of the app’s image model');
  await trigger.click();
  const more = page.locator('.hs-mitem', { hasText: 'Get more models' });
  await visible(page, more, 'Get more models');
  const before = (await starts()).length;
  await more.click();
  const start = await until(page, 'the press to start the Server program', async () => {
    const now = await starts();
    return now.length > before ? now : null;
  });
  assert.equal(start.length, before + 1, 'one press, one start');
  assert.deepEqual(start.at(-1), ['--show', '--explore', 'image']);
});

test('a health answer without the list of new builds is an older Server, on the rung and in Settings', async () => {
  assert.ok(desktop);
  const page = desktop.page;
  health = { ok: true, version: '0.2.0-rc.7', engines: [] };
  await stateIs(page, { kind: 'older', version: '0.2.0-rc.7' });
  await rungSays(page, 'Server 0.2.0-rc.7 is older than Hearthscale: update it');
  assert.deepEqual(await dots(page), { rung: 1, ladder: 1 });
  assert.equal(
    await deviceSub(page),
    'The Server here is version 0.2.0-rc.7, older than Hearthscale. Update it.',
  );
  assert.deepEqual(await pressRung(page), ['--show'], 'the press opens the older Server');
});

test('a port that answers as another program opens nothing on a press', async () => {
  assert.ok(desktop);
  const page = desktop.page;
  health = { ok: true };
  const reason = `port ${ENGINE_PORT} is held by another program`;
  await stateIs(page, { kind: 'conflict', reason });
  await rungSays(page, 'Server');
  assert.deepEqual(await dots(page), { rung: 0, ladder: 0 });
  assert.equal(await deviceSub(page), reason);
  assert.equal(await pressRung(page, 3000), null, 'no program started');
});
