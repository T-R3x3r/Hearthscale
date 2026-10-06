/**
 * The capability routes: the index as an app sees it, and a call from a
 * surface with the app as the caller, outside any conversation.
 */
import { Hono } from 'hono';
import type { Capabilities } from '../capabilities/index.ts';
import type { Dispatcher } from '../harness/dispatch.ts';
import { Refusal, scoped, type Variables } from '../authority/principals.ts';

export interface CapabilityRoutesOptions {
  capabilities: Capabilities;
  dispatcher: Dispatcher;
}

export function capabilityRoutes(options: CapabilityRoutesOptions): Hono<{ Variables: Variables }> {
  const { capabilities, dispatcher } = options;
  const app = new Hono<{ Variables: Variables }>();
  app.use('*', scoped('surface'));

  app.get('/', (c) => {
    const asApp = c.req.query('app');
    if (!asApp) throw new Refusal('invalid', 'app is required');
    return c.json(capabilities.entries(asApp));
  });

  app.post('/:app/:name/call', async (c) => {
    const asApp = c.req.param('app');
    const body = (await c.req.json().catch(() => ({}))) as { input?: unknown };
    const input =
      body.input && typeof body.input === 'object' && !Array.isArray(body.input)
        ? (body.input as Record<string, unknown>)
        : {};
    const settled = await dispatcher.callNamed(
      dispatcher.root(asApp, 'surface', new AbortController().signal),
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
