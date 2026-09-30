/**
 * The model routes: the merged catalogue with its roles and app cards,
 * this device's library, the role per kind and the card per app and
 * kind, a download, the provider records and their four writes, one
 * streaming completion answered as SSE frames, and the jobs. A realm
 * reads its own app's choices and completes on its own app's card; a
 * surface reaches everything.
 */
import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import {
  MODEL_KINDS,
  ROLE_KINDS,
  type AppEffectiveModel,
  type CompletionRequest,
  type JobInput,
  type JobKind,
  type ModelKind,
  type ModelsAnswer,
  type NewProvider,
  type ProviderPatch,
} from '@hearthscale/contract';
import { Refusal, ownApp, scoped, type Caller, type Variables } from '../authority/principals.ts';
import type { Jobs } from '../models/jobs.ts';
import { send } from '../models/openai.ts';
import { completionOf, type ModelRegistry, type ResolvedCard } from '../models/registry.ts';
import type { AppCatalogue } from '../apps/catalogue.ts';
import { appHolds } from '../apps/channel.ts';
import type { AssetStore } from '../session/assets.ts';
import type { SessionStore } from '../session/store/store.ts';

const ROLES = new Set<string>(ROLE_KINDS);
const KINDS = new Set<string>(MODEL_KINDS);
const JOB_KINDS = new Set<string>(MODEL_KINDS.filter((k) => k !== 'chat'));

export interface ModelRoutesOptions {
  models: ModelRegistry;
  jobs: Jobs;
  store: SessionStore;
  apps: AppCatalogue;
  assets: AssetStore;
}

/** Relays one answer of the Server's plane as it came. */
async function relayed(res: Response) {
  return new Response(res.body, {
    status: res.status,
    headers: { 'content-type': res.headers.get('content-type') ?? 'application/json' },
  });
}

/** A request to this computer's Server; one that does not answer is
 *  refused in words. */
async function fromServer(request: Promise<Response | string>): Promise<Response | string> {
  try {
    return await request;
  } catch {
    throw new Refusal('unavailable', 'the Server on this computer does not answer');
  }
}

