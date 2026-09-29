/**
 * The account link: this daemon's half of a device link. The linked
 * identity is the machine's iroh key, and the endpoint id the row names
 * is derived from the same 32 bytes with `node:crypto`, so linking binds
 * no listener. Linking grants nothing: the token it earns lists the
 * account's devices and unlinks this one, and nothing local depends on an
 * account.
 */
import { createHash, createPrivateKey, createPublicKey, randomBytes, sign } from 'node:crypto';
import { hostname } from 'node:os';
import type { AccountDirectory, AccountState } from '@hearthscale/contract';
import type { AuthorityLog } from '../authority/log.ts';
import type { LocalLog } from '../boot/log.ts';
import type { KeychainStore } from '../boot/secrets.ts';

/** The account service this daemon links to, unless `HEARTHSCALE_API`
 *  names a local one. */
const API = process.env.HEARTHSCALE_API ?? 'https://hearthscale.com';

/** The one keychain item: the device token and the origin that minted
 *  it, so a token is never presented to an origin that cannot revoke it. */
const ITEM = 'device-token';

/** The DER header of a PKCS#8 ed25519 private key. The iroh secret is the
 *  32-byte seed that follows it. */
const PKCS8_HEADER = '302e020100300506032b657004220420';

/** The approval window at the api is ten minutes, and the poll spans it. */
const POLL_MS = 2000;
const POLL_TRIES = 300;

const REQUEST_MS = 10_000;

interface DeviceRecord {
  token: string;
  api: string;
}

interface AccountOptions {
  secrets: KeychainStore;
  /** Mints or reads the machine's iroh secret. */
  irohSecret(): string;
  authority: AuthorityLog;
  log: LocalLog;
}

type LinkResult =
  | { ok: true; linking: string }
  | { ok: false; error: 'already-linked' | 'secret-store-unavailable' }
  | { ok: false; error: 'start-failed'; detail: string };

type DirectoryResult =
  { ok: true; directory: AccountDirectory } | { ok: false; error: 'revoked' | 'unreachable' };

type UnlinkResult =
  | { ok: true }
  | { ok: false; error: 'not-linked' }
  | { ok: false; error: 'revoke-failed'; detail: string };

/** One flow in flight. The object identity is what a cancel and a second
 *  `link` compare against, so a cancelled poll never outlives its link. */
interface Flow {
  url: string;
}

export class AccountClient {
  private flow: Flow | null = null;

  constructor(private readonly options: AccountOptions) {}

  /** Local state only: the keychain record and the approval URL in
   *  flight. It never calls the api, so an unlinked machine with no
   *  network answers at once. */
  state(): AccountState {
    const record = this.record();
    return {
      linked: record !== null && record.api === API,
      linking: this.flow?.url ?? null,
      origin: API,
    };
  }

