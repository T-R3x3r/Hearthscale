/**
 * Installation plans, with nothing downloaded: a plan for a catalogue row
 * on disk costs nothing and is ready once approved; a plan for a row not
 * on disk names what it would fetch and writes nothing; a plan submitted
 * on the contract plane waits for this Server's decision, a denial stands
 * until the requester discards it, and a requester withdraws its own; an
 * app's slot is a plan of its own and may name the build its model needs;
 * a plan another requester made is not loopback's to read or change but
 * this Server's window decides it, and its frames reach the local stream
 * alone; a prepared plan past its hour expires.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  errorOf,
  readJson,
  selection,
  startServer,
  until,
  writeJson,
  type Cache,
  type Server,
} from '../../lib/server.ts';
import type { InstallPlan } from '../../../packages/contract/src/index.ts';

/** A curated row the cache never downloads. */
const ABSENT = 'hearthscale/qwen3-4b';
/** An app's inference slot. */
const SLOT = { kind: 'app', app: 'com.example.notes', slot: 'summary' };
/** Another computer's endpoint id, as the channel names a granted peer. */
const PEER = '2b'.repeat(32);

let server: Server;
let cache: Cache;
let endpoint: string;

before(async () => {
  ({ server, cache } = await startServer({ models: ['chat', 'transcription'] }));
  endpoint = (await server.get<{ endpointId: string }>('/control/endpoint')).endpointId;
});

after(async () => {
  await server?.stop();
});

const prepare = (plane: 'local' | 'control', body: Record<string, unknown>) =>
  server.raw('POST', `/${plane}/plans/prepare`, body);

async function prepared(
  plane: 'local' | 'control',
  body: Record<string, unknown>,
): Promise<InstallPlan> {
  const answer = await prepare(plane, body);
  assert.equal(answer.status, 200, answer.text);
  return answer.body as InstallPlan;
}

async function planOf(digest: string): Promise<InstallPlan> {
  const plan = (await server.plans('local')).find((p) => p.digest === digest);
  assert.ok(plan, `the Server holds plan ${digest}`);
  return plan;
}

/** Waits until an approved plan has left `installing`. */
const settled = (digest: string) =>
  until(
    async () => {
      const plan = await planOf(digest);
      return plan.state === 'installing' ? undefined : plan;
    },
    () => `plan ${digest} to settle`,
  );

