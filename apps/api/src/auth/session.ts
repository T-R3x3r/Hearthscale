import { fromNodeHeaders } from 'better-auth/node';
import type { Request } from 'express';
import { auth } from './auth.js';

/**
 * Resolve the signed-in user through Better Auth itself.
 *
 * This verifies the signed cookie, checks expiry/revocation in Postgres, and
 * keeps product routes on the exact same session semantics as `/api/auth`.
 */
export async function resolveUser(req: Request) {
  if (!auth) return null;
  const resolved = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
  return resolved?.user ?? null;
}

export async function resolveUserId(req: Request): Promise<string | null> {
  return (await resolveUser(req))?.id ?? null;
}
