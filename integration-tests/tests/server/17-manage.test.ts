/**
 * Managing a Server from another computer. The platform's build reaches the
 * Server over iroh as a Server it added by endpoint id, and relays the
 * Server's management routes as a Server window does. A computer allowed by
 * key manages the Server only once the Server's own computer lets it; a
 * manager can stop a computer managing over iroh but never let one manage;
 * Hearthscale on the Server's own computer, its partner on the account, has
 * no switch; Hearthscale on another computer of the account manages until
 * the Server's own computer stops it, and only that computer lets it manage
 * again, by an id in any form iroh reads; Restart server starts the Server
 * again where it runs. Then a Server with a setup page, which nobody sits
 * at: the page answers only its network and only while nobody manages the
 * Server, a manager lets another computer manage over iroh, the Server
 * keeps its one manager while its account holds no Hearthscale, Hearthscale
 * on its account always manages it, and once nobody can manage it the
 * setup page opens again.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { request } from 'node:http';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { startServer, until, type Server } from '../../lib/server.ts';
import { forgetSecrets, startDaemon, type Daemon, type RawAnswer } from '../../lib/daemon.ts';
import { FakeAccount } from '../../lib/account.ts';

interface SurfaceRow {
  kind: string;
  id: string;
  name?: string;
  manages: boolean;
  switch: 'any' | 'off' | 'account' | 'only' | null;
}

interface Knock {
  endpointId: string;
  approved?: boolean;
}

const LET_MANAGE_HERE = "Only the Server's own computer can let a computer manage it.";
const CANNOT_MANAGE = 'This computer cannot manage this Server.';
const KEPT_ACCOUNT =
  "Hearthscale on the Server's account always manages a Server that has a setup page.";
const KEPT_ONLY = 'A Server that has a setup page keeps one computer that can manage it.';

/** The endpoint id of a new key, which no computer holds. */
const newKey = () =>
  generateKeyPairSync('ed25519')
    .publicKey.export({ format: 'der', type: 'spki' })
    .subarray(-32)
    .toString('hex');

/** An endpoint id in the base32 form iroh also reads. */
function base32(hex: string): string {
  const letters = 'abcdefghijklmnopqrstuvwxyz234567';
  let value = 0;
  let bits = 0;
  let out = '';
  for (const byte of Buffer.from(hex, 'hex')) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += letters[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  return bits > 0 ? out + letters[(value << (5 - bits)) & 31] : out;
}

/** A port nothing listens on now. */
async function freePort(): Promise<number> {
  const listener = createServer();
  await new Promise<void>((resolve) => listener.listen(0, '127.0.0.1', resolve));
  const { port } = listener.address() as { port: number };
  await new Promise<void>((resolve) => listener.close(() => resolve()));
  return port;
}

/** One request to the setup page, under the host name a browser sends. */
function setupPage(
  server: Server,
  method: string,
  path: string,
  options: { host?: string; body?: unknown; type?: string } = {},
): Promise<{ status: number; body: unknown }> {
  const [hostname, port] = server.setup!.split(':') as [string, string];
  const body = options.body === undefined ? undefined : JSON.stringify(options.body);
  return new Promise((resolve, reject) => {
    const req = request(
      {
        hostname,
        port: Number(port),
        method,
        path,
        headers: {
          host: options.host ?? server.setup!,
          ...(body !== undefined && { 'content-type': options.type ?? 'application/json' }),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let parsed: unknown = text;
          try {
            parsed = JSON.parse(text);
          } catch {
            // The guard answers in plain words.
          }
          resolve({ status: res.statusCode ?? 0, body: parsed });
        });
      },
    );
    req.on('error', reject);
    req.end(body);
  });
}

/** A route of the Server, relayed over iroh by the platform as a Server
 *  window asks it. */
const relay = (daemon: Daemon, provider: string, method: string, path: string, body?: unknown) =>
  daemon.raw(method, `/models/servers/${encodeURIComponent(provider)}/manage${path}`, body);

/** The words of a refusal. */
const wordsOf = (answer: RawAnswer) =>
  (answer.body as { error?: { message?: string } } | null)?.error?.message;

