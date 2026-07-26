import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FakeDevice, pairDevice, scriptedResponder } from '@hearthscale/fake-device';
import { createMessage } from '@hearthscale/protocol';
import { INTERNAL_KEY_HEADER } from '../src/pairing/routes.js';
import { createBroker, type Broker } from '../src/server.js';
import { MemoryStore } from '../src/store/index.js';
import { BrowserClient } from './browser-client.js';
import { MODEL_ID } from './fixtures.js';
import { signedSessionCookie, silentLogger, testConfig, waitFor } from './helpers.js';

const SESSION_TOKEN = 'session-token-1';
const USER_ID = 'user-1';
const REPLY = 'Your model answered from your own machine.';

/**
 * The plan's exit criterion, end to end over real sockets: a device pairs,
 * appears online, answers a chat streamed all the way back to a browser — and
 * every failure path returns a protocol error instead of hanging.
 */
describe('broker end-to-end', () => {
  let broker: Broker;
  let store: MemoryStore;
  let baseUrl: string;
  let sessionCookie: string;
  let config: ReturnType<typeof testConfig>;
  const openClients: BrowserClient[] = [];
  const openDevices: FakeDevice[] = [];

  beforeEach(async () => {
    config = testConfig({ requestTimeoutMs: 2_000 });
    sessionCookie = await signedSessionCookie(SESSION_TOKEN);
    store = new MemoryStore();
    store.seedSession(SESSION_TOKEN, {
      userId: USER_ID,
      expiresAt: new Date(Date.now() + 3_600_000),
    });

    broker = createBroker({ config, store, logger: silentLogger() });
    baseUrl = await broker.listen();
  });

  afterEach(async () => {
    await Promise.all(openClients.splice(0).map((c) => c.close()));
    await Promise.all(openDevices.splice(0).map((d) => d.close()));
    await broker.close();
  });

  const wsUrl = (path: string) => `${baseUrl.replace(/^http/, 'ws')}${path}`;

  /** Run the real device-code flow, confirming as the web app would. */
  async function pair(deviceName = 'Fake Mac mini') {
    return pairDevice({
      brokerUrl: baseUrl,
      // Stands in for the user typing the code on the website while the
      // client is already polling.
      onCode: (init) => {
        void fetch(`${baseUrl}/internal/pair/confirm`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            [INTERNAL_KEY_HEADER]: config.internalApiSecret,
          },
          body: JSON.stringify({ code: init.code, userId: USER_ID, deviceName }),
        }).catch(() => undefined);
      },
    });
  }

  async function connectDevice(deviceToken: string, options: { reply?: string } = {}) {
    const device = new FakeDevice({
      url: wsUrl('/ws/device'),
      deviceToken,
      deviceName: 'Fake Mac mini',
      tokensPerSecond: 0,
      responder: scriptedResponder(options.reply ?? REPLY),
    });
    openDevices.push(device);
    await device.connect();
    return device;
  }

  async function connectBrowser() {
    const client = await BrowserClient.connect(wsUrl('/ws/browser'), sessionCookie);
    openClients.push(client);
    return client;
  }

  it('reports health', async () => {
    const response = await fetch(`${baseUrl}/healthz`);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: 'ok', devicesOnline: 0 });
  });

  it('pairs a device, brings it online, and streams a chat end to end', async () => {
    const paired = await pair();
    expect(paired.deviceToken).toMatch(/^tok_/);

    // Paired but not yet connected: the dashboard should show it offline.
    expect((await store.getDevice(paired.deviceId))?.online).toBe(false);

    await connectDevice(paired.deviceToken);
    await waitFor(() => broker.registry.isOnline(paired.deviceId));

    const stored = await store.getDevice(paired.deviceId);
    expect(stored?.online).toBe(true);
    expect(stored?.userId).toBe(USER_ID);
    expect(stored?.models.map((m) => m.id)).toContain(MODEL_ID);
    expect(stored?.hardware?.chip).toBe('Apple M4');

    const browser = await connectBrowser();
    const result = await browser.chat({
      deviceId: paired.deviceId,
      model: MODEL_ID,
      messages: [{ role: 'user', content: 'Are you local?' }],
    });

    expect(result.error).toBeNull();
    expect(result.text).toBe(REPLY);
    expect(result.done?.finishReason).toBe('stop');
    expect(result.done?.usage?.completionTokens).toBeGreaterThan(0);
  });

  it('receives real device.heartbeat frames and keeps the device alive', async () => {
    const paired = await pair();
    // The default 10s cadence never elapses inside a test, which is why this
    // is the one message type the rest of the suite exercises only in-process.
    const device = new FakeDevice({
      url: wsUrl('/ws/device'),
      deviceToken: paired.deviceToken,
      heartbeatIntervalMs: 50,
      responder: scriptedResponder(REPLY),
    });
    openDevices.push(device);
    await device.connect();
    await waitFor(() => broker.registry.isOnline(paired.deviceId));

    const connectedAt = broker.registry.get(paired.deviceId)!.connectedAt.getTime();
    await waitFor(() => {
      const live = broker.registry.get(paired.deviceId);
      return live !== undefined && live.lastHeartbeatAt.getTime() > connectedAt;
    });

    // Having actually heartbeated, the device survives a sweep that would
    // otherwise evict it — liveness is driven by the wire, not by connect time.
    // The sweep instant is anchored to the last beat, not to now: the beat
    // landed milliseconds ago, and `now + timeout` would already be past it.
    const lastBeat = broker.registry.get(paired.deviceId)!.lastHeartbeatAt.getTime();
    broker.registry.sweep(lastBeat + config.heartbeatTimeoutMs - 1);
    expect(broker.registry.isOnline(paired.deviceId)).toBe(true);
    expect(broker.registry.get(paired.deviceId)?.activeRequests).toBe(0);
  });

  it('marks a device offline once its heartbeats stop', async () => {
    const paired = await pair();
    await connectDevice(paired.deviceToken);
    await waitFor(() => broker.registry.isOnline(paired.deviceId));

    // Simulate the heartbeat window elapsing rather than waiting it out.
    broker.registry.sweep(Date.now() + config.heartbeatTimeoutMs + 1);
    await waitFor(async () => (await store.getDevice(paired.deviceId))?.online === false);

    expect(broker.registry.isOnline(paired.deviceId)).toBe(false);
  });

  it('answers DEVICE_OFFLINE rather than hanging when nothing is connected', async () => {
    const paired = await pair();
    const browser = await connectBrowser();

    const result = await browser.chat({
      deviceId: paired.deviceId,
      model: MODEL_ID,
      messages: [{ role: 'user', content: 'Anyone home?' }],
    });

    expect(result.error?.code).toBe('DEVICE_OFFLINE');
  });

  it('answers UNAUTHORIZED for a device belonging to somebody else', async () => {
    const other = await store.createDevice({ userId: 'user-2', name: null, tokenHash: 'x' });
    const browser = await connectBrowser();

    const result = await browser.chat({
      deviceId: other.id,
      model: MODEL_ID,
      messages: [{ role: 'user', content: 'Whose Mac is this?' }],
    });

    expect(result.error?.code).toBe('UNAUTHORIZED');
  });

  it("relays the device's own MODEL_NOT_LOADED error", async () => {
    const paired = await pair();
    await connectDevice(paired.deviceToken);
    await waitFor(() => broker.registry.isOnline(paired.deviceId));

    const browser = await connectBrowser();
    const result = await browser.chat({
      deviceId: paired.deviceId,
      model: 'a-model-nobody-installed',
      messages: [{ role: 'user', content: 'Hi' }],
    });

    expect(result.error?.code).toBe('MODEL_NOT_LOADED');
  });

  it('fails an in-flight request when the device drops mid-stream', async () => {
    const paired = await pair();
    // Slow enough that the device is guaranteed to be mid-answer.
    const device = new FakeDevice({
      url: wsUrl('/ws/device'),
      deviceToken: paired.deviceToken,
      tokensPerSecond: 4,
      responder: scriptedResponder('one two three four five six seven eight'),
    });
    openDevices.push(device);
    await device.connect();
    await waitFor(() => broker.registry.isOnline(paired.deviceId));

    const browser = await connectBrowser();
    const streaming = browser.chat({
      deviceId: paired.deviceId,
      model: MODEL_ID,
      messages: [{ role: 'user', content: 'Count' }],
    });

    await waitFor(() => broker.router.inFlightCount === 1);
    await device.close();

    const result = await streaming;
    expect(result.error?.code).toBe('DEVICE_OFFLINE');
    expect(result.done).toBeNull();
  });

  it("cancels the device's work when the browser disappears", async () => {
    const paired = await pair();
    const device = new FakeDevice({
      url: wsUrl('/ws/device'),
      deviceToken: paired.deviceToken,
      tokensPerSecond: 4,
      responder: scriptedResponder('one two three four five six seven eight'),
    });
    openDevices.push(device);
    await device.connect();
    await waitFor(() => broker.registry.isOnline(paired.deviceId));

    const browser = await connectBrowser();
    void browser.chat({
      deviceId: paired.deviceId,
      model: MODEL_ID,
      messages: [{ role: 'user', content: 'Count' }],
    });

    await waitFor(() => broker.router.inFlightCount === 1);
    await browser.close();

    // The device is told to stop, and the broker forgets the request.
    await waitFor(() => device.activeRequestCount === 0);
    expect(broker.router.inFlightCount).toBe(0);
  });

  it('times out a device that accepts a request and never answers', async () => {
    const paired = await pair();
    // A responder that never resolves stands in for a wedged inference engine:
    // the socket is healthy, so only the request timeout can end this.
    const device = new FakeDevice({
      url: wsUrl('/ws/device'),
      deviceToken: paired.deviceToken,
      responder: () => new Promise<string[]>(() => {}),
    });
    openDevices.push(device);
    await device.connect();
    await waitFor(() => broker.registry.isOnline(paired.deviceId));

    const browser = await connectBrowser();
    const result = await browser.chat({
      deviceId: paired.deviceId,
      model: MODEL_ID,
      messages: [{ role: 'user', content: 'Hi' }],
    });

    expect(result.error?.code).toBe('TIMEOUT');
    expect(broker.router.inFlightCount).toBe(0);
  });

  it('stops one generation on chat.cancel without dropping the socket', async () => {
    const paired = await pair();
    // ~1s per answer: long enough to still be streaming when the cancel lands,
    // short enough that the *second* answer finishes inside the 2s request
    // timeout this suite runs with.
    const device = new FakeDevice({
      url: wsUrl('/ws/device'),
      deviceToken: paired.deviceToken,
      tokensPerSecond: 20,
      responder: scriptedResponder(
        'one two three four five six seven eight nine ten ' +
          'eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty',
      ),
    });
    openDevices.push(device);
    await device.connect();
    await waitFor(() => broker.registry.isOnline(paired.deviceId));

    const browser = await connectBrowser();
    const requestId = crypto.randomUUID();
    const streaming = browser.chat({
      deviceId: paired.deviceId,
      model: MODEL_ID,
      messages: [{ role: 'user', content: 'Count' }],
      requestId,
    });
    await waitFor(() => broker.router.inFlightCount === 1);

    browser.send(createMessage('chat.cancel', { requestId }));

    const result = await streaming;
    expect(result.error?.code).toBe('CANCELLED');
    // The whole point: the socket survives, so other conversations continue.
    expect(browser.isOpen).toBe(true);
    await waitFor(() => device.activeRequestCount === 0);

    const second = await browser.chat({
      deviceId: paired.deviceId,
      model: MODEL_ID,
      messages: [{ role: 'user', content: 'Again' }],
    });
    expect(second.error).toBeNull();
  });

  it('disconnects a revoked device and refuses its reconnect', async () => {
    const paired = await pair();
    await connectDevice(paired.deviceToken);
    await waitFor(() => broker.registry.isOnline(paired.deviceId));

    // The web app's order: durable state first, then ask the broker to act.
    await store.revokeDevice(paired.deviceId, new Date());
    const response = await fetch(`${baseUrl}/internal/devices/${paired.deviceId}/disconnect`, {
      method: 'POST',
      headers: { [INTERNAL_KEY_HEADER]: config.internalApiSecret },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ wasConnected: true });

    await waitFor(() => !broker.registry.isOnline(paired.deviceId));

    // And the token is dead even though the client still holds it.
    const revived = new FakeDevice({
      url: wsUrl('/ws/device'),
      deviceToken: paired.deviceToken,
      responder: scriptedResponder(REPLY),
    });
    openDevices.push(revived);
    await revived.connect();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(broker.registry.isOnline(paired.deviceId)).toBe(false);
  });

  it('rejects the disconnect endpoint without the internal key', async () => {
    const paired = await pair();
    const response = await fetch(`${baseUrl}/internal/devices/${paired.deviceId}/disconnect`, {
      method: 'POST',
    });
    expect(response.status).toBe(401);
  });

  it('rejects a relay socket with no session', async () => {
    await expect(BrowserClient.connect(wsUrl('/ws/browser'), 'theme=dark')).rejects.toThrow(/401/);
  });

  it('rejects a device socket that never says hello', async () => {
    const quickHello = createBroker({
      config: testConfig({ helloTimeoutMs: 150 }),
      store,
      logger: silentLogger(),
    });
    const address = await quickHello.listen();
    try {
      const { WebSocket } = await import('ws');
      const socket = new WebSocket(`${address.replace(/^http/, 'ws')}/ws/device`);
      const closeCode = await new Promise<number>((resolve, reject) => {
        socket.once('close', (code) => resolve(code));
        socket.once('error', reject);
      });
      expect(closeCode).toBe(4003);
    } finally {
      await quickHello.close();
    }
  });

  it('keeps a device connected when it sends nonsense', async () => {
    const paired = await pair();
    await connectDevice(paired.deviceToken);
    await waitFor(() => broker.registry.isOnline(paired.deviceId));

    const browser = await connectBrowser();
    browser.sendRaw('this is not a protocol message');
    browser.send(createMessage('device.heartbeat', { activeRequests: 0 }));

    // The socket survives, and still relays a real chat afterwards.
    const result = await browser.chat({
      deviceId: paired.deviceId,
      model: MODEL_ID,
      messages: [{ role: 'user', content: 'Still there?' }],
    });
    expect(result.text).toBe(REPLY);
  });
});

