/**
 * The triggers that start an app's backend and reach its handlers: a
 * hotkey declared without keys, off until the person sets some, the keys
 * the person sets held to the manifest's rules, the first hotkey to hold
 * a combination keeping it, and a backend that reads the keys of its
 * hotkeys and hears each move; a program trigger fed by the native
 * helper as the desktop client feeds it, which hears a windowless program
 * start and end and leaves out Hearthscale's own programs by their path,
 * and the data a window's fire may carry; alarms on a fixed schedule from
 * their first time, a missed time firing once, their limits, and their end
 * with the app; folder watches in a granted folder and in the data folder,
 * firing once for each path, following no link, standing one change for a
 * large batch, refusing a place outside the app's mounts and ending with
 * the grant; and alarms and watches kept across a restart.
 *
 * No test here registers keys with the system or presses one: the
 * platform only keeps the keys, and no window runs to register them. The
 * helper is given program watches alone, which read the process list and
 * set no hook.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import {
  appendFile,
  copyFile,
  mkdir,
  readFile,
  rename,
  rm,
  unlink,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { startDaemon, type Daemon } from '../../lib/daemon.ts';
import { PAGE_SURFACE, linkApp, writeApp } from '../../lib/fixtures.ts';
import { exited, logLines } from '../../lib/attach.ts';
import { until } from '../../lib/extensions.ts';
import { pathHash, refused } from '../../lib/sessions.ts';
import { hostView, isRefusal } from '../../lib/workspace.ts';
import { startHelper } from '../../lib/helper.ts';
import { heard, heardAfter, hearing, type Heard } from '../../lib/triggers.ts';
import type {
  Alarm,
  FolderFire,
  HotkeyState,
  TriggerState,
} from '../../../packages/contract/src/index.ts';

let daemon: Daemon;
let dataRoot = '';
/** The folder the person gave the inbox app to read. */
let granted = '';
/** A folder of the scratch space no app is given. */
let outside = '';

/** The keys the zeta app declares. */
const HELD = 'Control+Alt+Shift+F19';
/** Keys the person sets. */
const PERSON = 'Control+Alt+Shift+F20';
const PERSON_TOO = 'Control+Alt+Shift+F21';
/** The keys the keyed app's `open` hotkey declares. */
const OPEN = 'Control+Alt+Shift+F22';
/** The keys the rival app holds, which the keyed app's `grab` declares too. */
const RIVAL = 'Control+Alt+Shift+F23';
/** The keys the person sets for the keyed app's `note` hotkey. */
const NOTE = 'Control+Alt+Shift+F24';
/** The file name of the program the launcher app hears. */
const PROBE = 'hsprobe.exe';

const STEPS = {
  name: 'steps',
  title: 'Steps',
  description: 'Runs the steps it is given.',
  input: {
    type: 'object',
    properties: { steps: { type: 'array', items: { type: 'object' } } },
    required: ['steps'],
  },
  mutating: false,
  outbound: false,
};

/** A backend that logs each fire of its triggers, and each move of its
 *  hotkeys when it has one, and answers each step's value or its failure
 *  in words. */
const backendOf = (names: string[], hotkeys: boolean) => `'use strict';
let ctx;
const attempt = async (fn) => {
  try {
    return { ok: (await fn()) ?? null };
  } catch (e) {
    return { error: e.message };
  }
};
const run = (s) => {
  switch (s.op) {
    case 'set':
      return ctx.alarms.set(s.date ? { ...s.alarm, at: new Date(s.alarm.at) } : s.alarm);
    case 'clear':
      return ctx.alarms.clear(s.id);
    case 'list':
      return ctx.alarms.list();
    case 'watch':
      return ctx.triggers.watch(s.name, s.at);
    case 'unwatch':
      return ctx.triggers.unwatch(s.name, s.at);
    case 'mkdir':
      return ctx.fs.mkdir(s.at);
    case 'write':
      return ctx.fs.write(s.at, s.text);
    case 'hotkeys':
      return ctx.triggers.hotkeys.list();
    case 'arm':
      return ctx.triggers.hotkeys.arm(s.name, s.on);
    case 'has': {
      const refusal = (fn) => fn().then(
        () => null,
        (e) => e.message,
      );
      return Promise.all([
        refusal(() => ctx.alarms.list()),
        refusal(() => ctx.triggers.unwatch('none')),
        refusal(() => ctx.triggers.hotkeys.list()),
      ]).then(([alarms, watch, hotkeys]) => ({ alarms, watch, hotkeys }));
    }
    default:
      throw new Error('no step ' + s.op);
  }
};
module.exports = {
  activate(context) {
    ctx = context;
    ${hearing(names)}
    ${
      hotkeys
        ? `ctx.triggers.hotkeys.on('change', (hotkeys) => {
      void ctx.log('info', 'hotkeys ' + JSON.stringify(hotkeys));
    });`
        : ''
    }
  },
  tools: {
    async steps(input) {
      const results = [];
      for (const s of input.steps) results.push(await attempt(() => run(s)));
      return { results };
    },
  },
};
`;

/** Writes an app whose backend hears these triggers. */
function writeTriggerApp(
  id: string,
  name: string,
  triggers: Record<string, unknown>[],
  extra: Record<string, unknown> = {},
  files: Record<string, string> = {},
): Promise<string> {
  return writeApp(
    daemon,
    {
      id,
      name,
      version: '1.0.0',
      description: `${name}, started by its triggers.`,
      environment: { kind: 'process' },
      triggers,
      tools: [STEPS],
      capabilities: { tools: ['steps'] },
      ...extra,
    },
    {
      'backend.js': backendOf(
        triggers.map((t) => String(t.name)),
        triggers.some((t) => t.kind === 'hotkey'),
      ),
      ...files,
    },
  );
}

/** Links an app whose backend hears these triggers. */
async function triggerApp(
  id: string,
  name: string,
  triggers: Record<string, unknown>[],
  extra: Record<string, unknown> = {},
  files: Record<string, string> = {},
): Promise<void> {
  await linkApp(daemon, await writeTriggerApp(id, name, triggers, extra, files));
}