describe('plans of this computer’s platform', () => {
  test('a plan for a catalogue row on disk costs nothing, installs nothing, and is ready once approved', async () => {
    const row = await server.row(cache.models.chat);
    const runtimes = await server.runtimes();
    const plan = await prepared('local', { catalogue: row.id });
    assert.equal(plan.state, 'prepared');
    assert.deepEqual(plan.owner, { kind: 'library' });
    assert.equal(plan.requester, 'loopback');
    assert.equal(plan.target, endpoint);
    assert.equal(selection(plan.runtime), runtimes.selected['llama.cpp']);
    assert.equal(plan.install, false);
    assert.equal(plan.select, false);
    assert.equal(plan.verified, true);
    assert.equal(plan.model.id, row.id);
    assert.equal(plan.label, row.label);
    assert.equal(plan.cost.fetchBytes, 0);
    assert.equal(plan.cost.storeBytes, row.sizeBytes);
    assert.equal(plan.cost.reusedBytes, row.sizeBytes);
    assert.ok(plan.cost.freeBytes > 0);
    assert.equal(plan.expiresAt - plan.createdAt, 3600);

    const again = await prepared('local', { catalogue: row.id });
    assert.equal(again.digest, plan.digest, 'the same work prepared again is the same plan');

    const approved = await server.post<InstallPlan>(`/local/plans/${plan.digest}/approve`);
    assert.equal(approved.state, 'installing');
    const ready = await settled(plan.digest);
    assert.equal(ready.state, 'ready', JSON.stringify(ready));
    assert.equal((await server.get<InstallPlan>(`/control/plans/${plan.digest}`)).state, 'ready');
    assert.equal((await server.row(row.id)).state, 'present');
    assert.deepEqual((await server.runtimes()).selected, runtimes.selected);
  });

  test('a plan for a row not on disk names what it would fetch, writes nothing, and is gone once discarded', async () => {
    const row = await server.row(ABSENT);
    assert.equal(row.state, 'absent');
    const plan = await prepared('local', { catalogue: ABSENT });
    assert.equal(plan.state, 'prepared');
    assert.equal(plan.install, false);
    assert.equal(plan.cost.fetchBytes, row.sizeBytes);
    assert.equal(plan.cost.storeBytes, row.sizeBytes);
    assert.equal(plan.cost.reusedBytes, 0);
    assert.equal(existsSync(join(server.data, 'models', ...ABSENT.split('/'))), false);
    assert.equal((await server.row(ABSENT)).state, 'absent');

    assert.equal((await server.raw('DELETE', `/local/plans/${plan.digest}`)).status, 204);
    assert.equal(
      (await server.plans()).some((p) => p.digest === plan.digest),
      false,
    );
    const read = await server.raw('GET', `/control/plans/${plan.digest}`);
    assert.equal(read.status, 404);
    assert.deepEqual(errorOf(read), { code: 'plan_unknown', message: `no plan ${plan.digest}` });
  });

  test('a plan submitted on the contract plane waits for this Server’s decision, and a denial stands until the requester discards it', async () => {
    const plan = await prepared('control', { catalogue: ABSENT });
    assert.equal(plan.requester, 'loopback');

    const early = await server.raw('POST', `/local/plans/${plan.digest}/deny`);
    assert.equal(early.status, 400, 'a plan not submitted has no decision to make');
    assert.equal(errorOf(early).code, 'invalid_request');
    assert.equal((await planOf(plan.digest)).state, 'prepared');

    const submitted = await server.post<InstallPlan>(`/control/plans/${plan.digest}/submit`);
    assert.equal(submitted.state, 'awaiting_approval');
    const again = await server.post<InstallPlan>(`/control/plans/${plan.digest}/submit`);
    assert.equal(
      again.state,
      'awaiting_approval',
      'a plan already submitted is answered as it stands',
    );

    const approve = await server.raw('POST', `/control/plans/${plan.digest}/approve`);
    assert.equal(approve.status, 404, 'the contract plane decides nothing');
    assert.equal((await planOf(plan.digest)).state, 'awaiting_approval');

    const denied = await server.post<InstallPlan>(`/local/plans/${plan.digest}/deny`);
    assert.equal(denied.state, 'denied');
    const asked = await prepare('control', { catalogue: ABSENT });
    assert.equal(asked.status, 400);
    assert.deepEqual(errorOf(asked), {
      code: 'invalid_request',
      message: 'This install was denied on this Server; discard the plan to ask again',
    });
    const late = await server.raw('POST', `/local/plans/${plan.digest}/approve`);
    assert.equal(late.status, 400);
    assert.deepEqual(errorOf(late), {
      code: 'invalid_request',
      message: 'This plan is closed; prepare it again',
    });

    assert.equal((await server.raw('DELETE', `/control/plans/${plan.digest}`)).status, 204);
    const anew = await prepared('control', { catalogue: ABSENT });
    assert.equal(anew.digest, plan.digest);
    assert.equal(anew.state, 'prepared');

    const withdrawn = await server.post<InstallPlan>(`/control/plans/${plan.digest}/cancel`);
    assert.equal(withdrawn.state, 'cancelled');
    assert.equal((await prepared('control', { catalogue: ABSENT })).state, 'prepared');
    assert.equal((await server.raw('DELETE', `/control/plans/${plan.digest}`)).status, 204);
  });

  test('an app’s slot is a plan of its own beside the library’s, and one with its archive’s digest another again', async () => {
    const library = await prepared('local', { catalogue: cache.models.chat });
    const app = await prepared('local', { owner: SLOT, catalogue: cache.models.chat });
    assert.notEqual(app.digest, library.digest);
    assert.deepEqual(app.owner, SLOT);
    const vouched = await prepared('local', {
      owner: { ...SLOT, artifact: 'a'.repeat(64) },
      catalogue: cache.models.chat,
    });
    assert.notEqual(vouched.digest, app.digest);
    assert.deepEqual(vouched.owner, { ...SLOT, artifact: 'a'.repeat(64) });

    await server.post(`/local/plans/${app.digest}/approve`);
    assert.equal((await settled(app.digest)).state, 'ready');
    assert.equal((await planOf(vouched.digest)).state, 'prepared');
    assert.equal((await planOf(library.digest)).state, 'ready');
  });

  test('a slot may name the build its model needs, and a repository not named as owner/name is refused in words', async () => {
    const runtimes = await server.runtimes();
    const build = runtimes.engines.find((r) => selection(r) === cache.whisper.newer)!;
    const plan = await prepared('local', {
      owner: { ...SLOT, slot: 'transcription' },
      catalogue: cache.models.transcription,
      runtime: { repo: build.repo, build: build.build },
    });
    assert.equal(selection(plan.runtime), cache.whisper.newer);
    assert.equal(plan.install, false);
    assert.equal(plan.select, false, 'the build named is the one in use');
    assert.equal(plan.verified, true);

    const wrong = await prepare('local', {
      catalogue: cache.models.transcription,
      runtime: { repo: 'not a repository', build: build.build },
    });
    assert.equal(wrong.status, 400);
    assert.deepEqual(errorOf(wrong), {
      code: 'invalid_request',
      message: 'Enter the repository as owner/name',
    });
  });
});

