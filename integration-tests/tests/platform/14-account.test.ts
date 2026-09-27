/**
 * The account link: the local state answered offline, the failures a
 * person sees while the account service cannot be reached, and, against a
 * stand-in service on loopback, the whole flow: a link started with this
 * computer's identity and a PKCE challenge, its approval page, cancel,
 * the poll that proves the link and stores the device token in the
 * keychain, the directory, unlink, a device revoked elsewhere, and links
 * that expire or are refused.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { CLOSED_URL, platformService, startDaemon, type Daemon } from '../../lib/daemon.ts';
import { FakeAccount } from '../../lib/account.ts';
import { chatApp } from '../../lib/fixtures.ts';
import { requireFrom } from '../../lib/repo.ts';
import { ClientError } from '../../../packages/client/src/index.ts';
import {
  PLATFORM_API,
  type AccountState,
  type AuthorityEntry,
} from '../../../packages/contract/src/index.ts';

const keyring = requireFrom('apps/hearthp')('@napi-rs/keyring') as {
  Entry: new (service: string, account: string) => { getPassword(): string | null };
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The daemon's poll waits this long between two reads of the service. */
const POLL_MS = 2_000;

async function until<T>(
  probe: () => Promise<T | undefined> | T | undefined,
  what: () => string,
  ms = 30_000,
): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const value = await probe();
    if (value !== undefined) return value;
    if (Date.now() > end) throw new Error(`timed out after ${ms} ms waiting for ${what()}`);
    await sleep(100);
  }
}

async function refusal(
  call: Promise<unknown>,
  status: number,
  code: string,
  message: string,
): Promise<void> {
  await assert.rejects(call, (e: unknown) => {
    assert.ok(e instanceof ClientError, `a refusal, not ${String(e)}`);
    assert.equal(e.status, status, e.message);
    assert.equal(e.code, code, e.message);
    assert.equal(e.message, message);
    return true;
  });
}

function deviceRecord(daemon: Daemon): { token: string; api: string } | null {
  const stored = new keyring.Entry(platformService(daemon.dataRoot), 'device-token').getPassword();
  return stored ? (JSON.parse(stored) as { token: string; api: string }) : null;
}

async function authorityOf(
  daemon: Daemon,
  type: AuthorityEntry['type'],
): Promise<AuthorityEntry[]> {
  return (await daemon.client.authority(0)).filter((e) => e.type === type);
}

async function logText(daemon: Daemon): Promise<string> {
  const logs = join(daemon.dataRoot, 'logs');
  const names = (await readdir(logs, { recursive: true })).filter((n) => n.endsWith('.log'));
  return (await Promise.all(names.map((n) => readFile(join(logs, n), 'utf8')))).join('');
}

/** Waits until the daemon's log holds a line that matches. */
async function logged(daemon: Daemon, line: RegExp): Promise<void> {
  await until(
    async () => (line.test(await logText(daemon)) ? true : undefined),
    () => `the log line ${line}`,
    10_000,
  );
}

async function settled(daemon: Daemon, what: string): Promise<AccountState> {
  return until(
    async () => {
      const state = await daemon.client.account.state();
      return state.linking === null ? state : undefined;
    },
    () => what,
  );
}

describe('with the account service out of reach', () => {
  let daemon: Daemon;

  before(async () => {
    daemon = await startDaemon();
  });

  after(async () => {
    await daemon?.stop();
  });

  test('the state is local and answers at once', async () => {
    assert.deepEqual(await daemon.client.account.state(), {
      linked: false,
      linking: null,
      origin: CLOSED_URL,
    });
  });

  test('a link fails with the service’s failure, and nothing is in flight after it', async () => {
    const answer = await daemon.raw('POST', '/account/link');
    assert.equal(answer.status, 503);
    assert.deepEqual(answer.body, {
      error: 'unavailable',
      message: 'the account service did not answer: fetch failed',
    });
    assert.deepEqual(await daemon.client.account.state(), {
      linked: false,
      linking: null,
      origin: CLOSED_URL,
    });
    assert.equal(deviceRecord(daemon), null);
  });

  test('cancel, unlink and the directory say this computer is not linked', async () => {
    await refusal(daemon.client.account.cancelLink(), 404, 'not-found', 'no link is in flight');
    await refusal(daemon.client.account.unlink(), 404, 'not-found', 'this computer is not linked');
    await refusal(
      daemon.client.account.directory(),
      401,
      'unauthorized',
      'this computer is not linked',
    );
    assert.equal(
      (await daemon.client.hello()).api,
      PLATFORM_API,
      'the attachment itself is still live',
    );
  });

  test('a page reaches none of the account routes', async () => {
    await chatApp(daemon, 'account-page');
    const token = await daemon.client.tokens.realm('account-page', 'guest-account');
    for (const [method, path] of [
      ['GET', '/account'],
      ['POST', '/account/link'],
      ['DELETE', '/account/link'],
      ['POST', '/account/unlink'],
      ['GET', '/account/directory'],
    ] as const) {
      const answer = await daemon.raw(method, path, undefined, token);
      assert.equal(answer.status, 403, `${method} ${path}`);
      assert.deepEqual(answer.body, {
        error: 'scope',
        message: 'this route is not open to the realm scope',
      });
    }
  });
});

