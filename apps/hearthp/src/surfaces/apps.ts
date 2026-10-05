/**
 * The app routes: the catalogue and one record; the enable, disable,
 * revoke and remove acts; the leftovers; the dev-link with its card; an
 * app's environment; the services it is signed in to, a sign-out, and a
 * window's half of a sign-in; the realm's private call into its own
 * backend and its key-value store; and the realm token a window mints for
 * a guest.
 */
import { Hono } from 'hono';
import type { AppEnvironment, PrincipalRef, RealmTokenRequest } from '@hearthscale/contract';
import type { AppCatalogue } from '../apps/catalogue.ts';
import { storeDelete, storeGet, storeSet } from '../apps/channel.ts';
import type { HostSupervisor } from '../apps/hosts.ts';
import type { AppLogins } from '../apps/logins.ts';
import type { AppSettings } from '../apps/settings.ts';
import type { ModelRegistry } from '../models/registry.ts';
import type { AuthorityLog } from '../authority/log.ts';
import { Refusal, ownApp, refusing, scoped, type Variables } from '../authority/principals.ts';
import type { Attachments } from '../authority/tokens.ts';
import type { Asks } from '../consent/asks.ts';
import type { EnvironmentProvider } from '../env/provider.ts';
import type { Dispatcher } from '../harness/dispatch.ts';

export interface AppRoutesOptions {
  apps: AppCatalogue;
  hosts: HostSupervisor;
  logins: AppLogins;
  models: ModelRegistry;
  provider: EnvironmentProvider;
  asks: Asks;
  attachments: Attachments;
  authority: AuthorityLog;
  dispatcher: Dispatcher;
  appDataDir: string;
  settings: AppSettings;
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

  app.get('/', scoped('surface', 'realm'), (c) => {
    const caller = c.get('caller');
    const records = apps.records();
    return c.json(
      caller.scope === 'realm' ? records.filter((r) => r.id === caller.realm.app) : records,
    );
  });

  app.get('/leftover', scoped('surface'), async (c) => c.json(await apps.leftovers()));

  /** The window's half of an app's sign-in, once the person pressed Sign
   *  in on its card: the window's loopback address in, the address its
   *  browser opens out; then what the browser brought back. */
  app.post('/login/:loginId/start', scoped('surface'), async (c) => {
    const { redirectUri } = (await c.req.json().catch(() => ({}))) as { redirectUri?: unknown };
    if (typeof redirectUri !== 'string') throw new Refusal('invalid', 'redirectUri is required');
    const authorizationUrl = await options.logins.start(
      c.req.param('loginId'),
      redirectUri,
      c.get('caller').principal,
    );
    return c.json({ authorizationUrl });
  });