before(async () => {
  daemon = await startDaemon();
  dataRoot = daemon.dataRoot;
  granted = join(daemon.scratch, 'granted');
  outside = join(daemon.scratch, 'outside');
  await mkdir(granted, { recursive: true });
  await mkdir(outside, { recursive: true });
  await triggerApp(
    'bare',
    'Bare keys',
    [{ name: 'dictate', kind: 'hotkey' }],
    { surfaces: [PAGE_SURFACE] },
    { 'views/page.js': 'export {};\n' },
  );
  await triggerApp('zeta', 'Zeta keys', [{ name: 'talk', kind: 'hotkey', keys: HELD, hold: true }]);
  await triggerApp('launcher', 'Launcher', [
    { name: 'probe', kind: 'program', events: ['start', 'end'], programs: [PROBE] },
  ]);
  await triggerApp('clock', 'Clock', [{ name: 'tick', kind: 'time' }]);
  await triggerApp('inbox', 'Inbox', [
    { name: 'inbox', kind: 'folder' },
    { name: 'bulk', kind: 'folder' },
  ]);
  await daemon.client.grants.add({
    principal: { kind: 'app', id: 'inbox' },
    right: 'fs.read',
    subject: granted,
    label: 'Inbox may read its folder',
  });
});

after(async () => {
  await daemon?.stop();
});

// ---- Helpers ---------------------------------------------------------------

type Outcome = { ok?: unknown; error?: string };
type Step = Record<string, unknown>;

/** Runs steps through an app's tool, from the window. */
async function steps(app: string, list: Step[]): Promise<Outcome[]> {
  const answer = await daemon.client.capabilities.call(app, `${app}_steps`, { steps: list });
  return (answer.structured as { results: Outcome[] }).results;
}

const clock = (list: Step[]) => steps('clock', list);
const inbox = (list: Step[]) => steps('inbox', list);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, Math.max(0, ms)));
const iso = (ms: number) => new Date(ms).toISOString();

/** The state `GET /triggers` lists for one trigger. */
async function stateOf(app: string, name: string): Promise<TriggerState | undefined> {
  return (await daemon.client.triggers.list()).find(
    (s) => s.app === app && s.trigger.name === name,
  );
}

/** What a trigger's fires carried, without the moments they were heard. */
const shown = (fires: Heard[]) => fires.map(({ name, kind, data }) => ({ name, kind, data }));

const count = (app: string, name: string) => heard(daemon, app, name).length;

/** The changes a folder trigger fired with, ordered by path and change. */
const changes = (fires: Heard[]) =>
  fires
    .map((f) => f.data as FolderFire)
    .sort((a, b) => a.path.localeCompare(b.path) || a.change.localeCompare(b.change));

/** The handle of the folder the person gave the inbox app. */
const grantedRoot = () => `folder-${pathHash(granted)}`;

async function keptFile<T>(name: string): Promise<T> {
  return JSON.parse(await readFile(join(dataRoot, name), 'utf8')) as T;
}

interface KeptWatch {
  app: string;
  trigger: string;
  root: string;
  mount: string;
  place: string;
}

const watchesFile = () => keptFile<KeptWatch[]>('folder-watches.json').catch(() => []);
const alarmsFile = () => keptFile<{ app: string }[]>('alarms.json').catch(() => []);

// ---- Hotkeys -----------------------------------------------------------------

test('a hotkey declared without keys has none until the person sets some, and fires only then', async () => {
  assert.deepEqual(await stateOf('bare', 'dictate'), {
    app: 'bare',
    appName: 'Bare keys',
    trigger: { name: 'dictate', kind: 'hotkey' },
  });
  const noKeys = 'the hotkey dictate has no keys';
  isRefusal(
    await daemon.raw('POST', '/triggers/bare/dictate', { phase: 'pressed' }),
    403,
    'refused',
    noKeys,
  );

  await daemon.client.triggers.setKeys('bare', 'dictate', PERSON);
  assert.equal((await stateOf('bare', 'dictate'))?.keys, PERSON);
  const kept = await keptFile<{ keys: Record<string, string>; hotkeys: Record<string, string> }>(
    'triggers.json',
  );
  assert.equal(kept.keys['bare/dictate'], PERSON, 'the platform keeps the person’s keys');
  assert.equal(kept.hotkeys['alt+control+shift+f20'], 'bare/dictate');

  const from = count('bare', 'dictate');
  await daemon.client.triggers.fire('bare', 'dictate', { phase: 'pressed' });
  assert.deepEqual(shown(await heardAfter(daemon, 'bare', 'dictate', from, 1)), [
    { name: 'dictate', kind: 'hotkey', data: { phase: 'pressed' } },
  ]);
  isRefusal(
    await daemon.raw('POST', '/triggers/bare/dictate', { phase: 'released' }),
    400,
    'invalid',
    'only a hotkey declared with "hold" fires released or cancelled',
  );
  isRefusal(
    await daemon.raw('POST', '/triggers/bare/dictate', { phase: 'cancelled' }),
    400,
    'invalid',
    'only a hotkey declared with "hold" fires released or cancelled',
  );

  const view = await hostView(daemon, 'bare');
  isRefusal(
    await daemon.raw('PUT', view.path('/triggers/bare/dictate/keys'), { keys: PERSON_TOO }),
    404,
    'not-found',
    'a view reaches no PUT /triggers/bare/dictate/keys',
  );
  isRefusal(
    await daemon.raw('POST', view.path('/triggers/bare/dictate'), { phase: 'pressed' }),
    404,
    'not-found',
    'a view reaches no POST /triggers/bare/dictate',
  );

  await daemon.client.triggers.setKeys('bare', 'dictate', null);
  assert.equal((await stateOf('bare', 'dictate'))?.keys, undefined, 'the keys are gone');
  isRefusal(
    await daemon.raw('POST', '/triggers/bare/dictate', { phase: 'pressed' }),
    403,
    'refused',
    noKeys,
  );
});

