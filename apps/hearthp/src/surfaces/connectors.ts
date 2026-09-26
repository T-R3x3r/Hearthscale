/**
 * The connector routes: the list with each connector's attachments, an
 * install by configuration or from a folder that holds a `connector.json`,
 * the attach, the detach and the switch per app, the tool switches, the
 * connection controls, and the OAuth relay's two halves for the surface
 * that owns the browser.
 */
import { Hono } from 'hono';
import { cp, readFile, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseConnectorManifest, type ConnectorConfig } from '@hearthscale/contract';
import type { AppCatalogue } from '../apps/catalogue.ts';
import { Refusal, scoped, type Variables } from '../authority/principals.ts';
import type { ConnectorSupervisor } from '../connectors/connectors.ts';

export interface ConnectorRoutesOptions {
  connectors: ConnectorSupervisor;
  apps: AppCatalogue;
}

const ID = /^[a-z0-9][a-z0-9-]*$/;

export function connectorRoutes(options: ConnectorRoutesOptions): Hono<{ Variables: Variables }> {
  const { connectors, apps } = options;
  const app = new Hono<{ Variables: Variables }>();
  app.use('*', scoped('surface'));

  const failing = async <T>(step: () => Promise<T>): Promise<T> => {
    try {
      return await step();
    } catch (e) {
      throw new Refusal('invalid', e instanceof Error ? e.message : String(e));
    }
  };
  const known = (id: string) => {
    if (!connectors.has(id)) throw new Refusal('not-found', `no connector ${id}`);
  };

  app.get('/', (c) => c.json(connectors.list()));

  /** An http connector by configuration, with its secrets riding once. */
  app.post('/', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      config?: ConnectorConfig;
      secrets?: Record<string, string>;
    };
    const config = body.config;
    if (
      !config ||
      typeof config !== 'object' ||
      typeof config.id !== 'string' ||
      !ID.test(config.id)
    )
      throw new Refusal('invalid', 'config.id is a lower-case id');
    if (typeof config.name !== 'string' || !config.name.trim())
      throw new Refusal('invalid', 'config.name is the name people see');
    if (config.transport?.kind !== 'http' || typeof config.transport.url !== 'string')
      throw new Refusal(
        'invalid',
        'a connector installed by configuration is an http server by url',
      );
    if (!/^https?:\/\//.test(config.transport.url))
      throw new Refusal('invalid', 'the url is http or https');
    await failing(() =>
      connectors.upsert({ ...config, enabled: true }, c.get('caller').principal, body.secrets),
    );
    return c.json(
      connectors.list().find((x) => x.config.id === config.id),
      201,
    );
  });

  /** A stdio connector from a folder on this machine that holds a
   *  `connector.json`: copied into the connectors folder and run from
   *  there. Its secrets ride once, keyed by the variable names the
   *  `connector.json` declares in `env`. */
  app.post('/folder', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      path?: unknown;
      secrets?: Record<string, string>;
    };
    if (typeof body.path !== 'string' || !body.path.trim())
      throw new Refusal('invalid', 'path is required');
    const source = resolve(body.path);
    const info = await stat(source).catch(() => null);
    if (!info?.isDirectory()) throw new Refusal('invalid', `${source} is not a folder`);
    const manifest = await failing(async () =>
      parseConnectorManifest(JSON.parse(await readFile(join(source, 'connector.json'), 'utf8'))),
    );
    const env = manifest.env ?? [];
    const secrets: Record<string, string> = {};
    for (const [name, value] of Object.entries(body.secrets ?? {})) {
      if (!env.includes(name))
        throw new Refusal(
          'invalid',
          env.length
            ? `${manifest.name} asks for no secret named ${name}; it asks for ${env.join(', ')}`
            : `${manifest.name} asks for no secret`,
        );
      if (typeof value !== 'string') throw new Refusal('invalid', `the secret ${name} is text`);
      secrets[`connector:${manifest.id}/${name}`] = value;
    }
    const config: ConnectorConfig = {
      id: manifest.id,
      name: manifest.name,
      transport: { kind: 'stdio', entry: manifest.entry },
      enabled: true,
      ...(manifest.endpoints && { endpoints: manifest.endpoints }),
      ...(manifest.env && {
        envSecrets: Object.fromEntries(
          manifest.env.map((n) => [n, `connector:${manifest.id}/${n}`]),
        ),
      }),
    };
    const target = connectors.folderOf(manifest.id);
    if (resolve(target) !== source) await cp(source, target, { recursive: true });
    await failing(() => connectors.upsert(config, c.get('caller').principal, secrets));
    return c.json(
      connectors.list().find((x) => x.config.id === manifest.id),
      201,
    );
  });

  app.delete('/:id', async (c) => {
    const id = c.req.param('id');
    known(id);
    await connectors.remove(id, c.get('caller').principal);
    return c.json({ removed: true });
  });

  for (const act of ['attach', 'detach'] as const) {
    app.post(`/:id/${act}`, async (c) => {
      const id = c.req.param('id');
      known(id);
      const body = (await c.req.json().catch(() => ({}))) as { app?: unknown };
      if (typeof body.app !== 'string' || !apps.record(body.app))
        throw new Refusal('invalid', 'app names an installed app');
      await connectors.setAttached(body.app, id, act === 'attach', c.get('caller').principal);
      return c.json({ attached: act === 'attach' });
    });
  }

  /** Switches the connector off for one app it is attached to, or on
   *  again; the attachment stays either way. */
  app.patch('/:id/attach', async (c) => {
    const id = c.req.param('id');
    known(id);
    const body = (await c.req.json().catch(() => ({}))) as { app?: unknown; disabled?: unknown };
    if (typeof body.app !== 'string' || !body.app) throw new Refusal('invalid', 'app is required');
    if (typeof body.disabled !== 'boolean') throw new Refusal('invalid', 'disabled is a boolean');
    if (!(await connectors.setDisabled(body.app, id, body.disabled)))
      throw new Refusal('not-found', `the connector ${id} is not attached to ${body.app}`);
    return c.json({ disabled: body.disabled });
  });

  app.post('/:id/tools/:name', async (c) => {
    const id = c.req.param('id');
    known(id);
    const body = (await c.req.json().catch(() => ({}))) as { on?: unknown };
    if (typeof body.on !== 'boolean') throw new Refusal('invalid', 'on is a boolean');
    if (!(await connectors.setToolOn(id, c.req.param('name'), body.on, c.get('caller').principal)))
      throw new Refusal('not-found', 'the connector serves no such tool');
    return c.json({ on: body.on });
  });

  app.post('/:id/reconnect', async (c) => {
    const id = c.req.param('id');
    known(id);
    await connectors.reconnect(id);
    return c.json({ reconnecting: true });
  });

  app.post('/:id/review', (c) => {
    const id = c.req.param('id');
    known(id);
    connectors.review(id);
    return c.json({ pending: connectors.pending(id).map((t) => t.name) });
  });

  app.post('/:id/disconnect', async (c) => {
    const id = c.req.param('id');
    known(id);
    await connectors.disconnect(id);
    return c.json({ disconnected: true });
  });

  app.post('/:id/logout', async (c) => {
    const id = c.req.param('id');
    known(id);
    await connectors.logout(id, c.get('caller').principal);
    return c.json({ loggedOut: true });
  });

  /** The surface's half of a sign-in: with a loopback redirect address
   *  the daemon answers an address to open; a server that offers the
   *  device grant answers a code instead and finishes on its own. */
  app.post('/:id/login', async (c) => {
    const id = c.req.param('id');
    known(id);
    const body = (await c.req.json().catch(() => ({}))) as { redirectUri?: unknown };
    const redirectUri = typeof body.redirectUri === 'string' ? body.redirectUri : null;
    try {
      return c.json(
        await connectors.oauth.startLogin(
          connectors.configOf(id)!,
          redirectUri,
          c.get('caller').principal,
        ),
      );
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      if (message === 'needs_client_registration') connectors.markNeedsClientRegistration(id);
      throw new Refusal('refused', message);
    }
  });

  app.post('/login/:loginId/callback', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      code?: string;
      state?: string;
      iss?: string;
    };
    const connector = await failing(() =>
      connectors.oauth.finishLogin(c.req.param('loginId'), body),
    );
    return c.json({ connector });
  });

  return app;
}