describe('plans of other requesters, and their hour', () => {
  let expiring: InstallPlan;
  const theirs = 'e'.repeat(64);

  before(async () => {
    expiring = await prepared('local', { owner: { ...SLOT, slot: 'expiring' }, catalogue: ABSENT });
    await server.restart(async () => {
      const file = join(server.data, 'plans', `${expiring.digest}.json`);
      const record = await readJson<Record<string, unknown>>(file);
      await writeJson(join(server.data, 'plans', `${theirs}.json`), {
        ...record,
        digest: theirs,
        requester: PEER,
        owner: { kind: 'library' },
      });
      await writeJson(file, { ...record, expiresAt: Math.floor(Date.now() / 1000) - 1 });
    });
  });

  test('a prepared plan past its hour refuses its approval and is listed as expired', async () => {
    const approve = await server.raw('POST', `/local/plans/${expiring.digest}/approve`);
    assert.equal(approve.status, 400);
    assert.deepEqual(errorOf(approve), {
      code: 'invalid_request',
      message: 'This plan has expired; prepare it again',
    });
    assert.equal((await planOf(expiring.digest)).state, 'expired');
    const anew = await prepared('local', {
      owner: { ...SLOT, slot: 'expiring' },
      catalogue: ABSENT,
    });
    assert.equal(anew.state, 'prepared', 'preparing again is the way back');
  });

  test('another requester’s plan is not loopback’s to read, submit, cancel or discard, and only the local stream hears it move', async () => {
    assert.equal(
      (await server.plans('control')).some((p) => p.digest === theirs),
      false,
    );
    for (const [method, path] of [
      ['GET', `/control/plans/${theirs}`],
      ['POST', `/control/plans/${theirs}/submit`],
      ['POST', `/control/plans/${theirs}/cancel`],
      ['DELETE', `/control/plans/${theirs}`],
    ] as const) {
      const answer = await server.raw(method, path);
      assert.equal(answer.status, 404, `${method} ${path}`);
      assert.deepEqual(errorOf(answer), { code: 'plan_unknown', message: `no plan ${theirs}` });
    }
    assert.equal((await planOf(theirs)).requester, PEER);

    const control = await server.watch('/control/events');
    const local = await server.watch('/local/events');
    const cancelled = await server.post<InstallPlan>(`/local/plans/${theirs}/cancel`);
    const own = await prepared('control', { catalogue: ABSENT });
    await control.stop();
    await local.stop();
    assert.equal(cancelled.state, 'cancelled');
    const moved = (frames: typeof control.frames, digest: string) =>
      frames.some((f) => f.type === 'plan/changed' && f.digest === digest);
    assert.equal(moved(local.frames, theirs), true);
    assert.equal(moved(control.frames, theirs), false);
    assert.equal(moved(control.frames, own.digest), true, 'loopback hears its own plans move');
  });
});
