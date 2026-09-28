/**
 * The capability routes: the index as the calling app sees it, a search
 * over it, and a call from a surface or a realm with the app as the
 * caller, outside any conversation.
 */
import { Hono } from 'hono';
import type { Capabilities } from '../capabilities/index.ts';
import type { Dispatcher } from '../harness/dispatch.ts';
import { Refusal, ownApp, scoped, type Variables } from '../authority/principals.ts';
import { shortId } from '../session/store/ids.ts';

export interface CapabilityRoutesOptions {
  capabilities: Capabilities;
  dispatcher: Dispatcher;
}

export function capabilityRoutes(options: CapabilityRoutesOptions): Hono<{ Variables: Variables }> {
  const { capabilities, dispatcher } = options;
  const app = new Hono<{ Variables: Variables }>();
  app.use('*', scoped('surface', 'realm'));

  app.get('/', (c) => {
    const caller = c.get('caller');
    const asApp = caller.scope === 'realm' ? caller.realm.app : c.req.query('app');
    if (!asApp) throw new Refusal('invalid', 'app is required');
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
    const settled = await dispatcher.callNamed(
      {
        id: shortId(),
        under: null,
        app: asApp,
        caller: asApp,
        chain: [{ kind: 'app', id: asApp }],
        depth: 0,
        origin: caller.scope === 'realm' ? 'realm' : 'surface',
        session: null,
        signal: new AbortController().signal,
      },
      c.req.param('name'),
      input,
    );
    if (settled.isError) {
      throw new Refusal(
        'refused',
        settled.content.map((part) => (part.kind === 'text' ? part.text : '')).join('\n'),
      );
    }
    return c.json({
      content: settled.content,
      ...(settled.structured && { structured: settled.structured }),
    });
  });

  return app;
}