/** Polls a relayed route until it answers `status`. */
const relayed = (
  daemon: Daemon,
  provider: string,
  path: string,
  status: number,
  ms = 120_000,
): Promise<RawAnswer> =>
  until(
    async () => {
      const answer = await relay(daemon, provider, 'GET', path);
      return answer.status === status ? answer : undefined;
    },
    () => `${path} relayed to ${provider} to answer ${status}`,
    ms,
  );

const rows = (server: Server) => server.get<SurfaceRow[]>('/local/surfaces');
const rowOf = (list: SurfaceRow[], id: string) => list.find((row) => row.id === id);

/** Whether the platform lists the Server in the rail as one it manages. */
const listed = async (daemon: Daemon, provider: string) =>
  (await daemon.client.models.managed()).some((server) => server.id === provider);

const waitListed = (daemon: Daemon, provider: string, want: boolean) =>
  until(
    async () => ((await listed(daemon, provider)) === want ? true : undefined),
    () => `the platform to ${want ? 'list' : 'drop'} ${provider} as a Server it manages`,
    120_000,
  );

/** Adds the Server by its endpoint id, as Add a computer does, and answers
 *  the provider's id and the endpoint id the platform dials from, read
 *  from the knock its first dial leaves. */
async function addServer(daemon: Daemon, server: Server, label: string) {
  const { endpointId } = await server.get<{ endpointId: string }>('/local/host');
  const before = new Set((await server.get<Knock[]>('/local/knocks')).map((k) => k.endpointId));
  const provider = await daemon.client.providers.create({
    kind: 'hearthd',
    label,
    remote: { endpointId, name: label },
  });
  const knock = await until(
    async () =>
      (await server.get<Knock[]>('/local/knocks')).find(
        (k) => !before.has(k.endpointId) && k.approved === undefined,
      ),
    () => 'the platform to knock on the Server',
    120_000,
  );
  return { provider: provider.id, peer: knock.endpointId, server: endpointId };
}

/** The ids `stopped-managers.json` holds. */
const stoppedIds = async (server: Server) =>
  JSON.parse(
    await readFile(join(server.data, 'stopped-managers.json'), 'utf8').catch(() => '[]'),
  ) as string[];

