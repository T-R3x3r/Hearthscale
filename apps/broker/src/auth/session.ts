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
 * the row key; the signature only proves the cookie wasn't tampered with in
 * transit, and looking the token up in the sessions table is what actually
 * authenticates it here.
 */
export function extractSessionToken(cookieValue: string | undefined): string | null {
  if (!cookieValue) return null;
  const token = cookieValue.split('.')[0];
  return token && token.length > 0 ? token : null;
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
  now: Date = new Date(),
): Promise<ResolvedSession | null> {
  const token = extractSessionToken(parseCookies(cookieHeader).get(cookieName));
  if (!token) return null;

  const session = await store.findSessionByToken(token);
  if (!session) return null;
  if (session.expiresAt.getTime() <= now.getTime()) return null;

  return { ...session, token };
}
