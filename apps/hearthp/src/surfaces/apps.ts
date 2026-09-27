/**
 * The app routes: the catalogue and one record; the enable, disable,
 * revoke and remove acts; the leftovers; the dev-link with its card; an
 * app's environment; the realm's private call into its own backend and
 * its key-value store; and the realm token a window mints for a guest.
 */
import { Hono } from 'hono';
import type { AppEnvironment, PrincipalRef, RealmTokenRequest } from '@hearthscale/contract';
import type { AppCatalogue } from '../apps/catalogue.ts';
import { storeGet, storeSet } from '../apps/channel.ts';
import type { HostSupervisor } from '../apps/hosts.ts';
import type { AuthorityLog } from '../authority/log.ts';
import { Refusal, ownApp, scoped, type Variables } from '../authority/principals.ts';
import type { Attachments } from '../authority/tokens.ts';
import type { Asks } from '../consent/asks.ts';
import type { EnvironmentProvider } from '../env/provider.ts';
import type { Dispatcher, Invocation } from '../harness/dispatch.ts';
import type { EventBus } from '../session/bus.ts';
import { shortId } from '../session/store/ids.ts';

export interface AppRoutesOptions {
  apps: AppCatalogue;
  hosts: HostSupervisor;
  provider: EnvironmentProvider;
  asks: Asks;
  attachments: Attachments;
  authority: AuthorityLog;
  bus: EventBus;
  dispatcher: Dispatcher;
  appDataDir: string;
}

const STORE_KEY = /^[A-Za-z0-9_.:-]{1,128}$/;