export function modelRoutes(options: ModelRoutesOptions): Hono<{ Variables: Variables }> {
  const { models, jobs, store } = options;
  const app = new Hono<{ Variables: Variables }>();

  /** The app a job or a completion runs for: a realm's own app, or the
   *  app a surface names in its body. */
  const appOf = (caller: Caller, stated: unknown): string | null => {
    if (caller.scope === 'realm') return caller.realm.app;
    return typeof stated === 'string' && stated ? stated : null;
  };

  app.get('/', scoped('surface', 'realm'), (c) => {
    const caller = c.get('caller');
    const answer: ModelsAnswer = { ...models.models(), appEffective: {} };
    const own = caller.scope === 'realm' ? caller.realm.app : null;
    for (const record of options.apps.records()) {
      if (record.state !== 'enabled' || (own && record.id !== own)) continue;
      const agent = record.manifest.agent;
      answer.appEffective[record.id] = Object.fromEntries(
        MODEL_KINDS.map((kind) => [
          kind,
          models.appEffective(record.id, kind, agent?.model.kind === kind ? agent : undefined),
        ]),
      ) as Record<ModelKind, AppEffectiveModel>;
    }
    if (own) answer.apps = own in answer.apps ? { [own]: answer.apps[own]! } : {};
    return c.json(answer);
  });

  // This device's library as the Server itself holds it: every row in
  // every state, and the tier this machine's memory earns.
  app.get('/device', scoped('surface'), async (c) => {
    const res = await fromServer(
      send(models.local(), '/control/models', { signal: c.req.raw.signal }),
    );
    return relayed(res as Response);
  });

  // The performance reports of this device's Server: whether it shares
  // them, the one it sends next and every one it sent.
  app.get('/reports', scoped('surface'), async (c) => {
    const res = await fromServer(
      send(models.local(), '/local/reports', { signal: c.req.raw.signal }),
    );
    return relayed(res as Response);
  });

  app.put('/reports/sharing', scoped('surface'), async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { on?: unknown };
    if (typeof body.on !== 'boolean') throw new Refusal('invalid', 'on is true or false');
    const res = await fromServer(
      send(models.local(), '/local/reports/sharing', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ on: body.on }),
      }),
    );
    return relayed(res as Response);
  });

  app.put('/roles/:kind', scoped('surface'), async (c) => {
    const kind = c.req.param('kind');
    if (!ROLES.has(kind)) throw new Refusal('invalid', `no role "${kind}"`);
    const body = (await c.req.json().catch(() => ({}))) as { card?: unknown };
    if (body.card !== null && typeof body.card !== 'string')
      throw new Refusal('invalid', 'card is an id or null');
    const refusal = await models.setRole(kind as ModelKind | 'utility', body.card);
    if (refusal) throw new Refusal('invalid', refusal);
    return c.json(models.models().roles);
  });

  app.put('/apps/:app/:kind', scoped('surface'), async (c) => {
    const kind = c.req.param('kind');
    if (!KINDS.has(kind)) throw new Refusal('invalid', `no kind "${kind}"`);
    const body = (await c.req.json().catch(() => ({}))) as { card?: unknown };
    if (body.card !== null && typeof body.card !== 'string')
      throw new Refusal('invalid', 'card is an id or null');
    const refusal = await models.setAppCard(c.req.param('app'), kind as ModelKind, body.card);
    if (refusal) throw new Refusal('invalid', refusal);
    return c.json(models.models().apps);
  });

  // A download is the person's own act on a surface that holds full
  // authority; progress arrives on the `model.residency` frame.
  app.post('/pull', scoped('surface'), async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { card?: unknown };
    if (typeof body.card !== 'string' || !body.card)
      throw new Refusal('invalid', 'card is required');
    const started = await fromServer(models.pull(body.card));
    if (typeof started === 'string') throw new Refusal('refused', started);
    return relayed(started);
  });

  // The person writes a message: the model the conversation's next turn
  // runs on starts to load, and nothing waits for it. The body names the
  // composer's target, a session or, before a conversation's first
  // message, its app.
  app.post('/warm', scoped('surface', 'realm'), async (c) => {
    const caller = c.get('caller');
    const body = (await c.req.json().catch(() => ({}))) as { session?: unknown; app?: unknown };
    const summary = typeof body.session === 'string' ? store.summary(body.session) : null;
    if (typeof body.session === 'string' && !summary)
      throw new Refusal('not-found', 'no such session');
    const forApp = summary?.app ?? (typeof body.app === 'string' ? body.app : null);
    if (!forApp) throw new Refusal('invalid', 'session, or app, is required');
    ownApp(caller, forApp);
    const agent = options.apps.agentOf(forApp, summary?.agent);
    if (typeof agent === 'string') throw new Refusal('refused', agent);
    const card = models.resolve(forApp, agent.agent, summary?.model ?? null);
    if (typeof card !== 'string') models.warm(card);
    return c.body(null, 202);
  });

  // One completion on the app's chosen chat card or the chat role; a
  // surface may name the card outright.
  app.post('/complete', scoped('surface', 'realm'), async (c) => {
    const caller = c.get('caller');
    const body = (await c.req.json().catch(() => ({}))) as Partial<CompletionRequest> & {
      model?: unknown;
      app?: unknown;
    };
    const request = completionOf(body);
    if (typeof request === 'string') throw new Refusal('invalid', request);
    const forApp = appOf(caller, body.app);
    let card;
    if (caller.scope === 'surface' && typeof body.model === 'string') {
      card = models.usableChat(body.model);
      if (typeof card === 'string')
        throw new Refusal('unavailable', `${body.model} cannot run: ${card}`);
    } else if (forApp) {
      card = models.chatCardFor(forApp);
      if (typeof card === 'string') throw new Refusal('unavailable', card);
    } else {
      const choice = models.choose('chat');
      if (typeof choice === 'string') throw new Refusal('unavailable', choice);
      card = choice.card as ResolvedCard;
    }
    const chosen = card;
    const controller = new AbortController();
    return streamSSE(c, async (stream) => {
      stream.onAbort(() => controller.abort());
      try {
        for await (const delta of models.complete(chosen, request, controller.signal)) {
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

  // ---- Providers ---------------------------------------------------------

  app.get('/providers', scoped('surface'), async (c) => {
    await models.discover();
    return c.json(models.statuses());
  });

  app.post('/providers', scoped('surface'), async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as NewProvider;
    const made = await models.create(body);
    if (typeof made === 'string') throw new Refusal('invalid', made);
    return c.json(made, body.remote ? 202 : 201);
  });

  app.patch('/providers/:id', scoped('surface'), async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as ProviderPatch;
    const edited = await models.update(c.req.param('id'), body);
    if (typeof edited === 'string') throw new Refusal('invalid', edited);
    return c.json(edited);
  });

  app.delete('/providers/:id', scoped('surface'), async (c) => {
    const refusal = await models.remove(c.req.param('id'));
    if (refusal) throw new Refusal('invalid', refusal);
    return c.json({ removed: c.req.param('id') });
  });

  app.post('/providers/:id/check', scoped('surface'), async (c) => {
    const found = await models.check(c.req.param('id'));
    if (!found) throw new Refusal('not-found', `no provider "${c.req.param('id')}"`);
    return c.json(found);
  });

  // ---- Jobs --------------------------------------------------------------

  app.post('/jobs', scoped('surface', 'realm'), async (c) => {
    const caller = c.get('caller');
    const body = (await c.req.json().catch(() => ({}))) as {
      kind?: unknown;
      input?: unknown;
      app?: unknown;
      session?: unknown;
    };
    if (typeof body.kind !== 'string' || !JOB_KINDS.has(body.kind))
      throw new Refusal('invalid', `kind is one of ${[...JOB_KINDS].join(', ')}`);
    if (!body.input || typeof body.input !== 'object')
      throw new Refusal('invalid', 'input is an object');
    const forApp = appOf(caller, body.app);
    if (!forApp) throw new Refusal('invalid', 'app is required');
    // A realm reads only what its app or the app's sessions hold.
    const audio = body.kind === 'transcription' ? (body.input as { audio?: unknown }).audio : null;
    if (
      caller.scope === 'realm' &&
      typeof audio === 'string' &&
      !appHolds(options.assets, store, forApp, audio)
    )
      throw new Refusal('not-found', 'no such asset');
    let session: string | undefined;
    if (typeof body.session === 'string' && body.session) {
      const summary = store.summary(body.session);
      if (!summary) throw new Refusal('not-found', 'no such session');
      ownApp(caller, summary.app);
      session = body.session;
    }
    const card = models.cardFor(forApp, body.kind as ModelKind);
    if (typeof card === 'string') throw new Refusal('unavailable', card);
    const job = jobs.submit(body.kind as JobKind, body.input as JobInput, card, {
      app: forApp,
      ...(session && { session }),
    });
    return c.json(job, 202);
  });

  app.get('/jobs/:id', scoped('surface', 'realm'), (c) => {
    const job = jobs.get(c.req.param('id'));
    if (!job) throw new Refusal('not-found', 'no such job');
    ownApp(c.get('caller'), job.app);
    return c.json(job);
  });

  app.post('/jobs/:id/cancel', scoped('surface', 'realm'), (c) => {
    const job = jobs.get(c.req.param('id'));
    if (!job) throw new Refusal('not-found', 'no such job');
    ownApp(c.get('caller'), job.app);
    return c.json(jobs.cancel(job.id));
  });

  return app;
}