  async link(): Promise<LinkResult> {
    if (this.flow) return { ok: true, linking: this.flow.url };
    const record = this.record();
    if (record && record.api === API) return { ok: false, error: 'already-linked' };
    let secret: string;
    try {
      secret = this.options.irohSecret();
    } catch {
      return { ok: false, error: 'secret-store-unavailable' };
    }
    const verifier = randomBytes(32).toString('hex');
    let started: { linkId: string; nonce: string };
    try {
      const res = await fetch(`${API}/api/link/start`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          endpointId: endpointIdOf(secret),
          kind: 'platform',
          name: hostname(),
          codeChallenge: sha256(verifier),
        }),
        signal: AbortSignal.timeout(REQUEST_MS),
      });
      const body = (await res.json()) as { linkId?: string; nonce?: string; error?: string };
      if (!res.ok || !body.linkId || !body.nonce) {
        return { ok: false, error: 'start-failed', detail: body.error ?? `HTTP ${res.status}` };
      }
      started = { linkId: body.linkId, nonce: body.nonce };
    } catch (e) {
      return {
        ok: false,
        error: 'start-failed',
        detail: e instanceof Error ? e.message : String(e),
      };
    }
    const flow: Flow = {
      url: `${API}/account?returnTo=${encodeURIComponent(`/api/link/${started.linkId}`)}`,
    };
    this.flow = flow;
    void this.poll(flow, API, secret, verifier, started);
    return { ok: true, linking: flow.url };
  }

  /** Cancel: the poll stops and the link id is left to expire on the
   *  api's own clock, because an unapproved id grants nothing. */
  cancel(): boolean {
    if (!this.flow) return false;
    this.flow = null;
    void this.options.log.write('account', 'info', 'the link was cancelled before it was approved');
    return true;
  }

  async directory(): Promise<DirectoryResult> {
    const record = this.record();
    if (!record) return { ok: false, error: 'revoked' };
    return this.read(record);
  }

  /** Revokes the row, then forgets the token. A device can only revoke
   *  itself, so a failure keeps the record: a discarded token would
   *  strand the row on the account with nothing left that could remove it. */
  async unlink(): Promise<UnlinkResult> {
    const record = this.record();
    if (!record) return { ok: false, error: 'not-linked' };
    try {
      const res = await fetch(`${record.api}/api/directory/device`, {
        method: 'DELETE',
        headers: { authorization: `Bearer ${record.token}` },
        signal: AbortSignal.timeout(REQUEST_MS),
      });
      if (!res.ok && res.status !== 401) {
        return { ok: false, error: 'revoke-failed', detail: `HTTP ${res.status}` };
      }
    } catch (e) {
      return {
        ok: false,
        error: 'revoke-failed',
        detail: e instanceof Error ? e.message : String(e),
      };
    }
    this.options.secrets.delete(ITEM);
    await this.options.authority.append(
      { kind: 'core' },
      { type: 'account.unlinked', api: record.api },
    );
    return { ok: true };
  }

  private async read(record: DeviceRecord): Promise<DirectoryResult> {
    let res: Response;
    try {
      res = await fetch(`${record.api}/api/directory/devices`, {
        headers: { authorization: `Bearer ${record.token}` },
        signal: AbortSignal.timeout(REQUEST_MS),
      });
    } catch {
      return { ok: false, error: 'unreachable' };
    }
    // The row was revoked from another device: the credential can never
    // be used again, so the daemon forgets it and reads as unlinked.
    if (res.status === 401) {
      this.options.secrets.delete(ITEM);
      return { ok: false, error: 'revoked' };
    }
    if (!res.ok) return { ok: false, error: 'unreachable' };
    // A portal or a proxy may answer in place of the api, with a page.
    const body = (await res.json().catch(() => null)) as AccountDirectory | null;
    if (!body) return { ok: false, error: 'unreachable' };
    return { ok: true, directory: { account: body.account, devices: body.devices } };
  }

  private async poll(
    flow: Flow,
    api: string,
    secret: string,
    verifier: string,
    started: { linkId: string; nonce: string },
  ): Promise<void> {
    const signature = sign(
      null,
      Buffer.from(`hearthscale-link:${started.linkId}:${started.nonce}`),
      privateKeyOf(secret),
    ).toString('base64');
    const { log } = this.options;
    for (let attempt = 0; attempt < POLL_TRIES; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      if (this.flow !== flow) return;
      let res: Response;
      try {
        res = await fetch(`${api}/api/link/complete`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ linkId: started.linkId, codeVerifier: verifier, signature }),
          signal: AbortSignal.timeout(REQUEST_MS),
        });
      } catch {
        continue;
      }
      // A cancel while the request was in flight ended this flow; a link
      // started after it is another flow's to end.
      if (res.status === 403 || res.status === 410) {
        if (this.flow !== flow) return;
        this.flow = null;
        await log.write(
          'account',
          'warn',
          res.status === 403
            ? 'the link proof was refused; start again'
            : 'the link expired before it was approved',
        );
        return;
      }
      if (!res.ok) continue;
      const body = (await res.json().catch(() => null)) as {
        status?: string;
        deviceToken?: string;
      } | null;
      if (body?.status !== 'linked' || !body.deviceToken) continue;
      const record: DeviceRecord = { token: body.deviceToken, api };
      // An approval that lands after a cancel is kept too: the account
      // holds this device's row, and only its token can remove it. Any
      // flow ends with the stored token, so the state never reads as
      // linked and linking at once.
      this.options.secrets.set(ITEM, JSON.stringify(record));
      this.flow = null;
      // The label is what the person saw, resolved from the read the new
      // token already authorizes; the origin is the most specific true
      // name left when that read fails.
      const listing = await this.read(record);
      const label = listing.ok ? listing.directory.account.name : api;
      await this.options.authority.append(
        { kind: 'core' },
        { type: 'account.linked', api, endpointId: endpointIdOf(secret), label },
      );
      await log.write('account', 'info', `linked to ${api} as ${label}`);
      return;
    }
    if (this.flow === flow) {
      this.flow = null;
      await log.write('account', 'warn', 'the approval was not given in ten minutes');
    }
  }

  private record(): DeviceRecord | null {
    const stored = this.options.secrets.get(ITEM);
    if (!stored) return null;
    try {
      const parsed = JSON.parse(stored) as DeviceRecord;
      return typeof parsed.token === 'string' && typeof parsed.api === 'string' ? parsed : null;
    } catch {
      return null;
    }
  }
}

const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');

function privateKeyOf(secret: string) {
  return createPrivateKey({
    key: Buffer.from(PKCS8_HEADER + secret, 'hex'),
    format: 'der',
    type: 'pkcs8',
  });
}

/** The public half in lowercase hex, which is the endpoint id iroh prints
 *  and the api verifies signatures against. */
function endpointIdOf(secret: string): string {
  const jwk = createPublicKey(privateKeyOf(secret)).export({ format: 'jwk' });
  return Buffer.from(jwk.x as string, 'base64url').toString('hex');
}