describe('linking against the account service', () => {
  let daemon: Daemon;
  const service = new FakeAccount();

  before(async () => {
    await service.start();
    daemon = await startDaemon({ env: { HEARTHSCALE_API: service.url } });
  });

  after(async () => {
    await daemon?.stop();
    await service.close();
  });

  test('a link starts with this computer’s identity and answers the approval page', async () => {
    assert.deepEqual(await daemon.client.account.state(), {
      linked: false,
      linking: null,
      origin: service.url,
    });
    const answer = await daemon.raw('POST', '/account/link');
    assert.equal(answer.status, 201);
    const link = service.links[0]!;
    const page = `${service.url}/account?returnTo=${encodeURIComponent(`/api/link/${link.linkId}`)}`;
    assert.deepEqual(answer.body, { linking: page });
    assert.match(link.endpointId, /^[0-9a-f]{64}$/);
    assert.equal(link.kind, 'platform');
    assert.equal(link.name, hostname());
    assert.match(link.codeChallenge, /^[0-9a-f]{64}$/);
    assert.equal(
      service.to('POST', '/api/link/start')[0]!.headers['content-type'],
      'application/json',
    );
    assert.deepEqual(await daemon.client.account.state(), {
      linked: false,
      linking: page,
      origin: service.url,
    });
    assert.deepEqual(
      await daemon.client.account.link(),
      { linking: page },
      'a second link joins the first',
    );
    assert.equal(service.to('POST', '/api/link/start').length, 1);
  });

  test('cancelling a link stops its poll', async () => {
    const link = service.links[0]!;
    const answer = await daemon.raw('DELETE', '/account/link');
    assert.equal(answer.status, 200);
    assert.deepEqual(answer.body, { cancelled: true });
    assert.equal((await daemon.client.account.state()).linking, null);
    const polled = link.proofs.length;
    await sleep(POLL_MS * 2 + 500);
    assert.equal(link.proofs.length, polled, 'no poll after the cancel');
    assert.ok(polled <= 1);
    await refusal(daemon.client.account.cancelLink(), 404, 'not-found', 'no link is in flight');
    assert.equal(deviceRecord(daemon), null);
  });

  test('an approved link proves itself, stores the device token and logs the account it joined', async () => {
    service.polls.push('pending', 'linked');
    await daemon.client.account.link();
    const link = service.links[1]!;
    assert.equal(link.endpointId, service.links[0]!.endpointId, 'one identity per computer');
    assert.notEqual(
      link.codeChallenge,
      service.links[0]!.codeChallenge,
      'a fresh verifier per link',
    );
    const state = await until(
      async () => {
        const read = await daemon.client.account.state();
        return read.linked ? read : undefined;
      },
      () => `the link to complete; the service saw ${service.requests.length} requests`,
    );
    assert.deepEqual(state, { linked: true, linking: null, origin: service.url });
    assert.deepEqual(link.proofs, [
      { verifier: true, signature: true },
      { verifier: true, signature: true },
    ]);
    assert.deepEqual(deviceRecord(daemon), { token: service.deviceToken, api: service.url });
    const reads = service.to('GET', '/api/directory/devices');
    assert.equal(reads.length, 1, 'the label is read with the new token');
    assert.equal(reads[0]!.headers.authorization, `Bearer ${service.deviceToken}`);
    const linked = await until(
      async () => {
        const found = await authorityOf(daemon, 'account.linked');
        return found.length > 0 ? found : undefined;
      },
      () => 'the account.linked entry',
    );
    assert.deepEqual(
      linked.map((e) => e.type === 'account.linked' && [e.by, e.api, e.endpointId, e.label]),
      [[{ kind: 'core' }, service.url, link.endpointId, 'Simon on the fake service']],
    );
    const answers = await Promise.all(
      ['/account', '/models/providers'].map((path) => daemon.raw('GET', path)),
    );
    for (const answer of answers) assert.ok(!answer.text.includes(service.deviceToken));
    await logged(daemon, /INFO {2}\[account\] linked to .* as Simon on the fake service/);
  });

  test('the directory lists the account and its devices, and a second link is refused', async () => {
    const directory = await daemon.client.account.directory();
    assert.deepEqual(directory, {
      account: { name: 'Simon on the fake service' },
      devices: service.directory.devices,
    });
    assert.equal(
      service.to('GET', '/api/directory/devices').at(-1)!.headers.authorization,
      `Bearer ${service.deviceToken}`,
    );
    await refusal(daemon.client.account.link(), 409, 'busy', 'this computer is already linked');
    service.directoryStatus = 500;
    try {
      await refusal(
        daemon.client.account.directory(),
        503,
        'unavailable',
        'the account service did not answer',
      );
    } finally {
      service.directoryStatus = null;
    }
    assert.equal((await daemon.client.account.state()).linked, true);
  });

  test('unlink revokes this device at the service before the token is forgotten', async () => {
    service.revokeStatus = 500;
    try {
      await refusal(
        daemon.client.account.unlink(),
        503,
        'unavailable',
        'the account service refused the unlink: HTTP 500',
      );
    } finally {
      service.revokeStatus = null;
    }
    assert.equal(
      (await daemon.client.account.state()).linked,
      true,
      'a failed revoke keeps the link',
    );
    assert.deepEqual(deviceRecord(daemon), { token: service.deviceToken, api: service.url });

    const answer = await daemon.raw('POST', '/account/unlink');
    assert.equal(answer.status, 200);
    assert.deepEqual(answer.body, { unlinked: true });
    const revokes = service.to('DELETE', '/api/directory/device');
    assert.equal(revokes.length, 2);
    assert.equal(revokes.at(-1)!.headers.authorization, `Bearer ${service.deviceToken}`);
    assert.equal(deviceRecord(daemon), null);
    assert.deepEqual(await daemon.client.account.state(), {
      linked: false,
      linking: null,
      origin: service.url,
    });
    const unlinked = await authorityOf(daemon, 'account.unlinked');
    assert.deepEqual(
      unlinked.map((e) => e.type === 'account.unlinked' && [e.by, e.api]),
      [[{ kind: 'core' }, service.url]],
    );
    await refusal(daemon.client.account.unlink(), 404, 'not-found', 'this computer is not linked');
  });

  test('a device revoked from another computer reads as unlinked at its next directory read', async () => {
    service.polls.push('linked');
    await daemon.client.account.link();
    await until(
      async () => ((await daemon.client.account.state()).linked ? true : undefined),
      () => 'the link to complete',
    );
    service.deviceToken = 'device-token-after-revoke';
    await refusal(
      daemon.client.account.directory(),
      401,
      'unauthorized',
      'this computer is not linked',
    );
    assert.equal(deviceRecord(daemon), null, 'a revoked token is forgotten');
    assert.equal((await daemon.client.account.state()).linked, false);
  });

  test('an unlink the service answers 401 is done: the row is already gone there', async () => {
    service.polls.push('linked');
    await daemon.client.account.link();
    await until(
      async () => ((await daemon.client.account.state()).linked ? true : undefined),
      () => 'the link to complete',
    );
    service.revokeStatus = 401;
    try {
      assert.equal((await daemon.raw('POST', '/account/unlink')).status, 200);
    } finally {
      service.revokeStatus = null;
    }
    assert.equal(deviceRecord(daemon), null);
    assert.equal((await daemon.client.account.state()).linked, false);
  });

  test('a link that expires or whose proof is refused ends with nothing linked', async () => {
    service.polls.push({ status: 410 });
    await daemon.client.account.link();
    assert.deepEqual(await settled(daemon, 'the expired link to end'), {
      linked: false,
      linking: null,
      origin: service.url,
    });
    service.polls.push({ status: 403 });
    await daemon.client.account.link();
    assert.deepEqual(await settled(daemon, 'the refused link to end'), {
      linked: false,
      linking: null,
      origin: service.url,
    });
    assert.equal(deviceRecord(daemon), null);
    await logged(daemon, /WARN {2}\[account\] the link expired before it was approved/);
    await logged(daemon, /WARN {2}\[account\] the link proof was refused; start again/);
  });

  test('a start the service refuses answers the service’s own words', async () => {
    service.startFailure = { status: 400, error: 'this endpoint is linked to another account' };
    try {
      await refusal(
        daemon.client.account.link(),
        503,
        'unavailable',
        'the account service did not answer: this endpoint is linked to another account',
      );
    } finally {
      service.startFailure = null;
    }
    assert.equal((await daemon.client.account.state()).linking, null);
  });
});