test('the keys a person sets follow the manifest’s rules: a modifier, and no keys that edit text or switch windows', async () => {
  const taken = 'which other programs or the system use';
  const typed = 'which types text in every program';
  for (const [keys, why] of [
    ['Control+C', taken],
    ['CommandOrControl+V', taken],
    ['Super+Z', taken],
    ['Control+Shift+Z', taken],
    ['Alt+Tab', taken],
    ['Alt+F4', taken],
    ['Control+Alt+Delete', taken],
    ['Shift+F1', typed],
    ['AltGr+Q', typed],
  ] as const) {
    await refused(
      daemon.client.triggers.setKeys('bare', 'dictate', keys),
      403,
      'refused',
      `${keys}, ${why}, cannot be a hotkey`,
    );
  }
  for (const keys of ['K', 'Control+Shift+Banana', 'Control+']) {
    await refused(
      daemon.client.triggers.setKeys('bare', 'dictate', keys),
      400,
      'invalid',
      '"keys" must be keys such as Ctrl+Shift+Space',
    );
  }
  await refused(
    daemon.client.triggers.setKeys('bare', 'nope', PERSON),
    404,
    'not-found',
    'no enabled app bare has a hotkey nope',
  );
  isRefusal(
    await daemon.raw('PUT', '/triggers/bare/dictate/keys', { keys: 5 }),
    400,
    'invalid',
    /^the body is \{ "keys": keys or null \}: /,
  );
  assert.equal((await stateOf('bare', 'dictate'))?.keys, undefined, 'no refused keys were kept');

  const dir = await writeApp(
    daemon,
    {
      id: 'paster',
      name: 'Paster',
      version: '1.0.0',
      description: 'Declares keys that paste.',
      environment: { kind: 'process' },
      triggers: [{ name: 'paste', kind: 'hotkey', keys: 'Control+V' }],
    },
    { 'backend.js': backendOf(['paste'], true) },
  );
  await refused(
    daemon.client.apps.dev(dir),
    403,
    'refused',
    /trigger "paste" names Control\+V, which other programs or the system use/,
  );
});

test('the first hotkey to hold keys keeps them, and another that names them is taken until the first lets go', async () => {
  assert.deepEqual(await stateOf('zeta', 'talk'), {
    app: 'zeta',
    appName: 'Zeta keys',
    trigger: { name: 'talk', kind: 'hotkey', keys: HELD, hold: true },
    keys: HELD,
  });
  await triggerApp('alpha', 'Alpha keys', [{ name: 'grab', kind: 'hotkey', keys: HELD }]);
  const alpha = await stateOf('alpha', 'grab');
  assert.deepEqual(
    [alpha?.keys, alpha?.takenBy],
    [HELD, 'zeta'],
    'the app listed first does not take the keys from the one that held them',
  );
  isRefusal(
    await daemon.raw('POST', '/triggers/alpha/grab', { phase: 'pressed' }),
    403,
    'refused',
    'zeta holds these keys',
  );
  for (const keys of [HELD, 'Shift+Alt+Control+F19', 'CommandOrControl+Alt+Shift+F19']) {
    await refused(
      daemon.client.triggers.setKeys('bare', 'dictate', keys),
      403,
      'refused',
      `Zeta keys holds ${keys}`,
    );
  }

  const from = count('zeta', 'talk');
  await daemon.client.triggers.fire('zeta', 'talk', { phase: 'pressed' });
  await daemon.client.triggers.fire('zeta', 'talk', { phase: 'released' });
  assert.deepEqual(
    (await heardAfter(daemon, 'zeta', 'talk', from, 2))
      .map((h) => (h.data as { phase: string }).phase)
      .sort(),
    ['pressed', 'released'],
    'a held hotkey fires pressed and released',
  );

  await daemon.client.apps.disable('zeta');
  const freed = await stateOf('alpha', 'grab');
  assert.deepEqual([freed?.keys, freed?.takenBy], [HELD, undefined]);
  await daemon.client.apps.enable(await daemon.client.apps.get('zeta'));
  assert.equal(
    (await stateOf('zeta', 'talk'))?.takenBy,
    'alpha',
    'the keys stay with the hotkey that held them meanwhile',
  );

  await daemon.client.triggers.setKeys('zeta', 'talk', PERSON_TOO);
  const moved = await stateOf('zeta', 'talk');
  assert.deepEqual([moved?.keys, moved?.takenBy], [PERSON_TOO, undefined]);
  await daemon.client.triggers.setKeys('zeta', 'talk', HELD);
  const back = await stateOf('zeta', 'talk');
  assert.deepEqual(
    [back?.keys, back?.takenBy],
    [HELD, 'alpha'],
    'its declared keys clear the person’s, and the holder keeps them',
  );
  const kept = await keptFile<{ keys: Record<string, string> }>('triggers.json');
  assert.equal(kept.keys['zeta/talk'], undefined);
});

/** Each list of hotkeys an app's backend heard a move with, oldest
 *  first. */
function hotkeyMoves(app: string): HotkeyState[][] {
  const line = new RegExp(`\\[app:${app}\\] hotkeys (.*)$`);
  return logLines(dataRoot).flatMap((text) => {
    const found = line.exec(text);
    return found ? [JSON.parse(found[1]!) as HotkeyState[]] : [];
  });
}

