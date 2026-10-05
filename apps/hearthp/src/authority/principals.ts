/**
 * Principals and scopes on the HTTP channel. The principal comes from the
 * token the request carries, never from its body; a route declares the
 * scopes that may call it, and the middleware refuses before any handler
 * runs: `unauthorized` for no token or an ended one, `scope` for a caller
 * whose scope the route is not open to. A realm token names its app: a
 * realm-scoped route serves that app and refuses every other.
 */
import type { Context, MiddlewareHandler } from 'hono';
import type {
  ErrorBody,
  ErrorCode,
  Origin,
  PrincipalRef,
  SurfaceAttachment,
} from '@hearthscale/contract';
import type { Attachments } from './tokens.ts';

export type Scope = 'surface' | 'realm';

/** Who calls: a surface through its attachment, or a realm inside the
 *  window whose attachment holds its token, or a view that window hosts,
 *  which acts as its app's realm. */
export type Caller =
  | { scope: 'surface'; principal: PrincipalRef; attachment: SurfaceAttachment }
  | {
      scope: 'realm';
      principal: PrincipalRef;
      attachment: SurfaceAttachment;
      /** The app the realm token or the view names, and the view's
       *  instance when a view calls. */
      realm: { app: string; view?: string };
    };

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

/** Runs one step; any error it throws becomes a refusal with the code and
 *  the error's words. */
export async function refusing<T>(code: ErrorCode, step: () => T | Promise<T>): Promise<T> {
  try {
    return await step();
  } catch (e) {
    throw new Refusal(code, e instanceof Error ? e.message : String(e));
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
 * cover answers before any token; the rest need a live attachment or a
 * realm of one, and a refused token is one log line.
 */
export function authenticate(
  attachments: Attachments,
  onRefused: (token: string) => void,
): MiddlewareHandler<{ Variables: Variables }> {
  return async (c, next) => {
    const token = bearerOf(c);
    const resolved = token ? attachments.resolve(token) : null;
    if (!token || !resolved) {
      if (token) onRefused(token);
      return refuse(c, 'unauthorized', 'no live attachment holds this token', 401);
    }
    if (resolved.kind === 'realm') {
      c.set('caller', {
        principal: { kind: 'app', id: resolved.realm.app },
        scope: 'realm',
        attachment: resolved.attachment,
        realm: { app: resolved.realm.app },
      });
    } else {
      c.set('caller', {
        principal: { kind: 'surface', id: resolved.attachment.id },
        scope: 'surface',
        attachment: resolved.attachment,
      });
    }
    return next();
  };
}

/** Narrows a route to the scopes that may call it; the handlers after it
 *  see a caller of those scopes. */
export function scoped<S extends Scope>(
  ...scopes: S[]
): MiddlewareHandler<{ Variables: { caller: Extract<Caller, { scope: S }> } }> {
  return async (c, next) => {
    const caller: Caller = c.get('caller');
    if (!scopes.some((scope) => scope === caller.scope)) {
      return refuse(c, 'scope', `this route is not open to the ${caller.scope} scope`, 403);
    }
    return next();
  };
}

/** Narrows a route to a surface and a view, which acts as its app's
 *  realm; a realm's own page is refused as `scoped('surface')` refuses
 *  it. */
export function surfaceOrView(): MiddlewareHandler<{ Variables: Variables }> {
  return async (c, next) => {
    const caller = c.get('caller');
    if (caller.scope === 'realm' && caller.realm.view === undefined) {
      return refuse(c, 'scope', 'this route is not open to the realm scope', 403);
    }
    return next();
  };
}

/** A realm reaches its own app only; a surface reaches every app. */
export function ownApp(caller: Caller, app: string): void {
  if (caller.scope === 'realm' && caller.realm.app !== app) {
    throw new Refusal('scope', 'a realm reaches its own app only');
  }
}

/** Where an act a caller writes into a session came from: the person on
 *  a surface, an app's realm, or an app's view. */
export function originOf(caller: Caller): Extract<Origin, 'user' | 'realm' | 'view'> {
  if (caller.scope === 'surface') return 'user';
  return caller.realm.view === undefined ? 'realm' : 'view';
}