/**
 * Regression: sockets accepted through the real upgrade path must be tracked
 * by the keepalive.
 *
 * `wss.handleUpgrade` does not emit `connection` in `noServer` mode, so a
 * socket landed in `wss.clients` — where the sweep finds it — without ever
 * entering the alive set. Every device and every browser relay was therefore
 * terminated on the first sweep after connecting, within `keepaliveIntervalMs`
 * of coming online, however healthy it was. In production that reads as a
 * device flickering offline every 30 s and a chat socket dying mid-answer.
 *
 * The unit tests could not see it: they call `track` themselves, which is
 * exactly the call production was missing. This one goes through
 * `handleUpgrade` like the real thing.
 *
 * Found 2026-07-26 by the Rust client's first connection to a broker.
 */
describe('keepalive over the real upgrade path', () => {
  let broker: Broker;
  let baseUrl: string;
  let config: ReturnType<typeof testConfig>;
  const openDevices: FakeDevice[] = [];

  beforeEach(async () => {
    // Fast enough that several sweeps run inside the test; the bug shows up on
    // the very first one.
    config = testConfig({ keepaliveIntervalMs: 100, keepaliveTimeoutMs: 300 });
    const store = new MemoryStore();
    store.seedSession(SESSION_TOKEN, {
      userId: USER_ID,
      expiresAt: new Date(Date.now() + 3_600_000),
    });

    broker = createBroker({ config, store, logger: silentLogger() });
    baseUrl = await broker.listen();
  });

  afterEach(async () => {
    await Promise.all(openDevices.splice(0).map((d) => d.close()));
    await broker.close();
  });

  it('does not drop a healthy device socket', async () => {
    const paired = await pairDevice({
      brokerUrl: baseUrl,
      onCode: (init) => {
        void fetch(`${baseUrl}/internal/pair/confirm`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            [INTERNAL_KEY_HEADER]: config.internalApiSecret,
          },
          body: JSON.stringify({ code: init.code, userId: USER_ID }),
        }).catch(() => undefined);
      },
    });

    const device = new FakeDevice({
      url: `${baseUrl.replace(/^http/, 'ws')}/ws/device`,
      deviceToken: paired.deviceToken,
      // Deliberately silent: heartbeats would mark the socket alive and mask
      // the bug. A real device idles between beats too.
      heartbeatIntervalMs: 60_000,
      tokensPerSecond: 0,
    });
    openDevices.push(device);
    await device.connect();
    await waitFor(() => broker.registry.isOnline(paired.deviceId));

    // Several sweeps' worth. Before the fix the socket was gone after one.
    await new Promise((resolve) => setTimeout(resolve, 600));

    expect(broker.registry.isOnline(paired.deviceId)).toBe(true);
  });
});