test('a backend reads the keys of its hotkeys, declared or the person’s, none where none are set or another app holds them, and hears each move', async () => {
  await triggerApp('rival', 'Rival keys', [{ name: 'grab', kind: 'hotkey', keys: RIVAL }]);
  assert.equal((await stateOf('rival', 'grab'))?.keys, RIVAL, 'the rival holds its keys first');
  await triggerApp('keyed', 'Keyed keys', [
    { name: 'note', kind: 'hotkey' },
    { name: 'open', kind: 'hotkey', keys: OPEN },
    { name: 'grab', kind: 'hotkey', keys: RIVAL },
  ]);
  const keyed = (list: Step[]) => steps('keyed', list);
  const first: HotkeyState[] = [
    { name: 'note' },
    { name: 'open', keys: OPEN },
    { name: 'grab', takenBy: 'rival' },
  ];
  assert.deepEqual(await keyed([{ op: 'has' }, { op: 'hotkeys' }]), [
    {
      ok: {
        alarms: 'capability.denied: the manifest declares no time trigger',
        watch: 'capability.denied: the manifest declares no folder trigger',
        hotkeys: null,
      },
    },
    { ok: first },
  ]);

  /** Waits until the backend heard this list last. */
  const heardLast = (hotkeys: HotkeyState[], what: string) =>
    until(what, async () => {
      const last = hotkeyMoves('keyed').at(-1);
      return JSON.stringify(last) === JSON.stringify(hotkeys) ? true : undefined;
    });

  await daemon.client.triggers.setKeys('keyed', 'note', NOTE);
  const set: HotkeyState[] = [{ name: 'note', keys: NOTE }, first[1]!, first[2]!];
  await heardLast(set, 'the backend to hear the keys the person set');
  assert.deepEqual(await keyed([{ op: 'hotkeys' }]), [{ ok: set }]);

  await daemon.client.triggers.setKeys('keyed', 'note', null);
  await heardLast(first, 'the backend to hear the keys cleared');
  assert.deepEqual(await keyed([{ op: 'hotkeys' }]), [{ ok: first }]);

  await daemon.client.apps.disable('rival');
  const freed: HotkeyState[] = [first[0]!, first[1]!, { name: 'grab', keys: RIVAL }];
  await heardLast(freed, 'the backend to hear the keys the rival let go of');
  assert.deepEqual(await keyed([{ op: 'hotkeys' }]), [{ ok: freed }]);
});

test('a person may set a key alone, modifiers of one side together and a mouse button, and no left or right button', async () => {
  await triggerApp('chooser', 'Chooser', [{ name: 'go', kind: 'hotkey', hold: true }]);
  for (const keys of ['LeftControl', 'LeftControl+LeftAlt', 'Mouse4', 'Mouse3', 'Control+Mouse5']) {
    await daemon.client.triggers.setKeys('chooser', 'go', keys);
    assert.equal((await stateOf('chooser', 'go'))?.keys, keys);
  }
  for (const keys of ['Mouse1', 'Mouse2', 'Control+Mouse1', 'LeftControl+A', 'A+Mouse4']) {
    await assert.rejects(
      daemon.client.triggers.setKeys('chooser', 'go', keys),
      /must be keys such as/,
      keys,
    );
  }
  await daemon.client.apps.disable('chooser');
});

test('a hotkey declared unarmed holds its keys only while the backend arms it, and Escape alone only then', async () => {
  await triggerApp('armer', 'Armer', [
    { name: 'cancel', kind: 'hotkey', keys: 'Escape', armed: false },
    { name: 'plain', kind: 'hotkey', keys: 'Control+Alt+Shift+F18' },
  ]);
  const armed = async () => (await stateOf('armer', 'cancel'))?.armed;
  assert.equal(await armed(), false, 'it starts unarmed');
  assert.deepEqual(await steps('armer', [{ op: 'arm', name: 'cancel', on: true }]), [{ ok: null }]);
  assert.equal(await armed(), true);
  const refused = await steps('armer', [{ op: 'arm', name: 'plain', on: true }]);
  assert.match(JSON.stringify(refused), /no hotkey declared with \\"armed\\": false/);
  await daemon.client.apps.disable('armer');
  await daemon.client.apps.enable(await daemon.client.apps.get('armer'));
  assert.equal(await armed(), false, 'a backend that stopped holds nothing');
  await assert.rejects(
    daemon.client.apps.dev(
      await writeTriggerApp('openly', 'Openly', [
        { name: 'cancel', kind: 'hotkey', keys: 'Escape' },
      ]),
    ),
    /names Escape alone, which only a hotkey with "armed": false holds/,
  );
});

test('a hotkey that is not armed holds no keys, so two apps may name the same ones', async () => {
  const cancel = { name: 'cancel', kind: 'hotkey', keys: 'Escape', armed: false };
  await triggerApp('armone', 'Arm one', [cancel]);
  await triggerApp('armtwo', 'Arm two', [cancel]);
  const taken = async () => [
    (await stateOf('armone', 'cancel'))?.takenBy,
    (await stateOf('armtwo', 'cancel'))?.takenBy,
  ];
  assert.deepEqual(await taken(), [undefined, undefined], 'neither holds them unarmed');
  assert.equal((await stateOf('armtwo', 'cancel'))?.keys, 'Escape', 'each still names its keys');

  await steps('armtwo', [{ op: 'arm', name: 'cancel', on: true }]);
  assert.deepEqual(await taken(), [undefined, undefined], 'the second holds them once armed');
  await steps('armone', [{ op: 'arm', name: 'cancel', on: true }]);
  assert.deepEqual(await taken(), ['armtwo', undefined], 'a holder keeps them from the other');
  await steps('armtwo', [{ op: 'arm', name: 'cancel', on: false }]);
  assert.deepEqual(await taken(), [undefined, undefined], 'they pass on when the holder lets go');

  await daemon.client.apps.disable('armone');
  await daemon.client.apps.disable('armtwo');
});

// ---- Programs ------------------------------------------------------------------

/** Runs a copy of Node for about two and a half seconds, with no window. */
async function runProbe(program: string): Promise<void> {
  const child = spawn(program, ['-e', 'setTimeout(() => {}, 2500)'], {
    stdio: 'ignore',
    windowsHide: true,
  });
  assert.equal(await exited(child, 60_000), 0, `${program} ran to its end`);
}

