import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';

/** Minimal env that produces a valid config. */
const base = {
  INTERNAL_API_SECRET: 'test-internal-secret-0123456789',
  BETTER_AUTH_SECRET: 'test-better-auth-secret-0123456789abcdef',
};

describe('loadConfig', () => {
  it('refuses to start in production without an origin allowlist', () => {
    expect(() => loadConfig({ ...base, NODE_ENV: 'production' })).toThrow(/ALLOWED_ORIGINS/);
  });

  it('starts in production once an allowlist is given', () => {
    const config = loadConfig({
      ...base,
      NODE_ENV: 'production',
      ALLOWED_ORIGINS: 'https://app.hearthscale.com',
    });
    expect(config.allowedOrigins).toEqual(['https://app.hearthscale.com']);
    expect(config.production).toBe(true);
  });

  it('allows an empty allowlist outside production, for local development', () => {
    const config = loadConfig(base);
    expect(config.allowedOrigins).toEqual([]);
    expect(config.production).toBe(false);
  });

  it('trusts the proxy by default in production and not otherwise', () => {
    expect(loadConfig(base).trustProxy).toBe(false);
    expect(
      loadConfig({ ...base, NODE_ENV: 'production', ALLOWED_ORIGINS: 'https://x.test' }).trustProxy,
    ).toBe(true);
  });

  it('accepts an explicit proxy list, so the hop can be pinned', () => {
    const config = loadConfig({ ...base, TRUST_PROXY: '127.0.0.1, 10.0.0.0/8' });
    expect(config.trustProxy).toEqual(['127.0.0.1', '10.0.0.0/8']);
    expect(loadConfig({ ...base, TRUST_PROXY: 'false' }).trustProxy).toBe(false);
  });

  it('rejects a too-short internal secret rather than starting insecure', () => {
    expect(() => loadConfig({ ...base, INTERNAL_API_SECRET: 'short' })).toThrow(
      /internalApiSecret/,
    );
  });

  it('rejects a missing or too-short Better Auth secret', () => {
    expect(() =>
      loadConfig({
        INTERNAL_API_SECRET: 'test-internal-secret-0123456789',
        BETTER_AUTH_SECRET: 'short',
      }),
    ).toThrow(/betterAuthSecret/);
  });

  it('keeps the protocol-mandated timing defaults', () => {
    const config = loadConfig(base);
    expect(config.heartbeatTimeoutMs).toBe(30_000);
    expect(config.pairingCodeTtlMs).toBe(600_000);
  });
});