  app.post('/login/:loginId/callback', scoped('surface'), async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const field = (name: string) =>
      typeof body[name] === 'string' ? { [name]: body[name] as string } : {};
    await options.logins.finish(c.req.param('loginId'), {
      ...field('code'),
      ...field('state'),
      ...field('iss'),
      ...field('error'),
    });
    return c.json({ signedIn: true });
  });

  /** An absent app's sign-ins end at their services before the rest of
   *  what it left goes, its model choices and settings with it; an
   *  installed app keeps them, and the catalogue refuses its removal
   *  here. */
  app.delete('/leftover/:id', scoped('surface'), async (c) => {
    const id = c.req.param('id');
    const unrevoked = apps.record(id) ? null : await options.logins.forgetAll(id);
    await refusing('refused', () => apps.removeLeftover(id, c.get('caller').principal));
    await options.models.forgetApp(id);
    await options.settings.forget(id);
    return c.json({ removed: true, ...(unrevoked && { unrevoked }) });
  });

  // A dev-link is a person's act from the CLI: the first link of a path
  // raises the `app.dev` card, answered on any window or by the command
  // itself; a path linked before links again without one.
  app.post('/dev', scoped('surface'), async (c) => {
    const { path } = (await c.req.json().catch(() => ({}))) as { path?: unknown };
    if (typeof path !== 'string' || !path.trim()) throw new Refusal('invalid', 'path is required');
    const by: PrincipalRef = c.get('caller').principal;
    const refusal = await apps.devRefusal(path);
    if (refusal) throw new Refusal('refused', refusal);
    if (!apps.devLinked(path)) {
      const resolution = await options.asks.askOutside({
        kind: 'app.dev',
        principal: { kind: 'core' },
        chain: [],
        facts: { path },
        options: [{ id: 'yes', label: 'Link it' }],
      });
      if (!resolution.allow) throw new Refusal('refused', 'the dev-link was not allowed');
    }
    return c.json(await refusing('refused', () => apps.devLink(path, by)), 201);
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

  app.get('/:id/logins', scoped('surface'), (c) => {
    const id = c.req.param('id');
    recordOr404(id);
    return c.json(options.logins.list(id));
  });

  app.post('/:id/logout', scoped('surface'), async (c) => {
    const id = c.req.param('id');
    const record = recordOr404(id);
    const { issuer } = (await c.req.json().catch(() => ({}))) as { issuer?: unknown };
    if (typeof issuer !== 'string') throw new Refusal('invalid', 'issuer is required');
    const unrevoked = await options.logins.logout(
      { app: id, name: record.manifest.name, hosts: hosts.networkOf(id) },
      issuer,
      c.get('caller').principal,
    );
    return c.json({ loggedOut: true, ...(unrevoked && { unrevoked }) });
  });

  app.post('/:id/enable', scoped('surface'), async (c) => {
    const id = c.req.param('id');
    recordOr404(id);
    return c.json(await refusing('refused', () => apps.enable(id, c.get('caller').principal)));
  });

  app.post('/:id/disable', scoped('surface'), async (c) => {
    const id = c.req.param('id');
    recordOr404(id);
    return c.json(await apps.disable(id, c.get('caller').principal));
  });

  app.patch('/:id/attach', scoped('surface'), async (c) => {
    const id = c.req.param('id');
    recordOr404(id);
    const { app: appId, attached } = (await c.req.json().catch(() => ({}))) as {
      app?: unknown;
      attached?: unknown;
    };
    if (typeof appId !== 'string' || typeof attached !== 'boolean')
      throw new Refusal('invalid', 'app is an app id and attached is true or false');
    return c.json(
      await refusing('refused', () =>
        apps.setAttached(id, appId, attached, c.get('caller').principal),
      ),
    );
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
    await refusing('refused', () => apps.remove(id, c.get('caller').principal));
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
    const invocation = options.dispatcher.root(id, 'realm', new AbortController().signal);
    const value = await refusing('refused', () =>
      options.dispatcher.hold(invocation, [principal], (context) =>
        hosts.invoke(id, body.method as string, body.params ?? null, context, invocation.signal),
      ),
    );
    return c.json({ value: value ?? null });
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

  app.delete('/:id/store/:key', scoped('realm'), async (c) => {
    const id = c.req.param('id');
    ownApp(c.get('caller'), id);
    const key = c.req.param('key');
    if (!STORE_KEY.test(key))
      throw new Refusal('invalid', 'the key is one to 128 plain characters');
    await storeDelete(`${options.appDataDir}/${id}`, key);
    return c.json({ deleted: true });
  });

  return app;
}

/** `POST /tokens`: a realm token for one app, bound to the calling
 *  attachment. The app must be runnable, and the host it belongs to stays
 *  up while the token lives. */
export function tokenRoutes(options: AppRoutesOptions): Hono<{ Variables: Variables }> {
  const app = new Hono<{ Variables: Variables }>();
  app.use('*', scoped('surface'));
  app.post('/', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as Partial<RealmTokenRequest>;
    if (typeof body.app !== 'string' || !body.app) throw new Refusal('invalid', 'app is required');
    const refused = options.apps.runnable(body.app);
    if (refused) throw new Refusal('refused', refused);
    const caller = c.get('caller');
    const realm = options.attachments.mintRealm(caller.attachment.id, body.app);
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
