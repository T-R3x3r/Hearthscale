import { describe, expect, it } from 'vitest';
import { UserQuota } from '../src/relay/quota.js';

describe('UserQuota', () => {
  it('caps concurrent requests per user, and frees slots on release', () => {
    const quota = new UserQuota({ maxConcurrentRequests: 2, maxConnections: 2 });

    expect(quota.tryAcquireRequest('user-1')).toBe(true);
    expect(quota.tryAcquireRequest('user-1')).toBe(true);
    expect(quota.tryAcquireRequest('user-1')).toBe(false);

    quota.releaseRequest('user-1');
    expect(quota.tryAcquireRequest('user-1')).toBe(true);
  });

  it('counts each account separately', () => {
    const quota = new UserQuota({ maxConcurrentRequests: 1, maxConnections: 1 });

    expect(quota.tryAcquireRequest('user-1')).toBe(true);
    // user-1 being at its ceiling must not affect anyone else.
    expect(quota.tryAcquireRequest('user-2')).toBe(true);
    expect(quota.tryAcquireRequest('user-1')).toBe(false);
  });

  it('caps connections independently of requests', () => {
    const quota = new UserQuota({ maxConcurrentRequests: 5, maxConnections: 1 });

    expect(quota.tryAcquireConnection('user-1')).toBe(true);
    expect(quota.tryAcquireConnection('user-1')).toBe(false);
    expect(quota.tryAcquireRequest('user-1')).toBe(true);
  });

  it('does not go negative when released more often than acquired', () => {
    const quota = new UserQuota({ maxConcurrentRequests: 1, maxConnections: 1 });

    quota.releaseRequest('user-1');
    quota.releaseRequest('user-1');
    expect(quota.requestsInFlight('user-1')).toBe(0);
    // A stray release must not hand out a free extra slot.
    expect(quota.tryAcquireRequest('user-1')).toBe(true);
    expect(quota.tryAcquireRequest('user-1')).toBe(false);
  });
});
