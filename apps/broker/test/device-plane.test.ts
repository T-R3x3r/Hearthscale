import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMessage } from '@hearthscale/protocol';
import { DevicePlane } from '../src/devices/plane.js';
import { createPresenceMirror } from '../src/devices/presence.js';
import { DeviceRegistry } from '../src/devices/registry.js';
import { InferenceRouter } from '../src/relay/router.js';
import { MemoryStore } from '../src/store/index.js';
import { hashToken } from '../src/tokens.js';
import { CLOSE } from '../src/ws/socket.js';
import { DEFAULT_HARDWARE, DEFAULT_MODELS } from './fixtures.js';
import { FakeSocket, RecordingSink, flush, silentLogger, testQuota } from './helpers.js';

const TOKEN = 'tok_a_valid_device_token';

describe('DevicePlane', () => {
  let store: MemoryStore;
  let registry: DeviceRegistry;
  let router: InferenceRouter;
  let plane: DevicePlane;
  let deviceId: string;

  beforeEach(async () => {
    store = new MemoryStore();
    registry = new DeviceRegistry({ heartbeatTimeoutMs: 30_000 });
    router = new InferenceRouter({
      registry,
      store,
      logger: silentLogger(),
      idleTimeoutMs: 5_000,
      quota: testQuota(),
    });
    registry.setListeners(createPresenceMirror({ store, router, logger: silentLogger() }));
    plane = new DevicePlane({
      registry,
      store,
      router,
      logger: silentLogger(),
      helloTimeoutMs: 5_000,
    });

    const device = await store.createDevice({
      userId: 'user-1',
      name: 'Mac mini',
      tokenHash: hashToken(TOKEN),
    });
    deviceId = device.id;
  });

  const hello = (token = TOKEN) =>
    createMessage('device.hello', {
      deviceToken: token,
      deviceName: 'Mac mini (living room)',
      hardware: DEFAULT_HARDWARE,
      models: DEFAULT_MODELS,
      agentFolders: [],
      mcpServers: [],
      agentSkills: [],
      agentMemoryNotes: 0,
    });

  async function connected(): Promise<FakeSocket> {
    const socket = new FakeSocket();
    plane.handleConnection(socket);
    socket.receive(hello());
    await flush();
    return socket;
  }

  it('brings a device online on a valid hello and mirrors it to the store', async () => {
    await connected();

    expect(registry.isOnline(deviceId)).toBe(true);
    const stored = await store.getDevice(deviceId);
    expect(stored?.online).toBe(true);
    expect(stored?.models).toEqual(DEFAULT_MODELS);
    expect(stored?.hardware).toEqual(DEFAULT_HARDWARE);
    expect(stored?.name).toBe('Mac mini (living room)');
  });

  it('closes the socket on an unknown token and registers nothing', async () => {
    const socket = new FakeSocket();
    plane.handleConnection(socket);
    socket.receive(hello('tok_not_a_real_token'));
    await flush();

    expect(socket.closed?.code).toBe(CLOSE.UNAUTHORIZED);
    expect(registry.size).toBe(0);
  });

  it('refuses a revoked device even though its token is otherwise valid', async () => {
    await store.revokeDevice(deviceId, new Date());

    const socket = new FakeSocket();
    plane.handleConnection(socket);
    socket.receive(hello());
    await flush();

    expect(socket.closed?.code).toBe(CLOSE.UNAUTHORIZED);
    expect(registry.isOnline(deviceId)).toBe(false);
  });

  it('closes a socket that sends anything before hello', async () => {
    const socket = new FakeSocket();
    plane.handleConnection(socket);
    socket.receive(createMessage('device.heartbeat', { activeRequests: 0 }));
    await flush();

    expect(socket.closed?.code).toBe(CLOSE.PROTOCOL_VIOLATION);
  });

  it('closes a silent socket once the hello deadline passes', async () => {
    vi.useFakeTimers();
    try {
      const socket = new FakeSocket();
      plane.handleConnection(socket);
      vi.advanceTimersByTime(5_001);
      expect(socket.closed?.code).toBe(CLOSE.HELLO_TIMEOUT);
    } finally {
      vi.useRealTimers();
    }
  });

  it('survives garbage, unknown types and wrong versions without closing', async () => {
    const socket = await connected();

    socket.receiveRaw('not json at all');
    socket.receiveRaw(
      JSON.stringify({ v: 1, type: 'chat.explode', id: crypto.randomUUID(), payload: {} }),
    );
    socket.receiveRaw(
      JSON.stringify({ v: 99, type: 'device.heartbeat', id: crypto.randomUUID(), payload: {} }),
    );
    socket.receiveRaw(JSON.stringify({ nope: true }));
    await flush();

    expect(socket.closed).toBeNull();
    expect(registry.isOnline(deviceId)).toBe(true);
  });

  it("records heartbeats and keeps the store's last-seen fresh", async () => {
    const socket = await connected();
    const before = (await store.getDevice(deviceId))?.lastSeenAt?.getTime() ?? 0;

    await new Promise((resolve) => setTimeout(resolve, 5));
    socket.receive(createMessage('device.heartbeat', { activeRequests: 3 }));
    await flush();

    expect(registry.get(deviceId)?.activeRequests).toBe(3);
    expect((await store.getDevice(deviceId))?.lastSeenAt?.getTime()).toBeGreaterThan(before);
  });

  it('handles a heartbeat that arrives immediately behind the hello', async () => {
    const socket = new FakeSocket();
    plane.handleConnection(socket);

    // Both frames land in the same tick, before the token lookup resolves.
    socket.receive(hello());
    socket.receive(createMessage('device.heartbeat', { activeRequests: 1 }));
    await flush();

    expect(socket.closed).toBeNull();
    expect(registry.get(deviceId)?.activeRequests).toBe(1);
  });

  it("routes a device's stream messages into the relay", async () => {
    const socket = await connected();
    const sink = new RecordingSink();
    const requestId = crypto.randomUUID();

    await router.dispatch(
      {
        requestId,
        userId: 'user-1',
        deviceId,
        model: DEFAULT_MODELS[0]!.id,
        messages: [{ role: 'user', content: 'Hi' }],
      },
      sink,
    );
    socket.receive(createMessage('inference.chunk', { requestId, delta: 'Hey' }));
    socket.receive(createMessage('inference.done', { requestId, finishReason: 'stop' }));
    await flush();

    expect(sink.text).toBe('Hey');
    expect(sink.done?.finishReason).toBe('stop');
  });

  it('relays a compaction summary rather than rejecting its direction', async () => {
    // Every device-to-browser message has to be listed in two places: this
    // plane's direction switch and the router's own allowlist. Adding one
    // without the other drops the message silently — the device compacts, the
    // browser never hears, and nothing is persisted. Tests that call
    // `router.handleDeviceMessage` directly cannot catch it, because they skip
    // this switch entirely.
    const socket = await connected();
    const sink = new RecordingSink();
    const requestId = crypto.randomUUID();

    await router.dispatch(
      {
        requestId,
        userId: 'user-1',
        deviceId,
        model: DEFAULT_MODELS[0]!.id,
        messages: [{ role: 'user', content: 'Hi' }],
      },
      sink,
    );
    socket.receive(
      createMessage('inference.compacted', {
        requestId,
        summary: 'Objective: file the claim',
        fromIndex: 1,
        throughIndex: 9,
      }),
    );
    socket.receive(createMessage('inference.done', { requestId, finishReason: 'stop' }));
    await flush();

    expect(sink.compactions).toHaveLength(1);
    expect(sink.compactions[0]?.throughIndex).toBe(9);
  });

  it('marks the device offline and fails its work when the socket closes', async () => {
    const socket = await connected();
    const sink = new RecordingSink();
    await router.dispatch(
      {
        requestId: crypto.randomUUID(),
        userId: 'user-1',
        deviceId,
        model: DEFAULT_MODELS[0]!.id,
        messages: [{ role: 'user', content: 'Hi' }],
      },
      sink,
    );

    socket.emit('close');
    await flush();

    expect(registry.isOnline(deviceId)).toBe(false);
    expect((await store.getDevice(deviceId))?.online).toBe(false);
    expect(sink.error?.code).toBe('DEVICE_OFFLINE');
  });

  it('keeps the device online when a reconnect replaces the old socket', async () => {
    const first = await connected();
    const second = await connected();

    expect(first.closed?.code).toBe(CLOSE.REPLACED);
    expect(registry.isOnline(deviceId)).toBe(true);
    // The mirror must not be flipped to offline by the socket being replaced.
    expect((await store.getDevice(deviceId))?.online).toBe(true);
    expect(registry.get(deviceId)?.link).toBe(second);
  });

  it('fails work in flight on a socket that gets replaced', async () => {
    await connected();
    const sink = new RecordingSink();
    await router.dispatch(
      {
        requestId: crypto.randomUUID(),
        userId: 'user-1',
        deviceId,
        model: DEFAULT_MODELS[0]!.id,
        messages: [{ role: 'user', content: 'Hi' }],
      },
      sink,
    );

    // The reconnecting device is a fresh process; it has never heard of this
    // request, so waiting out the request timeout would be pointless.
    await connected();

    expect(sink.error?.code).toBe('DEVICE_OFFLINE');
    expect(router.inFlightCount).toBe(0);
    expect(registry.isOnline(deviceId)).toBe(true);
  });
});