describe('a Server with a person at its computer', () => {
  const service = new FakeAccount();
  let server: Server;
  let daemon: Daemon;
  let provider = '';
  let peer = '';

  before(async () => {
    await service.start();
    ({ server } = await startServer({
      models: [],
      stage: (s) => {
        s.env = { HEARTHSCALE_API: service.url };
      },
    }));
    daemon = await startDaemon({
      server: true,
      dataRoot: join(server.root, 'Hearthscale', 'platform'),
      env: { HEARTHSCALE_API: service.url, LOCALAPPDATA: server.root },
    });
  });

  after(async () => {
    await daemon?.stop({ keep: true });
    if (daemon) forgetSecrets(daemon.dataRoot);
    await server?.stop();
    await service.close();
  });

  test('a computer allowed by key uses the Server, and manages it only once the Server’s own computer lets it', async () => {
    ({ provider, peer } = await addServer(daemon, server, 'Attic'));
    await server.post(`/local/knocks/${peer}`, { approve: true, manage: false });
    await daemon.client.providers.check(provider);

    const refused = await relayed(daemon, provider, '/local/host', 403);
    assert.equal(wordsOf(refused), CANNOT_MANAGE);
    assert.equal(await listed(daemon, provider), false);
    const row = rowOf(await rows(server), peer)!;
    assert.deepEqual([row.kind, row.manages, row.switch], ['peer', false, 'any']);

    const on = await server.raw('PUT', `/local/grants/${peer}/manage`, { manage: true });
    assert.equal(on.status, 204);
    const host = await relayed(daemon, provider, '/local/host', 200);
    assert.equal(
      (host.body as { endpointId: string }).endpointId,
      (await server.get<{ endpointId: string }>('/local/host')).endpointId,
    );
    await waitListed(daemon, provider, true);
  });

  test('over iroh a manager stops a computer managing, but never lets one manage', async () => {
    const other = newKey();
    await server.post(`/local/knocks/${other}`, { approve: true, manage: false });

    const seen = (await relay(daemon, provider, 'GET', '/local/surfaces')).body as SurfaceRow[];
    assert.equal(rowOf(seen, peer)!.switch, 'off');
    assert.deepEqual([rowOf(seen, other)!.manages, rowOf(seen, other)!.switch], [false, 'off']);

    const on = await relay(daemon, provider, 'PUT', `/local/grants/${other}/manage`, {
      manage: true,
    });
    assert.equal(on.status, 403);
    assert.equal(wordsOf(on), LET_MANAGE_HERE);
    const allowed = await relay(daemon, provider, 'POST', `/local/knocks/${newKey()}`, {
      approve: true,
      manage: true,
    });
    assert.equal(allowed.status, 403);
    assert.equal(wordsOf(allowed), LET_MANAGE_HERE);
    const token = await relay(daemon, provider, 'POST', '/local/hf-token', { token: 'hf_x' });
    assert.equal(token.status, 403, 'the Hugging Face token stays with the Server’s computer');

    assert.equal(
      (await server.raw('PUT', `/local/grants/${other}/manage`, { manage: true })).status,
      204,
    );
    const off = await relay(daemon, provider, 'PUT', `/local/grants/${other}/manage`, {
      manage: false,
    });
    assert.equal(off.status, 204);
    assert.equal(rowOf(await rows(server), other)!.manages, false);

    const self = await relay(daemon, provider, 'PUT', `/local/grants/${peer}/manage`, {
      manage: false,
    });
    assert.equal(self.status, 204);
    assert.equal((await relay(daemon, provider, 'GET', '/local/host')).status, 403);
    await waitListed(daemon, provider, false);
  });

  test('Hearthscale on the Server’s own computer links the Server as its partner, which has no switch', async () => {
    assert.equal((await server.raw('POST', '/local/revoke', { id: peer })).status, 204);
    service.polls.push('linked');
    await daemon.client.account.link();
    await until(
      async () => ((await daemon.client.account.state()).linked ? true : undefined),
      () => 'the platform to link',
      120_000,
    );
    const account = await until(
      async () => {
        const state = await server.get<{ linked: boolean; partner: string | null }>(
          '/local/account',
        );
        return state.linked ? state : undefined;
      },
      () => 'the Server to link as the platform’s partner',
      120_000,
    );
    assert.equal(account.partner, peer);

    await daemon.client.providers.check(provider);
    await relayed(daemon, provider, '/local/host', 200);
    assert.equal(rowOf(await rows(server), peer), undefined, 'the partner has no row');
    const off = await server.raw('PUT', `/local/grants/${peer}/manage`, { manage: false });
    assert.equal(off.status, 400);
  });

  test('Hearthscale on another computer of the account manages until the Server’s own computer stops it, and only that computer lets it manage again', async () => {
    const laptop = await startDaemon({ server: true, env: { HEARTHSCALE_API: service.url } });
    try {
      const added = await addServer(laptop, server, 'Attic');
      service.others.push({
        endpointId: added.peer,
        kind: 'platform',
        name: 'Laptop',
        self: false,
        partner: null,
      });
      await server.get('/local/directory');
      await laptop.client.providers.check(added.provider);
      await relayed(laptop, added.provider, '/local/host', 200);
      await waitListed(laptop, added.provider, true);
      assert.deepEqual(
        [rowOf(await rows(server), added.peer)!.kind, rowOf(await rows(server), added.peer)!.name],
        ['account', 'Laptop'],
      );
      assert.equal(rowOf(await rows(server), added.peer)!.switch, 'any');

      const seen = (await relay(daemon, provider, 'GET', '/local/surfaces')).body as SurfaceRow[];
      assert.equal(rowOf(seen, added.peer)!.switch, 'off');
      const off = await relay(daemon, provider, 'PUT', `/local/grants/${added.peer}/manage`, {
        manage: false,
      });
      assert.equal(off.status, 204);
      assert.deepEqual(await stoppedIds(server), [added.peer]);
      assert.equal(
        wordsOf(await relayed(laptop, added.provider, '/local/host', 403)),
        CANNOT_MANAGE,
      );
      await waitListed(laptop, added.provider, false);

      const on = await relay(daemon, provider, 'PUT', `/local/grants/${added.peer}/manage`, {
        manage: true,
      });
      assert.equal(on.status, 403);
      assert.equal(wordsOf(on), LET_MANAGE_HERE);
      const here = await server.raw('PUT', `/local/grants/${base32(added.peer)}/manage`, {
        manage: true,
      });
      assert.equal(here.status, 204);
      assert.deepEqual(await stoppedIds(server), []);
      await relayed(laptop, added.provider, '/local/host', 200);
      await waitListed(laptop, added.provider, true);
    } finally {
      await laptop.stop();
    }
  });

  test('Restart server starts the Server again where it runs', async () => {
    const before = await server.get<{ startedAt: number }>('/local/host');
    const restart = await relay(daemon, provider, 'POST', '/local/restart');
    assert.equal(restart.status, 204);
    const after = await until(
      async () => {
        const host = await server.get<{ startedAt: number }>('/local/host').catch(() => null);
        return host && host.startedAt !== before.startedAt ? host : undefined;
      },
      () => 'the Server to start again',
      180_000,
    );
    assert.ok(after.startedAt > before.startedAt);
    await relayed(daemon, provider, '/local/host', 200);
  });
});

