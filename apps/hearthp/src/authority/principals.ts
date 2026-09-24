/**
 * Principals and scopes on the HTTP channel. The principal comes from the
 * token the request carries, never from its body; a route declares the
 * scopes that may call it, and the middleware refuses before any handler
 * runs: `unauthorized` for no token or an ended one, `scope` for a caller
 * whose scope the route is not open to.
 */
import type { Context, MiddlewareHandler } from 'hono';
import type { ErrorBody, ErrorCode, PrincipalRef, SurfaceAttachment } from '@hearthscale/contract';
import type { Attachments } from './tokens.ts';

export type Scope = 'surface' | 'realm' | 'view' | 'app';

export interface Caller {
  principal: PrincipalRef;
  scope: Scope;
  /** The attachment behind a surface principal. */
  attachment?: SurfaceAttachment;
}

export type Variables = { caller: Caller };

/** One error body, the same shape on every route. */
export function refuse(
  c: Context,
  code: ErrorCode,
  message: string,
  status: 400 | 401 | 403 | 404 | 409 | 503,
) {
  return c.json({ error: code, message } satisfies ErrorBody, status);
}

const STATUS: Record<ErrorCode, 400 | 401 | 403 | 404 | 409 | 503> = {
  unauthorized: 401,
  scope: 403,
  'not-found': 404,
  invalid: 400,
  busy: 409,
  unavailable: 503,
  refused: 403,
  'storage.full': 409,
  'stale-leaf': 409,
  'turn-running': 409,
  'call.settled': 409,
  'terminal.bound': 409,
  'schema.changed': 409,
  'capability.denied': 403,
};

/** A refusal thrown from inside a handler, turned into the one error
 *  shape by the router's error handler. */
export class Refusal extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'Refusal';
  }
}

export function refusalResponse(c: Context, refusal: Refusal) {
  return refuse(c, refusal.code, refusal.message, STATUS[refusal.code]);
}

/** The bearer token of a request, or null. */
export function bearerOf(c: Context): string | null {
  const header = c.req.header('authorization');
  if (!header?.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

/**
 * Derives the caller from the token. A route the middleware does not
 * cover answers before any token; the rest need a live attachment, and a
 * refused token is one log line naming the attachment it belonged to.
 */
export function authenticate(
  attachments: Attachments,
  onRefused: (token: string) => void,
): MiddlewareHandler<{ Variables: Variables }> {
  return async (c, next) => {
    const token = bearerOf(c);
    const attachment = token ? attachments.resolve(token) : null;
    if (!token || !attachment) {
      if (token) onRefused(token);
      return refuse(c, 'unauthorized', 'no live attachment holds this token', 401);
    }
    c.set('caller', {
      principal: { kind: 'surface', id: attachment.id },
      scope: 'surface',
      attachment,
    });
    return next();
  };
}

/** Narrows a route to the scopes that may call it. */
export function scoped(...scopes: Scope[]): MiddlewareHandler<{ Variables: Variables }> {
  return async (c, next) => {
    const caller = c.get('caller');
    if (!scopes.includes(caller.scope)) {
      return refuse(c, 'scope', `this route is not open to the ${caller.scope} scope`, 403);
    }
    return next();
  };
}
