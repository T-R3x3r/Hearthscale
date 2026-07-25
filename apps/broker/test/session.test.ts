import { describe, expect, it } from 'vitest';
import { extractSessionToken, parseCookies, resolveSession } from '../src/auth/session.js';
import { MemoryStore } from '../src/store/index.js';
import { signedSessionCookie, TEST_AUTH_SECRET } from './helpers.js';

const COOKIE_NAME = 'better-auth.session_token';

describe('parseCookies', () => {
  it('reads one cookie out of a crowded header', () => {
    const jar = parseCookies(`theme=dark; ${COOKIE_NAME}=abc.def; other=1`);
    expect(jar.get(COOKIE_NAME)).toBe('abc.def');
  });

  it('percent-decodes values and tolerates a missing header', () => {
    expect(parseCookies('a=hello%20world').get('a')).toBe('hello world');
    expect(parseCookies(undefined).size).toBe(0);
    expect(parseCookies('junk').size).toBe(0);
  });
});

describe('extractSessionToken', () => {
  it("verifies and returns the token half of Better Auth's signed cookie", async () => {
    const header = await signedSessionCookie('tokenpart');
    const value = parseCookies(header).get(COOKIE_NAME);

    await expect(extractSessionToken(value, TEST_AUTH_SECRET)).resolves.toBe('tokenpart');
  });

  it('rejects unsigned and tampered values', async () => {
    const header = await signedSessionCookie('tokenpart');
    const value = parseCookies(header).get(COOKIE_NAME);

    await expect(extractSessionToken('unsigned', TEST_AUTH_SECRET)).resolves.toBeNull();
    await expect(extractSessionToken('.onlysignature', TEST_AUTH_SECRET)).resolves.toBeNull();
    await expect(extractSessionToken(`${value}x`, TEST_AUTH_SECRET)).resolves.toBeNull();
    await expect(extractSessionToken(undefined, TEST_AUTH_SECRET)).resolves.toBeNull();
  });
});

describe('resolveSession', () => {
  const future = new Date(Date.now() + 60_000);
  const past = new Date(Date.now() - 60_000);

  function storeWith(token: string, expiresAt: Date) {
    const store = new MemoryStore();
    store.seedSession(token, { userId: 'user-1', expiresAt });
    return store;
  }

  it('resolves a live session to its user', async () => {
    const store = storeWith('sess-1', future);
    const session = await resolveSession(
      store,
      await signedSessionCookie('sess-1'),
      COOKIE_NAME,
      TEST_AUTH_SECRET,
    );
    expect(session?.userId).toBe('user-1');
  });

  it('rejects missing, unknown and expired sessions alike', async () => {
    const store = storeWith('sess-1', future);

    expect(await resolveSession(store, undefined, COOKIE_NAME, TEST_AUTH_SECRET)).toBeNull();
    expect(await resolveSession(store, 'theme=dark', COOKIE_NAME, TEST_AUTH_SECRET)).toBeNull();
    expect(
      await resolveSession(store, await signedSessionCookie('nope'), COOKIE_NAME, TEST_AUTH_SECRET),
    ).toBeNull();

    const expired = storeWith('sess-2', past);
    expect(
      await resolveSession(
        expired,
        await signedSessionCookie('sess-2'),
        COOKIE_NAME,
        TEST_AUTH_SECRET,
      ),
    ).toBeNull();
  });

  it('accepts Better Auth’s production __Secure- cookie prefix', async () => {
    const store = storeWith('sess-1', future);
    const header = (await signedSessionCookie('sess-1')).replace(
      COOKIE_NAME,
      `__Secure-${COOKIE_NAME}`,
    );

    const session = await resolveSession(store, header, COOKIE_NAME, TEST_AUTH_SECRET);
    expect(session?.userId).toBe('user-1');
  });
});
