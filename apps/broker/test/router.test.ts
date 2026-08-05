import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMessage, type Message } from '@hearthscale/protocol';
import { DeviceRegistry } from '../src/devices/registry.js';
import { InferenceRouter } from '../src/relay/router.js';
import { MemoryStore } from '../src/store/index.js';
import { DEFAULT_HARDWARE, MODEL_ID } from './fixtures.js';
import { FakeLink, RecordingSink, silentLogger, testQuota } from './helpers.js';

const IDLE_TIMEOUT_MS = 5_000;

describe('InferenceRouter', () => {
  let store: MemoryStore;
  let registry: DeviceRegistry;
  let router: InferenceRouter;
  let link: FakeLink;
  let deviceId: string;

  /** A user with one paired, connected device — the ordinary starting point. */
  beforeEach(async () => {
    store = new MemoryStore();
    registry = new DeviceRegistry({ heartbeatTimeoutMs: 30_000 });
    router = new InferenceRouter({
      registry,
      store,
      logger: silentLogger(),
      idleTimeoutMs: IDLE_TIMEOUT_MS,
      quota: testQuota(),
    });

    const device = await store.createDevice({ userId: 'user-1', name: 'Mac', tokenHash: 'hash' });
    deviceId = device.id;
    link = new FakeLink();
    registry.register({
      deviceId,
      userId: 'user-1',
      link,
      name: 'Mac',
      hardware: DEFAULT_HARDWARE,
      models: [],
      agentFolders: [],
      mcpServers: [],
      agentSkills: [],
      agentMemoryNotes: 0,
    });
  });

  const dispatch = async (sink: RecordingSink, overrides: Record<string, unknown> = {}) => {
    const requestId = (overrides.requestId as string) ?? crypto.randomUUID();
    await router.dispatch(
      {
        requestId,
        userId: 'user-1',
        deviceId,
        model: MODEL_ID,
        messages: [{ role: 'user', content: 'Hi' }],
        ...overrides,
      } as never,
      sink,
    );
    return requestId;
  };

  // The requestId already travels inside the payload; the helper only needs to
  // say which device the message arrived from.
  const relay = (message: Message, from = deviceId) => router.handleDeviceMessage(from, message);

  it("streams a device's answer back to the caller", async () => {
    const sink = new RecordingSink();
    const requestId = await dispatch(sink);

    const sent = link.ofType('inference.request');
    expect(sent).toHaveLength(1);
    expect(sent[0]?.payload).toMatchObject({ requestId, model: MODEL_ID });

    relay(createMessage('inference.chunk', { requestId, delta: 'Hel' }));
    relay(createMessage('inference.chunk', { requestId, delta: 'lo' }));
    relay(createMessage('inference.done', { requestId, finishReason: 'stop' }));

    expect(sink.text).toBe('Hello');
    expect(sink.done?.finishReason).toBe('stop');
    expect(router.inFlightCount).toBe(0);
  });

  it('forwards optional params, and omits them when absent', async () => {
    await dispatch(new RecordingSink(), { params: { temperature: 0.2 } });
    expect(link.ofType('inference.request')[0]?.payload.params).toEqual({ temperature: 0.2 });

    link.sent.length = 0;
    await dispatch(new RecordingSink());
    expect(link.ofType('inference.request')[0]?.payload.params).toBeUndefined();
  });

  it("relays a device's error verbatim", async () => {
    const sink = new RecordingSink();
    const requestId = await dispatch(sink);

    relay(
      createMessage('inference.error', {
        requestId,
        code: 'MODEL_NOT_LOADED',
        message: 'model qwen3-8b is not loaded',
      }),
    );

    expect(sink.error).toEqual({
      requestId,
      code: 'MODEL_NOT_LOADED',
      message: 'model qwen3-8b is not loaded',
    });
    expect(router.inFlightCount).toBe(0);
  });

  it('refuses a device the caller does not own', async () => {
    const other = await store.createDevice({ userId: 'user-2', name: null, tokenHash: 'other' });
    const sink = new RecordingSink();

    await router.dispatch(
      {
        requestId: crypto.randomUUID(),
        userId: 'user-1',
        deviceId: other.id,
        model: MODEL_ID,
        messages: [{ role: 'user', content: 'Hi' }],
      },
      sink,
    );

    expect(sink.error?.code).toBe('UNAUTHORIZED');
    expect(link.sent).toHaveLength(0);
  });

  it('answers UNAUTHORIZED — not a different error — for a device that does not exist', async () => {
    const sink = new RecordingSink();
    await router.dispatch(
      {
        requestId: crypto.randomUUID(),
        userId: 'user-1',
        deviceId: crypto.randomUUID(),
        model: MODEL_ID,
        messages: [{ role: 'user', content: 'Hi' }],
      },
      sink,
    );
    expect(sink.error?.code).toBe('UNAUTHORIZED');
  });

  it('fails fast when the device is paired but not connected', async () => {
    registry.unregister(deviceId, 'closed');
    const sink = new RecordingSink();
    await dispatch(sink);

    expect(sink.error?.code).toBe('DEVICE_OFFLINE');
  });

  it('fails in-flight requests when the device disconnects mid-stream', async () => {
    const sink = new RecordingSink();
    const requestId = await dispatch(sink);
    relay(createMessage('inference.chunk', { requestId, delta: 'Half an ans' }));

    router.failDevice(deviceId);

    expect(sink.text).toBe('Half an ans');
    expect(sink.error?.code).toBe('DEVICE_OFFLINE');
    expect(router.inFlightCount).toBe(0);
  });

  it('times out a device that never answers, and tells it to stop', async () => {
    vi.useFakeTimers();
    try {
      const sink = new RecordingSink();
      const requestId = await dispatch(sink);

      vi.advanceTimersByTime(IDLE_TIMEOUT_MS + 1);

      expect(sink.error?.code).toBe('TIMEOUT');
      expect(link.ofType('inference.cancel')[0]?.payload.requestId).toBe(requestId);
      expect(router.inFlightCount).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not time out a request whose device keeps talking', async () => {
    // The deadline is idle-based: an agent turn spends minutes in tool calls,
    // and every chunk or part must re-arm the clock rather than count against
    // an absolute budget.
    vi.useFakeTimers();
    try {
      const sink = new RecordingSink();
      const requestId = await dispatch(sink);

      for (let i = 0; i < 3; i += 1) {
        vi.advanceTimersByTime(IDLE_TIMEOUT_MS - 1);
        relay(
          createMessage('inference.part', {
            requestId,
            partId: 'call-1',
            kind: 'tool',
            status: 'running',
            title: 'Reading notes.md',
          }),
        );
      }
      // Well past the original absolute deadline by now.
      relay(createMessage('inference.done', { requestId, finishReason: 'stop' }));

      expect(sink.error).toBeNull();
      expect(sink.done?.finishReason).toBe('stop');
    } finally {
      vi.useRealTimers();
    }
  });

  it('relays an ask to the caller and an owned answer back to the device', async () => {
    const sink = new RecordingSink();
    const requestId = await dispatch(sink);
    const askId = crypto.randomUUID();

    relay(
      createMessage('inference.ask', {
        requestId,
        askId,
        kind: 'permission',
        title: 'Write groceries.txt',
      }),
    );
    expect(sink.asks).toHaveLength(1);

    const answer = { requestId, askId, allow: true, remember: true };
    expect(router.answerOwned('user-1', answer)).toBe(true);
    expect(link.ofType('chat.answer')[0]?.payload).toMatchObject(answer);

    // The security boundary: a stranger's answer to the same ask is a grant
    // and must be refused, silently.
    expect(router.answerOwned('user-2', answer)).toBe(false);
    expect(link.ofType('chat.answer')).toHaveLength(1);
  });

  it('relays parts in order with the chunks around them', async () => {
    const sink = new RecordingSink();
    const requestId = await dispatch(sink);

    relay(createMessage('inference.chunk', { requestId, delta: 'Let me look. ' }));
    relay(
      createMessage('inference.part', {
        requestId,
        partId: 'call-1',
        kind: 'tool',
        status: 'completed',
        title: 'Reading notes.md',
      }),
    );
    relay(createMessage('inference.done', { requestId, finishReason: 'stop' }));

    expect(sink.parts).toHaveLength(1);
    expect(sink.parts[0]).toMatchObject({ partId: 'call-1', status: 'completed' });
    expect(sink.done?.finishReason).toBe('stop');
  });

  it("cancels a caller's requests when it goes away, without notifying it", async () => {
    const sink = new RecordingSink();
    const requestId = await dispatch(sink);

    router.cancelAllFrom(sink);

    expect(link.ofType('inference.cancel')[0]?.payload.requestId).toBe(requestId);
    expect(sink.settled).toBe(false);
    expect(router.inFlightCount).toBe(0);
  });

  it('refuses a request once the account is at its concurrency ceiling', async () => {
    const limited = new InferenceRouter({
      registry,
      store,
      logger: silentLogger(),
      idleTimeoutMs: IDLE_TIMEOUT_MS,
      quota: testQuota({ maxConcurrentRequests: 1 }),
    });
    const send = (sink: RecordingSink) =>
      limited.dispatch(
        {
          requestId: crypto.randomUUID(),
          userId: 'user-1',
          deviceId,
          model: MODEL_ID,
          messages: [{ role: 'user', content: 'Hi' }],
        },
        sink,
      );

    const first = new RecordingSink();
    await send(first);
    expect(first.settled).toBe(false);

    const second = new RecordingSink();
    await send(second);
    expect(second.error?.code).toBe('INTERNAL');
    expect(second.error?.message).toMatch(/too many concurrent requests/);
  });

  it('frees the quota slot however the request ends', async () => {
    const quota = testQuota({ maxConcurrentRequests: 1 });
    const limited = new InferenceRouter({
      registry,
      store,
      logger: silentLogger(),
      idleTimeoutMs: IDLE_TIMEOUT_MS,
      quota,
    });
    const requestId = crypto.randomUUID();
    await limited.dispatch(
      {
        requestId,
        userId: 'user-1',
        deviceId,
        model: MODEL_ID,
        messages: [{ role: 'user', content: 'Hi' }],
      },
      new RecordingSink(),
    );
    expect(quota.requestsInFlight('user-1')).toBe(1);

    limited.handleDeviceMessage(
      deviceId,
      createMessage('inference.done', { requestId, finishReason: 'stop' }),
    );
    expect(quota.requestsInFlight('user-1')).toBe(0);
  });

  it('lets an owner cancel one request without touching the others', async () => {
    const keep = new RecordingSink();
    const stop = new RecordingSink();
    await dispatch(keep);
    const stopId = await dispatch(stop);

    expect(router.cancelOwned(stopId, 'user-1')).toBe(true);

    expect(stop.error?.code).toBe('CANCELLED');
    expect(keep.settled).toBe(false);
    expect(router.inFlightCount).toBe(1);
  });

  it("refuses to cancel another account's request", async () => {
    const victim = new RecordingSink();
    const requestId = await dispatch(victim);

    expect(router.cancelOwned(requestId, 'user-2')).toBe(false);

    expect(victim.settled).toBe(false);
    expect(router.inFlightCount).toBe(1);
    expect(link.ofType('inference.cancel')).toHaveLength(0);
  });

  it('reports a no-op when cancelling a request that already finished', async () => {
    expect(router.cancelOwned(crypto.randomUUID(), 'user-1')).toBe(false);
  });

  it('tells the caller when a cancel is on its behalf', async () => {
    const sink = new RecordingSink();
    const requestId = await dispatch(sink);

    router.cancel(requestId, { notifySink: true, reason: 'caller aborted' });

    expect(sink.error).toEqual({
      requestId,
      code: 'CANCELLED',
      message: 'caller aborted',
    });
    expect(link.ofType('inference.cancel')[0]?.payload.requestId).toBe(requestId);
  });

  it('ignores stream messages that arrive after a terminal message', async () => {
    const sink = new RecordingSink();
    const requestId = await dispatch(sink);

    relay(createMessage('inference.done', { requestId, finishReason: 'stop' }));
    relay(createMessage('inference.chunk', { requestId, delta: 'late' }));

    expect(sink.text).toBe('');
    expect(sink.done?.finishReason).toBe('stop');
  });

  it("will not let one device write into another device's stream", async () => {
    const sink = new RecordingSink();
    const requestId = await dispatch(sink);

    const attacker = await store.createDevice({ userId: 'user-2', name: null, tokenHash: 'x' });
    registry.register({
      deviceId: attacker.id,
      userId: 'user-2',
      link: new FakeLink(),
      name: null,
      hardware: DEFAULT_HARDWARE,
      models: [],
      agentFolders: [],
      mcpServers: [],
      agentSkills: [],
      agentMemoryNotes: 0,
    });

    relay(createMessage('inference.chunk', { requestId, delta: 'injected' }), attacker.id);

    expect(sink.text).toBe('');
    expect(sink.settled).toBe(false);
  });

  it('rejects a duplicate requestId rather than losing track of the first', async () => {
    const first = new RecordingSink();
    const requestId = await dispatch(first);

    const second = new RecordingSink();
    await dispatch(second, { requestId });

    expect(second.error?.code).toBe('INTERNAL');
    expect(router.inFlightCount).toBe(1);
  });

  it('fails everything still open on shutdown', async () => {
    const a = new RecordingSink();
    const b = new RecordingSink();
    await dispatch(a);
    await dispatch(b);

    router.failAll();

    expect(a.error?.code).toBe('INTERNAL');
    expect(b.error?.code).toBe('INTERNAL');
    expect(router.inFlightCount).toBe(0);
  });
});
