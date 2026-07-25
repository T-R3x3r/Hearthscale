import { beforeEach, describe, expect, it } from 'vitest';
import { PairingService, normalizeCode } from '../src/pairing/service.js';
import { MemoryStore } from '../src/store/index.js';
import { hashToken } from '../src/tokens.js';
import { silentLogger } from './helpers.js';

describe('normalizeCode', () => {
  it('accepts what a human actually types', () => {
    for (const typed of ['7GX-K4P', '7gx-k4p', '7GXK4P', ' 7gx k4p ', '7gx_k4p']) {
      expect(normalizeCode(typed)).toBe('7GX-K4P');
    }
  });
});

describe('PairingService', () => {
  let store: MemoryStore;
  let pairing: PairingService;

  beforeEach(() => {
    store = new MemoryStore();
    pairing = new PairingService({
      store,
      logger: silentLogger(),
      codeTtlMs: 600_000,
      pollIntervalSeconds: 5,
    });
  });

  it('issues a code that polls pending until it is confirmed', async () => {
    const init = await pairing.init();
    expect(init.code).toMatch(/^[A-Z0-9]{3}-[A-Z0-9]{3}$/);
    expect(init.pollIntervalSeconds).toBe(5);

    await expect(pairing.poll(init.code)).resolves.toEqual({ status: 'pending' });

    const confirmed = await pairing.confirm(init.code, 'user-1', 'Studio Mac');
    expect(confirmed.ok).toBe(true);

    const result = await pairing.poll(init.code);
    expect(result.status).toBe('complete');
  });

  it('stores only a hash of the device token', async () => {
    const init = await pairing.init();
    await pairing.confirm(init.code, 'user-1');
    const result = await pairing.poll(init.code);
    if (result.status !== 'complete') throw new Error('expected pairing to complete');

    const device = await store.getDevice(result.deviceId);
    expect(device?.tokenHash).toBe(hashToken(result.deviceToken));
    // The plaintext must not be recoverable from anything persisted.
    expect(JSON.stringify(device)).not.toContain(result.deviceToken);
  });

  it('binds the device to the confirming account and its chosen name', async () => {
    const init = await pairing.init();
    await pairing.confirm(init.code, 'user-42', 'Studio Mac');
    const result = await pairing.poll(init.code);
    if (result.status !== 'complete') throw new Error('expected pairing to complete');

    const device = await store.getDevice(result.deviceId);
    expect(device?.userId).toBe('user-42');
    expect(device?.name).toBe('Studio Mac');
    expect(await store.listDevicesByUser('user-42')).toHaveLength(1);
  });

  it('consumes the code, so a second poll cannot mint a second device', async () => {
    const init = await pairing.init();
    await pairing.confirm(init.code, 'user-1');
    await pairing.poll(init.code);

    await expect(pairing.poll(init.code)).resolves.toEqual({ status: 'expired' });
    expect(await store.listDevicesByUser('user-1')).toHaveLength(1);
  });

  it('refuses to re-point a confirmed code at another account', async () => {
    const init = await pairing.init();
    await pairing.confirm(init.code, 'user-1');

    await expect(pairing.confirm(init.code, 'attacker')).resolves.toEqual({
      ok: false,
      reason: 'already_confirmed',
    });
  });

  it('expires codes after the TTL, on both confirm and poll', async () => {
    const now = new Date('2026-07-25T12:00:00Z');
    const afterTtl = new Date(now.getTime() + 600_001);

    const a = await pairing.init(now);
    await expect(pairing.confirm(a.code, 'user-1', null, afterTtl)).resolves.toEqual({
      ok: false,
      reason: 'expired',
    });

    const b = await pairing.init(now);
    await expect(pairing.poll(b.code, afterTtl)).resolves.toEqual({ status: 'expired' });
  });

  it('reports an unknown code the same as a consumed one', async () => {
    await expect(pairing.poll('AAA-BBB')).resolves.toEqual({ status: 'expired' });
    await expect(pairing.confirm('AAA-BBB', 'user-1')).resolves.toEqual({
      ok: false,
      reason: 'not_found',
    });
  });

  it('matches a code the user typed without its dash', async () => {
    const init = await pairing.init();
    const undashed = init.code.replace('-', '').toLowerCase();

    expect((await pairing.confirm(undashed, 'user-1')).ok).toBe(true);
    expect((await pairing.poll(undashed)).status).toBe('complete');
  });
});