describe('a Server with a setup page and no account', () => {
  let server: Server;
  let daemon: Daemon;
  let provider = '';
  let peer = '';

  before(async () => {
    const port = await freePort();
    ({ server } = await startServer({
      models: [],
      stage: (s) => {
        s.setup = `127.0.0.1:${port}`;
      },
    }));
    daemon = await startDaemon({ server: true, env: { LOCALAPPDATA: server.root } });
  });

  after(async () => {
    await daemon?.stop();
    await server?.stop();
  });

  test('the setup page answers only its network, and lets a computer in only while nobody manages the Server', async () => {
    const state = await setupPage(server, 'GET', '/setup/state');
    assert.equal(state.status, 200);
    assert.deepEqual(
      [(state.body as { managed: boolean }).managed, (state.body as { asking: Knock[] }).asking],
      [false, []],
    );
    assert.equal(
      (await setupPage(server, 'GET', '/setup/state', { host: 'hearthscale.example.com' })).status,
      403,
    );
    assert.equal(
      (
        await setupPage(server, 'POST', `/setup/requests/${newKey()}`, {
          body: { allow: true },
          type: 'text/plain',
        })
      ).status,
      415,
    );

    ({ provider, peer } = await addServer(daemon, server, 'Basement'));
    await until(
      async () => {
        const asking = (await setupPage(server, 'GET', '/setup/state')).body as {
          asking: Knock[];
        };
        return asking.asking.some((k) => k.endpointId === peer) ? true : undefined;
      },
      () => 'the setup page to list the platform',
      60_000,
    );
    const allow = await setupPage(server, 'POST', `/setup/requests/${peer}`, {
      body: { allow: true },
    });
    assert.equal(allow.status, 204);
    const set = (await setupPage(server, 'GET', '/setup/state')).body as {
      managed: boolean;
      asking: Knock[];
    };
    assert.deepEqual([set.managed, set.asking], [true, []]);
    assert.equal(
      (await setupPage(server, 'POST', `/setup/requests/${newKey()}`, { body: { allow: true } }))
        .status,
      409,
    );
    assert.equal((await setupPage(server, 'POST', '/setup/link', { body: {} })).status, 409);

    await daemon.client.providers.check(provider);
    await relayed(daemon, provider, '/local/host', 200);
  });

  test('the Server keeps its one manager, and any manager lets another computer manage it', async () => {
    let seen = (await relay(daemon, provider, 'GET', '/local/surfaces')).body as SurfaceRow[];
    assert.equal(rowOf(seen, peer)!.switch, 'only');
    for (const answer of [
      await relay(daemon, provider, 'PUT', `/local/grants/${peer}/manage`, { manage: false }),
      await relay(daemon, provider, 'POST', '/local/revoke', { id: peer }),
      await server.raw('PUT', `/local/grants/${peer}/manage`, { manage: false }),
    ]) {
      assert.equal(answer.status, 409);
      assert.equal(wordsOf(answer), KEPT_ONLY);
    }

    const other = newKey();
    await server.post(`/local/knocks/${other}`, { approve: true, manage: false });
    const on = await relay(daemon, provider, 'PUT', `/local/grants/${other}/manage`, {
      manage: true,
    });
    assert.equal(on.status, 204);
    seen = (await relay(daemon, provider, 'GET', '/local/surfaces')).body as SurfaceRow[];
    assert.deepEqual([rowOf(seen, peer)!.switch, rowOf(seen, other)!.switch], ['any', 'any']);
    const allowed = await relay(daemon, provider, 'POST', `/local/knocks/${newKey()}`, {
      approve: true,
      manage: true,
    });
    assert.equal(allowed.status, 200);

    const off = await relay(daemon, provider, 'PUT', `/local/grants/${other}/manage`, {
      manage: false,
    });
    assert.equal(off.status, 204);
  });
});

