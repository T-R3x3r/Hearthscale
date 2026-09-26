/**
 * The capability routes: the index as the calling app sees it, a search
 * over it, and a call from a surface or a realm with the app as the
 * caller, outside any turn.
 */
import { Hono } from 'hono';
import type { Capabilities } from '../capabilities/index.ts';
import { callCapability, type CallDeps } from '../capabilities/call.ts';
import { Refusal, ownApp, scoped, type Variables } from '../authority/principals.ts';

export interface CapabilityRoutesOptions {
  capabilities: Capabilities;
  calls: CallDeps;
}

export function capabilityRoutes(options: CapabilityRoutesOptions): Hono<{ Variables: Variables }> {
  const { capabilities, calls } = options;
  const app = new Hono<{ Variables: Variables }>();
  app.use('*', scoped('surface', 'realm'));

  app.get('/', (c) => {
    const caller = c.get('caller');
    const asApp = caller.scope === 'realm' ? caller.realm!.app : (c.req.query('app') ?? '');
    const q = c.req.query('q');
    if (q) return c.json({ answer: capabilities.search(asApp, [q]).text });
    return c.json(capabilities.entries(asApp));
  });

  app.post('/:app/:name/call', async (c) => {
    const caller = c.get('caller');
    const asApp = c.req.param('app');
    ownApp(caller, asApp);
    const body = (await c.req.json().catch(() => ({}))) as { input?: unknown };
    const input =
      body.input && typeof body.input === 'object' && !Array.isArray(body.input)
        ? (body.input as Record<string, unknown>)
        : {};
    const outcome = await callCapability(calls, {
      caller: asApp,
      name: c.req.param('name'),
      input,
      chain: [{ kind: 'app', id: asApp }],
      origin: caller.scope === 'realm' ? 'realm' : 'user',
      by: caller.principal,
      signal: new AbortController().signal,
    });
    if (outcome.refusal) throw new Refusal('refused', outcome.refusal);
    return c.json({ content: outcome.content });
  });

  return app;
}
