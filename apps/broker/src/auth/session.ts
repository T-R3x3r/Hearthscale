import { constantTimeEqual, makeSignature } from 'better-auth/crypto';
import type { SessionRecord, Store } from '../store/index.js';

/** Minimal cookie-header parser — the broker only ever reads one cookie. */
export function parseCookies(header: string | undefined): Map<string, string> {
  const jar = new Map<string, string>();
  if (!header) return jar;

  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const name = part.slice(0, eq).trim();
    if (!name) continue;
    const value = part.slice(eq + 1).trim();
    try {
      jar.set(name, decodeURIComponent(value));
    } catch {
      jar.set(name, value);
    }
  }
  return jar;
}

/**
 * Better Auth stores the session cookie as `<token>.<signature>`. The token is
 * the row key. Verify the HMAC before touching Postgres, using Better Auth's
 * own implementation so a library upgrade cannot silently change one side.
 */
export async function extractSessionToken(
  cookieValue: string | undefined,
  secret: string,
): Promise<string | null> {
  if (!cookieValue) return null;
  const separator = cookieValue.lastIndexOf('.');
  if (separator < 1) return null;

  const token = cookieValue.slice(0, separator);
  const signature = cookieValue.slice(separator + 1);
  if (!signature) return null;

  const expected = await makeSignature(token, secret);
  return constantTimeEqual(signature, expected) ? token : null;
}

export interface ResolvedSession extends SessionRecord {
  token: string;
}

/**
 * Authenticate a browser connection from its request headers. Returns null for
 * every failure — missing, unknown, and expired sessions are one answer, since
 * the caller's only useful response to any of them is "sign in again".
 */
export async function resolveSession(
  store: Store,
  cookieHeader: string | undefined,
  cookieName: string,
  secret: string,
  now: Date = new Date(),
): Promise<ResolvedSession | null> {
  const cookies = parseCookies(cookieHeader);
  // Better Auth adds this prefix when baseURL is HTTPS. Keep the configured
  // name prefix-free so the same broker image works in local HTTP and prod.
  const cookieValue = cookieName.startsWith('__Secure-')
    ? cookies.get(cookieName)
    : (cookies.get(`__Secure-${cookieName}`) ?? cookies.get(cookieName));
  const token = await extractSessionToken(cookieValue, secret);
  if (!token) return null;

  const session = await store.findSessionByToken(token);
  if (!session) return null;
  if (session.expiresAt.getTime() <= now.getTime()) return null;

  return { ...session, token };
}