test(
  'a program trigger hears a windowless program start and end through the helper, and no program in a folder of Hearthscale’s own',
  { skip: process.platform !== 'win32' && 'the helper hears programs on Windows only' },
  async () => {
    const plain = join(daemon.scratch, 'programs', PROBE);
    const own = join(daemon.scratch, 'own', PROBE);
    await mkdir(dirname(plain), { recursive: true });
    await mkdir(dirname(own), { recursive: true });
    await copyFile(process.execPath, plain);
    await copyFile(process.execPath, own);

    const state = await stateOf('launcher', 'probe');
    assert.deepEqual(state, {
      app: 'launcher',
      appName: 'Launcher',
      trigger: { name: 'probe', kind: 'program', events: ['start', 'end'], programs: [PROBE] },
    });
    const trigger = state!.trigger as Extract<TriggerState['trigger'], { kind: 'program' }>;
    const failures: unknown[] = [];
    let posting = Promise.resolve();
    const helper = await startHelper((fire) => {
      const [app, name] = fire.watch.split('/') as [string, string];
      posting = posting
        .then(() => daemon.client.triggers.fire(app, name, fire.data as never))
        .catch((e: unknown) => {
          failures.push(e);
        });
    });
    try {
      assert.equal(helper.protocol, 7, 'the helper speaks the protocol these requests are in');
      assert.deepEqual(
        await helper.ask({ request: 'own', own: [realpathSync.native(dirname(own))] }),
        { ok: true },
      );
      assert.deepEqual(
        await helper.ask({
          request: 'watch',
          watches: [
            {
              kind: 'program',
              watch: 'launcher/probe',
              events: trigger.events,
              programs: trigger.programs,
            },
          ],
        }),
        { refused: {} },
      );
      // The helper's first reading of the process list fires nothing, so
      // a program starts after it.
      await sleep(2_500);

      await runProbe(own);
      await sleep(2_500);
      assert.deepEqual(
        helper.fired,
        [],
        'a program in a folder of Hearthscale’s own fires nothing',
      );

      const from = count('launcher', 'probe');
      await runProbe(plain);
      await until('the helper to see the start and the end', async () => helper.fired.length >= 2);
      assert.deepEqual(helper.fired, [
        { watch: 'launcher/probe', data: { event: 'start', program: PROBE } },
        { watch: 'launcher/probe', data: { event: 'end', program: PROBE } },
      ]);
      await posting;
      assert.deepEqual(failures, [], 'the platform took each fire');
      const fires = await heardAfter(daemon, 'launcher', 'probe', from, 2);
      assert.deepEqual(
        shown(fires).sort((a, b) =>
          String((a.data as { event: string }).event).localeCompare(
            String((b.data as { event: string }).event),
          ),
        ),
        [
          { name: 'probe', kind: 'program', data: { event: 'end', program: PROBE } },
          { name: 'probe', kind: 'program', data: { event: 'start', program: PROBE } },
        ],
      );
    } finally {
      await helper.stop();
    }
  },
);

test('a window’s fire of a program trigger carries only an event and a program the trigger names', async () => {
  const fire = (body: unknown) => daemon.raw('POST', '/triggers/launcher/probe', body);
  isRefusal(
    await fire({ event: 'front', program: PROBE }),
    400,
    'invalid',
    'the trigger hears no front',
  );
  isRefusal(
    await fire({ event: 'start', program: 'notepad.exe' }),
    400,
    'invalid',
    'the trigger names no program notepad.exe',
  );
  isRefusal(
    await fire({ event: 'start', program: `C:\\tools\\${PROBE}` }),
    400,
    'invalid',
    '"program" is a program\'s file name',
  );
  isRefusal(
    await fire({ event: 'start' }),
    400,
    'invalid',
    /^the data does not fit the trigger: missing field `program`/,
  );
  isRefusal(
    await fire({ event: 'begin', program: PROBE }),
    400,
    'invalid',
    /^the data does not fit the trigger: unknown variant `begin`/,
  );
  isRefusal(
    await daemon.raw('POST', '/triggers/launcher/nope', { event: 'start', program: PROBE }),
    404,
    'not-found',
    'no enabled app launcher has a trigger nope that a window fires',
  );
  isRefusal(
    await daemon.raw('POST', '/triggers/clock/tick', {}),
    404,
    'not-found',
    'no enabled app clock has a trigger tick that a window fires',
  );

  const from = count('launcher', 'probe');
  await daemon.client.triggers.fire('launcher', 'probe', {
    event: 'start',
    program: 'HSPROBE.EXE',
  });
  assert.deepEqual(
    shown(await heardAfter(daemon, 'launcher', 'probe', from, 1)),
    [{ name: 'probe', kind: 'program', data: { event: 'start', program: 'HSPROBE.EXE' } }],
    'a program is named without regard to case',
  );
});

// ---- Alarms ------------------------------------------------------------------

test('an alarm fires once at its time with its data, and goes once it fired', async () => {
  const from = count('clock', 'tick');
  const at = iso(Date.now() + 1_500);
  const [set] = await clock([
    { op: 'set', alarm: { trigger: 'tick', at, data: { note: 'Stand up' } } },
  ]);
  const alarm = set!.ok as Alarm;
  assert.match(alarm.id, /^[0-9a-f]{16}$/);
  assert.deepEqual(alarm, { id: alarm.id, trigger: 'tick', at, data: { note: 'Stand up' } });
  const fires = await heardAfter(daemon, 'clock', 'tick', from, 1, 1_500);
  assert.deepEqual(shown(fires), [
    { name: 'tick', kind: 'time', data: { alarm: alarm.id, data: { note: 'Stand up' } } },
  ]);
  assert.ok(Date.parse(fires[0]!.at) >= Date.parse(at), `${fires[0]!.at} is not before ${at}`);
  assert.deepEqual(await clock([{ op: 'list' }]), [{ ok: [] }]);
});

