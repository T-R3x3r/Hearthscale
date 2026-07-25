import { and, eq, gt } from 'drizzle-orm';
import { session } from '@hearthscale/db';
import type { Request } from 'express';
import { getDb } from '../db/client.js';

export const SESSION_COOKIE_NAME = process.env.SESSION_COOKIE_NAME ?? 'better-auth.session_token';

/**
 * Resolve the signed-in user from the request's session cookie.
 *
 * This mirrors `apps/broker/src/auth/session.ts` — deliberately, because the
 * two read the same table through different data layers and neither should
 * depend on the other. The rule they share: Better Auth stores the cookie as
 * `<token>.<signature>`, and the token half is the row key.
 *
 * Note the signature is not verified here either; that lands when Better Auth
 * is wired (`docs/mvp/SHORTCUTS.md` §3.3).
 */
export async function resolveUserId(req: Request): Promise<string | null> {
  const db = getDb();
  if (!db) return null;

  const raw = parseCookies(req.headers.cookie).get(SESSION_COOKIE_NAME);
  const token = raw?.split('.')[0];
  if (!token) return null;

  const [row] = await db
    .select({ userId: session.userId })
    .from(session)
    .where(and(eq(session.token, token), gt(session.expiresAt, new Date())))
    .limit(1);

  return row?.userId ?? null;
}

/** Minimal cookie-header parser — only one cookie is ever read. */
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
