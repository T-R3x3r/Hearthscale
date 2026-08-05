import { describe, expect, it, vi } from 'vitest';
import { createMessage } from '@hearthscale/protocol';
import {
  DeviceRegistry,
  type ConnectedDevice,
  type DisconnectReason,
} from '../src/devices/registry.js';
import { DEFAULT_HARDWARE } from './fixtures.js';
import { FakeLink } from './helpers.js';

function makeRegistry(heartbeatTimeoutMs = 30_000) {
  const events: { reason: DisconnectReason; deviceId: string }[] = [];
  const online: ConnectedDevice[] = [];
  const registry = new DeviceRegistry({
    heartbeatTimeoutMs,
    onOnline: (device) => online.push(device),
    onOffline: (device, reason) => events.push({ reason, deviceId: device.deviceId }),
  });
  return { registry, events, online };
}

function connect(registry: DeviceRegistry, deviceId: string, userId = 'user-1') {
  const link = new FakeLink();
  registry.register({
    deviceId,
    userId,
    link,
    name: 'Fake Mac',
    hardware: DEFAULT_HARDWARE,
    models: [],
    agentFolders: [],
    mcpServers: [],
    agentSkills: [],
    agentMemoryNotes: 0,
  });
  return link;
}

describe('DeviceRegistry', () => {
  it('tracks presence and routes messages to the right socket', () => {
    const { registry, online } = makeRegistry();
    const a = connect(registry, 'device-a');
    const b = connect(registry, 'device-b');

    expect(registry.size).toBe(2);
    expect(registry.isOnline('device-a')).toBe(true);
    expect(online).toHaveLength(2);

    const message = createMessage('inference.cancel', { requestId: crypto.randomUUID() });
    expect(registry.send('device-a', message)).toBe(true);
    expect(a.sent).toHaveLength(1);
    expect(b.sent).toHaveLength(0);
  });

  it('reports a send to an unknown device instead of throwing', () => {
    const { registry } = makeRegistry();
    const message = createMessage('inference.cancel', { requestId: crypto.randomUUID() });
    expect(registry.send('nobody', message)).toBe(false);
  });

  it('lets a reconnecting device replace its own stale socket', () => {
    const { registry, events } = makeRegistry();
    const first = connect(registry, 'device-a');
    const second = connect(registry, 'device-a');

    expect(registry.size).toBe(1);
    expect(first.closed?.code).toBe(4000);
    expect(events).toEqual([{ reason: 'replaced', deviceId: 'device-a' }]);
    expect(registry.get('device-a')?.link).toBe(second);
  });

  it('ignores a late close from a socket that was already replaced', () => {
    const { registry } = makeRegistry();
    const first = connect(registry, 'device-a');
    const second = connect(registry, 'device-a');

    // The old socket's close event arrives after the new one registered.
    registry.unregister('device-a', 'closed', first);

    expect(registry.isOnline('device-a')).toBe(true);
    expect(registry.get('device-a')?.link).toBe(second);
  });

  it('drops devices that stop heartbeating', () => {
    vi.useFakeTimers();
    try {
      const { registry, events } = makeRegistry(30_000);
      const link = connect(registry, 'device-a');

      registry.sweep(Date.now() + 29_000);
      expect(registry.isOnline('device-a')).toBe(true);

      registry.sweep(Date.now() + 31_000);
      expect(registry.isOnline('device-a')).toBe(false);
      expect(events).toEqual([{ reason: 'heartbeat-timeout', deviceId: 'device-a' }]);
      expect(link.closed?.code).toBe(4001);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps a device alive as long as heartbeats keep arriving', () => {
    const { registry } = makeRegistry(30_000);
    connect(registry, 'device-a');

    registry.recordHeartbeat('device-a', 2);
    expect(registry.get('device-a')?.activeRequests).toBe(2);

    registry.sweep(Date.now() + 29_000);
    expect(registry.isOnline('device-a')).toBe(true);
  });

  it('closes every socket on shutdown', () => {
    const { registry, events } = makeRegistry();
    const a = connect(registry, 'device-a');
    const b = connect(registry, 'device-b');

    registry.closeAll();

    expect(registry.size).toBe(0);
    expect(a.closed?.code).toBe(1001);
    expect(b.closed?.code).toBe(1001);
    expect(events.map((e) => e.reason)).toEqual(['shutdown', 'shutdown']);
  });
});