test('an alarm with every keeps a fixed schedule from its first time, and every alone starts from now', async () => {
  const from = count('clock', 'tick');
  const at = iso(Date.now() + 1_500);
  const asked = Date.now();
  const [first, alone] = await clock([
    { op: 'set', alarm: { trigger: 'tick', at, every: 1, data: { n: 'repeat' } }, date: true },
    { op: 'set', alarm: { trigger: 'tick', every: 2 } },
  ]);
  const repeat = first!.ok as Alarm;
  const later = alone!.ok as Alarm;
  assert.deepEqual(repeat, { id: repeat.id, trigger: 'tick', at, every: 1, data: { n: 'repeat' } });
  assert.deepEqual(later, { id: later.id, trigger: 'tick', at: later.at, every: 2 });
  assert.ok(
    Math.abs(Date.parse(later.at) - (asked + 120_000)) < 10_000,
    `${later.at} is two minutes from the call`,
  );

  const [fire] = await heardAfter(daemon, 'clock', 'tick', from, 1);
  assert.deepEqual(fire!.data, { alarm: repeat.id, data: { n: 'repeat' } });
  assert.deepEqual(await clock([{ op: 'list' }]), [
    {
      ok: [
        {
          id: repeat.id,
          trigger: 'tick',
          at: iso(Date.parse(at) + 60_000),
          every: 1,
          data: { n: 'repeat' },
        },
        later,
      ],
    },
  ]);
  assert.deepEqual(
    await clock([
      { op: 'clear', id: repeat.id },
      { op: 'clear', id: later.id },
      { op: 'clear', id: later.id },
      { op: 'list' },
    ]),
    [{ ok: true }, { ok: true }, { ok: false }, { ok: [] }],
  );
});

test('a time that passed fires once, and a repeating alarm goes on at the next time of its schedule', async () => {
  const from = count('clock', 'tick');
  const start = Date.now() - 210_000;
  const [missed, late] = await clock([
    { op: 'set', alarm: { trigger: 'tick', at: iso(start), every: 1, data: { n: 'missed' } } },
    { op: 'set', alarm: { trigger: 'tick', at: iso(Date.now() - 60_000), data: { n: 'late' } } },
  ]);
  const repeating = missed!.ok as Alarm;
  assert.equal(repeating.at, iso(start), 'the alarm keeps the first time it was given');
  const fires = await heardAfter(daemon, 'clock', 'tick', from, 2, 2_000);
  assert.deepEqual(
    fires.map((f) => (f.data as { alarm: string }).alarm).sort(),
    [repeating.id, (late!.ok as Alarm).id].sort(),
    'each fires once, though three times of the repeating one passed',
  );
  assert.deepEqual(await clock([{ op: 'list' }]), [
    {
      ok: [
        {
          id: repeating.id,
          trigger: 'tick',
          at: iso(start + 240_000),
          every: 1,
          data: { n: 'missed' },
        },
      ],
    },
  ]);
  assert.deepEqual(await clock([{ op: 'clear', id: repeating.id }]), [{ ok: true }]);
});

test('an alarm that names no time trigger, no time, a time without its offset, a repeat out of range or too much data is refused in words', async () => {
  const at = iso(Date.now() + 3_600_000);
  const isoWords = '"at" is not an ISO time with its offset, such as 2026-01-31T09:00:00Z';
  const everyWords = '"every" is a whole number of minutes from 1 to 527040';
  const outcomes = await clock([
    { op: 'set', alarm: { trigger: 'nope', at } },
    { op: 'set', alarm: { trigger: 'tick' } },
    { op: 'set', alarm: { trigger: 'tick', at: 'tomorrow' } },
    { op: 'set', alarm: { trigger: 'tick', at: '2026-01-31T09:00:00' } },
    { op: 'set', alarm: { trigger: 'tick', every: 0 } },
    { op: 'set', alarm: { trigger: 'tick', every: 527_041 } },
    { op: 'set', alarm: { trigger: 'tick', at, data: { text: 'x'.repeat(4_100) } } },
    { op: 'set', alarm: { trigger: 'tick', at, repeat: 5 } },
    { op: 'clear', id: 'feedfacefeedface' },
    { op: 'list' },
  ]);
  assert.deepEqual(outcomes.slice(0, 7), [
    { error: 'the manifest declares no time trigger "nope"' },
    { error: 'an alarm names "at", "every" or both' },
    { error: `${isoWords}: tomorrow` },
    { error: `${isoWords}: 2026-01-31T09:00:00` },
    { error: everyWords },
    { error: everyWords },
    { error: 'an alarm\'s "data" takes at most 4 KiB as JSON' },
  ]);
  assert.match(
    outcomes[7]!.error ?? '',
    /^an alarm is \{ trigger, at\?, every\?, data\? \}: unknown field `repeat`/,
  );
  assert.deepEqual(outcomes.slice(8), [{ ok: false }, { ok: [] }], 'nothing was kept');
  assert.deepEqual(await clock([{ op: 'has' }]), [
    {
      ok: {
        alarms: null,
        watch: 'capability.denied: the manifest declares no folder trigger',
        hotkeys: 'capability.denied: the manifest declares no hotkey trigger',
      },
    },
  ]);
  assert.deepEqual(
    await inbox([{ op: 'has' }]),
    [
      {
        ok: {
          alarms: 'capability.denied: the manifest declares no time trigger',
          watch: null,
          hotkeys: 'capability.denied: the manifest declares no hotkey trigger',
        },
      },
    ],
    'only an app with a time trigger sets alarms, only one with a folder trigger watches, and only one with a hotkey reads its keys; the others are refused in words',
  );
});

test('an app’s alarms go when it is switched off', async () => {
  const [set] = await clock([
    { op: 'set', alarm: { trigger: 'tick', at: iso(Date.now() + 3_600_000) } },
  ]);
  assert.equal(set!.error, undefined, set!.error);
  assert.ok((await alarmsFile()).some((k) => k.app === 'clock'));
  await daemon.client.apps.disable('clock');
  await until('the alarm to go', async () => !(await alarmsFile()).some((k) => k.app === 'clock'));
  await daemon.client.apps.enable(await daemon.client.apps.get('clock'));
  assert.deepEqual(await clock([{ op: 'list' }]), [{ ok: [] }]);
});

