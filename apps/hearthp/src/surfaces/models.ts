/**
 * The model routes: the merged catalogue with its roles, the role per
 * kind, and one streaming completion for a surface on the chat role's
 * card, answered as SSE frames of completion deltas.
 */
import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { MODEL_KINDS, type CompletionRequest, type ModelKind } from '@hearthscale/contract';
import { Refusal, scoped, type Variables } from '../authority/principals.ts';
import type { ModelRegistry } from '../models/registry.ts';

const ROLE_KINDS = new Set<string>([...MODEL_KINDS, 'utility']);

export function modelRoutes(models: ModelRegistry): Hono<{ Variables: Variables }> {
  const app = new Hono<{ Variables: Variables }>();
  app.use('*', scoped('surface'));

  app.get('/', (c) => c.json(models.models()));

  app.put('/roles/:kind', async (c) => {
    const kind = c.req.param('kind');
    if (!ROLE_KINDS.has(kind)) throw new Refusal('invalid', `no role "${kind}"`);
    const body = (await c.req.json().catch(() => ({}))) as { card?: unknown };
    if (body.card !== null && typeof body.card !== 'string')
      throw new Refusal('invalid', 'card is an id or null');
    const refusal = await models.setRole(kind as ModelKind | 'utility', body.card);
    if (refusal) throw new Refusal('invalid', refusal);
    return c.json(models.models().roles);
  });

  app.post('/complete', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as Partial<CompletionRequest> & {
      model?: unknown;
    };
    if (!Array.isArray(body.messages) || body.messages.length === 0)
      throw new Refusal('invalid', 'messages is required');
    const chosen = typeof body.model === 'string' ? body.model : models.models().roles.chat;
    if (!chosen)
      throw new Refusal(
        'unavailable',
        'no chat role is set; run `hearthscale model role chat <card>`',
      );
    const card = models.usable(chosen);
    if (typeof card === 'string') throw new Refusal('unavailable', `${chosen} cannot run: ${card}`);
    const request: CompletionRequest = {
      messages: body.messages,
      ...(body.tools && { tools: body.tools }),
      ...(body.sampling && { sampling: body.sampling }),
      ...(body.reasoning && { reasoning: body.reasoning }),
    };
    const controller = new AbortController();
    return streamSSE(c, async (stream) => {
      stream.onAbort(() => controller.abort());
      try {
        for await (const delta of models.complete(card, request, controller.signal)) {
          await stream.writeSSE({ data: JSON.stringify(delta) });
        }
      } catch (e) {
        await stream.writeSSE({
          data: JSON.stringify({
            done: true,
            stop: 'error',
            error: e instanceof Error ? e.message : String(e),
          }),
        });
      }
    });
  });

  return app;
}
