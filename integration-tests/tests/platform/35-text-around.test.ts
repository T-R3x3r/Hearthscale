/**
 * The text around the cursor, as a backend asks for it: only with the use
 * `desktop.around`, whatever else its manifest names. Each read shows among the
 * uses and stays in the log the person reads, and none runs while the person has
 * stopped all sensors. The answer of a password field, which holds no text and
 * says so, reaches the backend as the window gives it. The window that serves is
 * this test's own attachment, so no program and no key is involved.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { startDaemon, type Daemon } from '../../lib/daemon.ts';
import { MANIFEST_API, linkApp, writeApp } from '../../lib/fixtures.ts';
import { parseManifest, type SensorRequest } from '../../../packages/contract/src/index.ts';

const BACKEND = `'use strict';
let ctx;
module.exports = {
  activate(context) { ctx = context; },
  tools: {
    around: () =>
      ctx.desktop.around().then(
        (ok) => ({ ok }),
        (e) => ({ error: e.message }),
      ),
  },
};
`;

/** An app with the uses it names and one tool, which reads the text. */
const appOf = (id: string, uses: string[]) => ({
  id,
  name: id,
  version: '1.0.0',
  description: `Reads the text around the cursor as ${id}.`,
  environment: { kind: 'process' },
  uses,
  tools: [
    {
      name: 'around',
      title: 'Around',
      description: 'Reads the text around the cursor.',
      input: { type: 'object', properties: {} },
      mutating: false,
      outbound: false,
    },
  ],
  capabilities: { tools: ['around'] },
});

let daemon: Daemon;
const serving = new AbortController();
/** What the window answers each request with, and the requests it heard. */
let answer: unknown = null;
const asked: SensorRequest[] = [];

async function read(app: string): Promise<{ ok?: unknown; error?: string }> {
  return (await daemon.client.capabilities.call(app, `${app}_around`, {})).structured as {
    ok?: unknown;
    error?: string;
  };
}

before(async () => {
  daemon = await startDaemon();
  const reader = appOf('reader', ['desktop.around']);
  const typist = appOf('typist', ['desktop.actions', 'desktop.context']);
  await linkApp(daemon, await writeApp(daemon, reader, { 'backend.js': BACKEND }));
  await linkApp(daemon, await writeApp(daemon, typist, { 'backend.js': BACKEND }));
  const { seq } = await daemon.client.hello();
  void (async () => {
    try {
      for await (const event of daemon.client.events(seq, serving.signal)) {
        if (event.type !== 'sensors.request') continue;
        asked.push(event.request);
        await daemon.client.sensors.answer(event.request.id, { value: answer });
      }
    } catch {
      // Aborted at the end.
    }
  })();
  await daemon.client.sensors.report({
    name: 'Test computer',
    abilities: [{ sensor: 'desktop.around', available: true }],
    region: { locale: 'en-US', timeZone: 'UTC' },
  });
});

after(async () => {
  serving.abort();
  await daemon?.stop();
});

test('the use has a name of its own, which the Marketplace’s parser takes too', () => {
  const parsed = parseManifest({ api: MANIFEST_API, ...appOf('reader', ['desktop.around']) });
  assert.deepEqual(parsed.uses, ['desktop.around']);
});

test('an app whose manifest does not name the use is refused, whatever else it uses', async () => {
  const { error } = await read('typist');
  assert.match(error ?? '', /the manifest does not use "desktop\.around"/);
  assert.deepEqual(asked, [], 'the window hears nothing');
});

test('a read reaches the window, shows among the uses and stays in the log', async () => {
  answer = { before: 'Words ', selected: '', after: 'follow' };
  assert.deepEqual(await read('reader'), { ok: answer });
  assert.equal(asked.at(-1)?.op, 'around');
  assert.equal(asked.at(-1)?.app, 'reader');
  const { active } = await daemon.client.sensors.get();
  assert.ok(
    active.some((use) => use.app === 'reader' && use.sensor === 'desktop.around'),
    'the read shows among the uses',
  );
  const log = await daemon.client.sensors.log();
  assert.ok(
    log.some(
      (entry) =>
        entry.app === 'reader' && entry.sensor === 'desktop.around' && entry.act === 'read',
    ),
    'the read stays in the log',
  );
});

test('a password field’s answer holds no text and says so', async () => {
  answer = { before: '', selected: '', after: '', password: true };
  assert.deepEqual(await read('reader'), { ok: answer });
});

test('no read runs while the person has stopped all sensors', async () => {
  const heard = asked.length;
  await daemon.client.sensors.setStopped(true);
  try {
    const { error } = await read('reader');
    assert.match(error ?? '', /stopped all sensors/);
    assert.equal(asked.length, heard, 'the window hears nothing');
  } finally {
    await daemon.client.sensors.setStopped(false);
  }
});