// ---- Folder watches ------------------------------------------------------------

test('a watch in a folder the person gave fires once for each path made, changed, moved or removed, with its path inside the mount', async () => {
  const root = grantedRoot();
  assert.deepEqual(await inbox([{ op: 'watch', name: 'inbox', at: { root, path: '' } }]), [
    { ok: null },
  ]);
  assert.deepEqual(await watchesFile(), [
    { app: 'inbox', trigger: 'inbox', root, mount: granted, place: granted },
  ]);
  const step = async (change: () => Promise<void>, fires: number, quietMs?: number) => {
    const from = count('inbox', 'inbox');
    await change();
    return changes(await heardAfter(daemon, 'inbox', 'inbox', from, fires, quietMs));
  };

  assert.deepEqual(await step(() => writeFile(join(granted, 'a.txt'), 'one'), 1), [
    { root, path: 'a.txt', change: 'created' },
  ]);
  assert.deepEqual(await step(() => appendFile(join(granted, 'a.txt'), ' two'), 1), [
    { root, path: 'a.txt', change: 'changed' },
  ]);
  assert.deepEqual(await step(() => rename(join(granted, 'a.txt'), join(granted, 'b.txt')), 2), [
    { root, path: 'a.txt', change: 'removed' },
    { root, path: 'b.txt', change: 'created' },
  ]);
  const nested = await step(
    async () => {
      await mkdir(join(granted, 'deep'));
      await writeFile(join(granted, 'deep', 'c.txt'), 'three');
    },
    2,
    1_500,
  );
  // Windows tells of the new folder's own write time once its file is
  // made, which can come after the first gathering fired.
  assert.deepEqual(
    nested.filter((f) => !(f.path === 'deep' && f.change === 'changed')),
    [
      { root, path: 'deep', change: 'created' },
      { root, path: 'deep/c.txt', change: 'created' },
    ],
    'a folder is watched with everything in it',
  );
  await writeFile(join(outside, 'in.txt'), 'moved in');
  assert.deepEqual(
    await step(() => rename(join(outside, 'in.txt'), join(granted, 'in.txt')), 1),
    [{ root, path: 'in.txt', change: 'created' }],
    'a file moved in is made there',
  );
  assert.deepEqual(
    await step(() => rename(join(granted, 'in.txt'), join(outside, 'out.txt')), 1),
    [{ root, path: 'in.txt', change: 'removed' }],
    'a file moved out is removed there',
  );
  assert.deepEqual(await step(() => rm(join(granted, 'b.txt')), 1), [
    { root, path: 'b.txt', change: 'removed' },
  ]);
  assert.deepEqual(
    await step(async () => {
      await writeFile(join(granted, 'ghost.txt'), 'gone at once');
      await rm(join(granted, 'ghost.txt'));
      await writeFile(join(granted, 'marker.txt'), 'kept');
    }, 1),
    [{ root, path: 'marker.txt', change: 'created' }],
    'a file made and removed again fires nothing',
  );
});

test('a watch follows no link: a junction that leads out of the folder fires its own making and removal, nothing beneath it fires, and a watch on it is refused', async () => {
  const root = grantedRoot();
  const away = join(daemon.scratch, 'away');
  await mkdir(away, { recursive: true });
  let from = count('inbox', 'inbox');
  await symlink(away, join(granted, 'portal'), 'junction');
  assert.deepEqual(
    changes(await heardAfter(daemon, 'inbox', 'inbox', from, 1)),
    [{ root, path: 'portal', change: 'created' }],
    'the junction’s own entry is a change of the folder',
  );

  from = count('inbox', 'inbox');
  await writeFile(join(away, 'secret.txt'), 'outside the folder');
  await writeFile(join(granted, 'portal', 'through.txt'), 'through the junction');
  await sleep(1_500);
  await writeFile(join(granted, 'after-portal.txt'), 'inside');
  await until('the change beside the junction to fire', async () =>
    heard(daemon, 'inbox', 'inbox')
      .slice(from)
      .some((f) => (f.data as FolderFire).path === 'after-portal.txt'),
  );
  await sleep(800);
  assert.deepEqual(
    changes(heard(daemon, 'inbox', 'inbox').slice(from)),
    [{ root, path: 'after-portal.txt', change: 'created' }],
    'nothing beneath the junction fires',
  );

  assert.deepEqual(await inbox([{ op: 'watch', name: 'inbox', at: { root, path: 'portal' } }]), [
    { error: '"portal" leaves the mount' },
  ]);

  from = count('inbox', 'inbox');
  await unlink(join(granted, 'portal'));
  assert.deepEqual(changes(await heardAfter(daemon, 'inbox', 'inbox', from, 1)), [
    { root, path: 'portal', change: 'removed' },
  ]);
  assert.ok(existsSync(join(away, 'secret.txt')), 'the junction’s target stays');
});

test('a watch outside the app’s mounts, of a place that is not there or of a trigger the manifest does not declare is refused in words', async () => {
  const root = grantedRoot();
  const kept = await watchesFile();
  assert.deepEqual(
    await inbox([
      { op: 'watch', name: 'inbox', at: { root: 'folder-00000000', path: '' } },
      { op: 'watch', name: 'inbox', at: { root: 'data', path: '../escape' } },
      {
        op: 'watch',
        name: 'inbox',
        at: { root: 'data', path: process.platform === 'win32' ? 'C:\\Windows' : '/etc' },
      },
      { op: 'watch', name: 'inbox', at: { root, path: 'missing' } },
      { op: 'watch', name: 'nope', at: { root, path: '' } },
      { op: 'unwatch', name: 'inbox', at: { root, path: 'missing' } },
    ]),
    [
      { error: '"folder-00000000" is not a mount of this app' },
      { error: '"../escape" leaves the mount' },
      { error: 'a path inside a mount is relative' },
      { error: `"missing" does not exist in "${root}"` },
      { error: 'the manifest declares no folder trigger "nope"' },
      { ok: false },
    ],
  );
  assert.deepEqual(await watchesFile(), kept, 'no watch was added or ended');
});