export function appRoutes(options: AppRoutesOptions): Hono<{ Variables: Variables }> {
  const { apps, hosts } = options;
  const app = new Hono<{ Variables: Variables }>();

  const recordOr404 = (id: string) => {
    const record = apps.record(id);
    if (!record) throw new Refusal('not-found', `no app "${id}"`);
    return record;
  };
  const words = (e: unknown) => (e instanceof Error ? e.message : String(e));

  app.get('/', scoped('surface', 'realm'), (c) => {
    const caller = c.get('caller');
    const records = apps.records();
    return c.json(
      caller.scope === 'realm' ? records.filter((r) => r.id === caller.realm!.app) : records,
    );
  });

  app.get('/leftover', scoped('surface'), async (c) => c.json(await apps.leftovers()));

  app.delete('/leftover/:id', scoped('surface'), async (c) => {
    try {
      await apps.removeLeftover(c.req.param('id'), c.get('caller').principal);
    } catch (e) {
      throw new Refusal('refused', words(e));
    }
    return c.json({ removed: true });
  });

  // A dev-link is a person's act from the CLI: the first link of a path
  // raises the `app.dev` card, answered on any window or by the command
  // itself; a path linked before links again without one.
  app.post('/dev', scoped('surface'), async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { path?: unknown };
    if (typeof body.path !== 'string' || !body.path.trim())
      throw new Refusal('invalid', 'path is required');
    const by: PrincipalRef = c.get('caller').principal;
    const refusal = await apps.devRefusal(body.path);
    if (refusal) throw new Refusal('refused', refusal);
    if (!apps.devLinked(body.path)) {
      const resolution = await options.asks.askOutside({
        kind: 'app.dev',
        principal: { kind: 'core' },
        chain: [],
        facts: { path: body.path },
        options: [{ id: 'yes', label: 'Link it' }],
      });
      if (!resolution.allow) throw new Refusal('refused', 'the dev-link was not allowed');
    }
    try {
      return c.json(await apps.devLink(body.path, by), 201);
    } catch (e) {
      throw new Refusal('refused', words(e));
    }
  });

  app.get('/:id', scoped('surface', 'realm'), (c) => {
    const id = c.req.param('id');
    ownApp(c.get('caller'), id);
    return c.json(recordOr404(id));
  });

  app.get('/:id/environment', scoped('surface', 'realm'), (c) => {
    const id = c.req.param('id');
    ownApp(c.get('caller'), id);
    const record = recordOr404(id);
    const running = hosts.list().find((h) => h.app === id);
    const answer: AppEnvironment = {
      kind: record.manifest.environment?.kind ?? 'process',
      enforces: options.provider.enforces(),
      mounts: hosts.mountsOf(id),
      network: record.manifest.environment?.network ?? [],
      ...(running && { host: { pid: running.pid, since: running.since } }),
    };
    return c.json(answer);
  });

  app.post('/:id/enable', scoped('surface'), async (c) => {
    const id = c.req.param('id');
    recordOr404(id);
    try {
      return c.json(await apps.enable(id, c.get('caller').principal));
    } catch (e) {
      throw new Refusal('refused', words(e));
    }
  });

  app.post('/:id/disable', scoped('surface'), async (c) => {
    const id = c.req.param('id');
    recordOr404(id);
    return c.json(await apps.disable(id, c.get('caller').principal));
  });

  app.patch('/:id/attach', scoped('surface'), async (c) => {
    const id = c.req.param('id');
    recordOr404(id);
    const body = (await c.req.json().catch(() => ({}))) as { app?: unknown; attached?: unknown };
    if (typeof body.app !== 'string' || typeof body.attached !== 'boolean')
      throw new Refusal('invalid', 'app is an app id and attached is true or false');
    try {
      return c.json(await apps.setAttached(id, body.app, body.attached, c.get('caller').principal));
    } catch (e) {
      throw new Refusal('refused', words(e));
    }
  });

  app.post('/:id/revoke', scoped('surface'), async (c) => {
    const id = c.req.param('id');
    recordOr404(id);
    await apps.revoke(id, c.get('caller').principal);
    return c.json({ revoked: true });
  });

  app.delete('/:id', scoped('surface'), async (c) => {
    const id = c.req.param('id');
    recordOr404(id);
    try {
      await apps.remove(id, c.get('caller').principal);
    } catch (e) {
      throw new Refusal('refused', words(e));
    }
    return c.json({ removed: true });
  });

  // A private call from the app's own realm into its backend, attributed
  // to the realm and never indexed.
  app.post('/:id/invoke', scoped('realm'), async (c) => {
    const id = c.req.param('id');
    ownApp(c.get('caller'), id);
    const body = (await c.req.json().catch(() => ({}))) as { method?: unknown; params?: unknown };
    if (typeof body.method !== 'string' || !body.method)
      throw new Refusal('invalid', 'method is required');
    const principal: PrincipalRef = { kind: 'app', id };
    const invocation: Invocation = {
      id: shortId(),
      under: null,
      app: id,
      caller: id,
      chain: [principal],
      depth: 0,
      origin: 'realm',
      session: null,
      signal: new AbortController().signal,
    };
    try {
      const value = await options.dispatcher.hold(invocation, [principal], (context) =>
        hosts.invoke(id, body.method as string, body.params ?? null, context, invocation.signal),
      );
      return c.json({ value: value ?? null });
    } catch (e) {
      throw new Refusal('refused', words(e));
    }
  });

  app.get('/:id/store/:key', scoped('realm'), async (c) => {
    const id = c.req.param('id');
    ownApp(c.get('caller'), id);
    const key = c.req.param('key');
    if (!STORE_KEY.test(key))
      throw new Refusal('invalid', 'the key is one to 128 plain characters');
    return c.json({ value: await storeGet(`${options.appDataDir}/${id}`, key) });
  });

  app.put('/:id/store/:key', scoped('realm'), async (c) => {
    const id = c.req.param('id');
    ownApp(c.get('caller'), id);
    const key = c.req.param('key');
    if (!STORE_KEY.test(key))
      throw new Refusal('invalid', 'the key is one to 128 plain characters');
    const body = (await c.req.json().catch(() => ({}))) as { value?: unknown };
    await storeSet(`${options.appDataDir}/${id}`, key, body.value ?? null);
    return c.json({ stored: true });
  });

  return app;
}

/** `POST /tokens`: a realm token bound to the calling attachment and to
 *  the guest instance the window named. The app must be runnable, and the
 *  host it belongs to stays up while the token lives. */
export function tokenRoutes(options: AppRoutesOptions): Hono<{ Variables: Variables }> {
  const app = new Hono<{ Variables: Variables }>();
  app.use('*', scoped('surface'));
  app.post('/', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as Partial<RealmTokenRequest>;
    if (typeof body.app !== 'string' || !body.app) throw new Refusal('invalid', 'app is required');
    if (typeof body.instance !== 'string' || !body.instance)
      throw new Refusal('invalid', 'instance is required');
    const refused = options.apps.runnable(body.app);
    if (refused) throw new Refusal('refused', refused);
    const caller = c.get('caller');
    const realm = options.attachments.mintRealm(caller.attachment!.id, body.app, body.instance);
    if (!realm) throw new Refusal('unauthorized', 'the attachment has ended');
    options.hosts.hold(body.app, realm.token);
    await options.authority.append(caller.principal, {
      type: 'token.minted',
      kind: 'realm',
      app: body.app,
    });
    return c.json({ token: realm.token }, 201);
  });
  return app;
}
