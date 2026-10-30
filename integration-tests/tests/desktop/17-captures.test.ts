/**
 * Two captures on one clock. An app's backend starts a capture of the
 * sound this computer plays and one of the screen; each start answers its
 * id and when its first sample or picture was taken, in milliseconds since
 * the Unix epoch, and each part states its time from that start. A sound
 * part is half a second of 16 kHz PCM, and its time is the samples before
 * it, so the parts follow one another with no gap, also while the
 * computer plays nothing; a picture's time is when it was taken. Each
 * part's moment, the capture's start and its time, comes before the
 * backend hears it and not long before, on the clock both captures share.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { startDaemon, type Daemon } from '../../lib/daemon.ts';
import { linkApp, writeApp } from '../../lib/fixtures.ts';
import { launchDesktop, type Desktop } from '../../lib/desktop.ts';
import { until } from '../../lib/extensions.ts';

/** How long both captures run, in seconds. */
const SECONDS = 4;
/** The length of a sound part, in milliseconds. */
const PART_MS = 500;
/** The most a part may take from its moment to the backend, in
 *  milliseconds. */
const LATE_MS = 2000;

/** A backend whose `run` tool starts both captures, keeps every part it
 *  hears with the moment it heard it, and stops them. */
const BACKEND = `'use strict';
let ctx;
const parts = [];
module.exports = {
  activate(context) {
    ctx = context;
    ctx.capture.on('chunk', (part) => {
      parts.push({
        capture: part.capture,
        kind: part.kind,
        seq: part.seq,
        at: part.at,
        heard: Date.now(),
        bytes: part.kind === 'audio' ? part.pcm.length : part.image.length,
        ...(part.kind === 'audio' && { level: part.level }),
      });
    });
  },
  tools: {
    async run(input) {
      parts.length = 0;
      const before = Date.now();
      const sound = await ctx.capture.start('system-sound');
      const screen = await ctx.capture.start('screen', { interval: 500 });
      const after = Date.now();
      await new Promise((done) => setTimeout(done, input.seconds * 1000));
      await ctx.capture.stop(sound.capture);
      await ctx.capture.stop(screen.capture);
      return { before, after, sound, screen, parts: parts.slice() };
    },
  },
};
`;

interface Part {
  capture: string;
  kind: 'audio' | 'frame';
  seq: number;
  at: number;
  heard: number;
  bytes: number;
  level?: number;
}

interface Ran {
  before: number;
  after: number;
  sound: { capture: string; startedAt: number };
  screen: { capture: string; startedAt: number };
  parts: Part[];
}

let daemon: Daemon;
let desktop: Desktop;

before(async () => {
  daemon = await startDaemon();
  await linkApp(
    daemon,
    await writeApp(
      daemon,
      {
        id: 'recorder',
        name: 'Recorder',
        version: '1.0.0',
        description: 'Captures the sound and the screen of this computer.',
        environment: { kind: 'process' },
        uses: ['capture.system-sound', 'capture.screen'],
        tools: [
          {
            name: 'run',
            title: 'Run',
            description: 'Captures for a while.',
            input: { type: 'object', properties: { seconds: { type: 'number' } } },
            mutating: false,
            outbound: false,
          },
        ],
        capabilities: { tools: ['run'] },
      },
      { 'backend.js': BACKEND },
    ),
  );
  desktop = await launchDesktop({ dataRoot: daemon.dataRoot });
  await until(
    'the window to report the computer that serves the sensors',
    async () => ((await daemon.client.sensors.get()).computers.length > 0 ? true : undefined),
    30_000,
  );
});

after(async () => {
  await desktop?.close();
  await daemon?.stop();
});

test('two captures state their start and each part its time on one clock, and the sound sends every half second, silence included', async (t) => {
  const ran = (
    await daemon.client.capabilities.call('recorder', 'recorder_run', { seconds: SECONDS })
  ).structured as unknown as Ran;
  for (const started of [ran.sound, ran.screen]) {
    assert.ok(
      started.startedAt >= ran.before - 50 && started.startedAt <= ran.after + 50,
      `the capture began while it started: ${JSON.stringify([ran.before, started, ran.after])}`,
    );
  }

  const sound = ran.parts.filter((p) => p.capture === ran.sound.capture);
  assert.ok(sound.length >= SECONDS * 2 - 2, `the sound sends each half second: ${sound.length}`);
  for (const [index, part] of sound.entries()) {
    assert.deepEqual(
      [part.kind, part.seq, part.at, part.bytes],
      ['audio', index, index * PART_MS, 16000],
      'each sound part follows the one before it with no gap',
    );
  }
  const silent = sound.filter((p) => (p.level ?? 0) < -90).length;
  t.diagnostic(`${silent} of ${sound.length} sound parts were silence`);

  const screen = ran.parts.filter((p) => p.capture === ran.screen.capture);
  assert.ok(screen.length >= SECONDS, `the screen sends its pictures: ${screen.length}`);
  assert.equal(screen[0]!.at, 0, 'the first picture is the capture’s start');
  for (const [index, part] of screen.entries()) {
    assert.equal(part.seq, index);
    if (index > 0) assert.ok(part.at > screen[index - 1]!.at, 'pictures follow one another');
  }

  for (const [part, start, end] of [
    ...sound.map((p) => [p, ran.sound.startedAt, PART_MS] as const),
    ...screen.map((p) => [p, ran.screen.startedAt, 0] as const),
  ]) {
    const moment = start + part.at + end;
    assert.ok(
      part.heard >= moment - 100 && part.heard - moment <= LATE_MS,
      `a ${part.kind} part ${part.seq} is heard after its moment and soon: ${part.heard - moment} ms`,
    );
  }
});