test('in the data folder the backend’s own writes fire too, a second ask changes nothing, and a large batch fires once as many', async () => {
  const incoming = join(dataRoot, 'app-data', 'inbox', 'incoming');
  const place = { root: 'data', path: 'incoming' };
  assert.deepEqual(
    await inbox([
      { op: 'mkdir', at: place },
      { op: 'watch', name: 'bulk', at: place },
      { op: 'watch', name: 'bulk', at: place },
    ]),
    [{ ok: null }, { ok: null }, { ok: null }],
  );
  assert.deepEqual(
    (await watchesFile()).filter((w) => w.trigger === 'bulk'),
    [
      {
        app: 'inbox',
        trigger: 'bulk',
        root: 'data',
        mount: join(dataRoot, 'app-data', 'inbox'),
        place: incoming,
      },
    ],
  );

  let from = count('inbox', 'bulk');
  assert.deepEqual(
    await inbox([{ op: 'write', at: { root: 'data', path: 'incoming/self.txt' }, text: 'mine' }]),
    [{ ok: null }],
  );
  assert.deepEqual(
    changes(await heardAfter(daemon, 'inbox', 'bulk', from, 1)),
    [{ root: 'data', path: 'incoming/self.txt', change: 'created' }],
    'the place watched twice fires once',
  );

  from = count('inbox', 'bulk');
  await Promise.all(['x', 'y', 'z'].map((n) => writeFile(join(incoming, `${n}.txt`), n)));
  assert.deepEqual(changes(await heardAfter(daemon, 'inbox', 'bulk', from, 3)), [
    { root: 'data', path: 'incoming/x.txt', change: 'created' },
    { root: 'data', path: 'incoming/y.txt', change: 'created' },
    { root: 'data', path: 'incoming/z.txt', change: 'created' },
  ]);

  from = count('inbox', 'bulk');
  await Promise.all(
    Array.from({ length: 150 }, (_, i) => writeFile(join(incoming, `n${i}.txt`), '')),
  );
  assert.deepEqual(
    changes(await heardAfter(daemon, 'inbox', 'bulk', from, 1, 1_500)),
    [{ root: 'data', path: 'incoming', change: 'changed', many: true }],
    'more than 100 paths in one gathering fire one change of the place',
  );

  assert.deepEqual(
    await inbox([
      { op: 'unwatch', name: 'bulk', at: place },
      { op: 'unwatch', name: 'bulk', at: place },
    ]),
    [{ ok: true }, { ok: false }],
  );
  from = count('inbox', 'bulk');
  await writeFile(join(incoming, 'late.txt'), 'unheard');
  await sleep(1_500);
  assert.equal(count('inbox', 'bulk'), from, 'an ended watch fires nothing');
});

test('a watch ends when the person takes the folder back', async () => {
  const root = grantedRoot();
  const grant = {
    principal: { kind: 'app' as const, id: 'inbox' },
    right: 'fs.read' as const,
    subject: granted,
  };
  await daemon.client.grants.revoke(grant);
  await until('the watch to end', async () => !(await watchesFile()).some((w) => w.root === root));
  const from = count('inbox', 'inbox');
  await writeFile(join(granted, 'unheard.txt'), 'nobody listens');
  await sleep(1_500);
  assert.equal(count('inbox', 'inbox'), from, 'a change after the grant went fires nothing');

  await daemon.client.grants.add({ ...grant, label: 'Inbox may read its folder' });
  await until('the folder to be watched again', async () => {
    const [watched] = await inbox([{ op: 'watch', name: 'inbox', at: { root, path: '' } }]).catch(
      (): Outcome[] => [{ error: 'the backend restarted' }],
    );
    return watched?.ok === null;
  });
});

// ---- Across a restart ------------------------------------------------------------

test('alarms and watches are kept across a restart: a time missed while stopped fires once at the start, and a change starts the stopped backend', async () => {
  const root = grantedRoot();
  const due = Date.now() + 10_000;
  const [missed, kept] = await clock([
    { op: 'set', alarm: { trigger: 'tick', at: iso(due), data: { n: 'while stopped' } } },
    {
      op: 'set',
      alarm: { trigger: 'tick', at: iso(Date.now() + 3_600_000), data: { n: 'kept' } },
    },
  ]);
  const from = { tick: count('clock', 'tick'), inbox: count('inbox', 'inbox') };
  await daemon.stop({ keep: true });
  assert.ok(Date.now() < due, 'the daemon stopped before the alarm came due');
  assert.equal(count('clock', 'tick'), from.tick, 'the alarm did not fire before the stop');
  await sleep(due + 1_500 - Date.now());

  const started = Date.now();
  daemon = await startDaemon({ dataRoot });
  const fires = await heardAfter(daemon, 'clock', 'tick', from.tick, 1, 1_500);
  assert.deepEqual(shown(fires), [
    {
      name: 'tick',
      kind: 'time',
      data: { alarm: (missed!.ok as Alarm).id, data: { n: 'while stopped' } },
    },
  ]);
  assert.ok(Date.parse(fires[0]!.at) >= started, 'it fired once the platform ran again');
  assert.deepEqual(await clock([{ op: 'list' }]), [{ ok: [kept!.ok] }]);

  assert.ok(
    (await watchesFile()).some((w) => w.trigger === 'inbox' && w.root === root),
    'the watch is kept',
  );
  assert.equal(
    (await daemon.client.apps.environment('inbox')).host,
    undefined,
    'the inbox backend has not started',
  );
  await writeFile(join(granted, 'after-restart.txt'), 'still watched');
  assert.deepEqual(changes(await heardAfter(daemon, 'inbox', 'inbox', from.inbox, 1)), [
    { root, path: 'after-restart.txt', change: 'created' },
  ]);
  assert.ok((await daemon.client.apps.environment('inbox')).host, 'the change started the backend');
});