describe('a Server with a setup page on an account', () => {
  const service = new FakeAccount();
  let server: Server;
  let daemon: Daemon;
  let provider = '';
  let peer = '';

  before(async () => {
    await service.start();
    const port = await freePort();
    ({ server } = await startServer({
      models: [],
      stage: (s) => {
        s.env = { HEARTHSCALE_API: service.url };
        s.setup = `127.0.0.1:${port}`;
      },
    }));
    daemon = await startDaemon({
      server: true,
      env: { HEARTHSCALE_API: service.url, LOCALAPPDATA: server.root },
    });
  });

  after(async () => {
    await daemon?.stop();
    await server?.stop();
    await service.close();
  });

  test('Hearthscale on the account always manages it', async () => {
    ({ provider, peer } = await addServer(daemon, server, 'Garage'));
    service.others.push({
      endpointId: peer,
      kind: 'platform',
      name: 'Laptop',
      self: false,
      partner: null,
    });
    service.polls.push('linked');
    const link = await setupPage(server, 'POST', '/setup/link', { body: {} });
    assert.equal(link.status, 200);
    await until(
      async () =>
        (await server.get<{ linked: boolean }>('/local/account')).linked ? true : undefined,
      () => 'the Server to link',
      120_000,
    );
    await server.get('/local/directory');
    await daemon.client.providers.check(provider);
    await relayed(daemon, provider, '/local/host', 200);
    assert.equal(
      ((await setupPage(server, 'GET', '/setup/state')).body as { managed: boolean }).managed,
      true,
    );

    const seen = (await relay(daemon, provider, 'GET', '/local/surfaces')).body as SurfaceRow[];
    assert.deepEqual(
      [rowOf(seen, peer)!.kind, rowOf(seen, peer)!.manages, rowOf(seen, peer)!.switch],
      ['account', true, 'account'],
    );
    for (const answer of [
      await relay(daemon, provider, 'PUT', `/local/grants/${peer}/manage`, { manage: false }),
      await server.raw('PUT', `/local/grants/${peer}/manage`, { manage: false }),
    ]) {
      assert.equal(answer.status, 409);
      assert.equal(wordsOf(answer), KEPT_ACCOUNT);
    }

    const other = newKey();
    await server.post(`/local/knocks/${other}`, { approve: true, manage: true });
    const off = await relay(daemon, provider, 'PUT', `/local/grants/${other}/manage`, {
      manage: false,
    });
    assert.equal(off.status, 204, 'the account’s Hearthscale manages, so no key manager is kept');
  });

  test('once nobody can manage it, the setup page opens again', async () => {
    assert.equal((await server.raw('POST', '/local/unlink')).status, 204);
    const state = await until(
      async () => {
        const answer = (await setupPage(server, 'GET', '/setup/state')).body as {
          managed: boolean;
        };
        return answer.managed ? undefined : answer;
      },
      () => 'the setup page to open again',
      60_000,
    );
    assert.equal(state.managed, false);
  });
});
