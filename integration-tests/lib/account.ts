/**
 * A stand-in for the account service a daemon links to, served on
 * loopback and named by `HEARTHSCALE_API`. It starts a link, answers the
 * daemon's poll as a test scripts it, checks the PKCE verifier and the
 * signature over the link the way the service does, lets a linked device
 * approve its partner's link with the service's checks, mints one device
 * token per completed link, lists the account's devices to a live token and
 * revokes the caller's device. Every request is kept with its headers and
 * body.
 */
import { createHash, createPublicKey, randomBytes, verify } from 'node:crypto';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface AccountRequest {
  method: string;
  path: string;
  headers: IncomingHttpHeaders;
  body: Record<string, unknown> | null;
}

/** One device of the directory, as the service lists it. */
export interface ServiceDevice {
  endpointId: string;
  kind: 'platform' | 'inference';
  name: string;
  self: boolean;
  partner: string | null;
}

/** A device a completed link added, with its token. */
interface Minted {
  token: string;
  endpointId: string;
  kind: ServiceDevice['kind'];
  name: string;
  partner: Minted | null;
  revoked: boolean;
}

/** What a started link carried, and what the poll proved. */
export interface LinkRecord {
  linkId: string;
  nonce: string;
  endpointId: string;
  kind: string;
  name: string;
  codeChallenge: string;
  /** The endpoint id the link names as the partner that may approve it. */
  partner: string | null;
  /** The device that approved the link through `approve-device`; its next
   *  poll answers linked. */
  approver: Minted | null;
  /** Set when a poll answered linked; every later poll answers 410. */
  completed: boolean;
  /** Set when a poll failed its proof; every later call answers 410. */
  burned: boolean;
  /** Each poll's verdict: the verifier hashed to the challenge and the
   *  signature verified against the endpoint id. */
  proofs: { verifier: boolean; signature: boolean }[];
}

/** One answer to a poll of `/api/link/complete` for a link the browser
 *  approves: one that names no partner. */
export type PollAnswer = { status: number } | 'pending' | 'linked';

/** The DER header of an ed25519 public key, before its 32 bytes. */
const SPKI_HEADER = '302a300506032b6570032100';

export class FakeAccount {
  readonly requests: AccountRequest[] = [];
  readonly links: LinkRecord[] = [];
  /** How the next polls of links that name no partner are answered, in
   *  order; empty answers `pending`. A link that names a partner stays
   *  pending until its partner approves it, as the browser approves none. */
  readonly polls: PollAnswer[] = [];
  /** Set, `/api/link/start` answers this status and error instead. */
  startFailure: { status: number; error: string } | null = null;
  /** Set, the directory read answers this status instead. */
  directoryStatus: number | null = null;
  /** Set, the revoke answers this status instead. */
  revokeStatus: number | null = null;
  readonly account = {
    id: `FakeServiceAccount${'0'.repeat(14)}`,
    name: 'Simon on the fake service',
  };
  /** The account's devices that no link of this stand-in added. */
  readonly others: ServiceDevice[] = [
    {
      endpointId: 'a'.repeat(64),
      kind: 'inference',
      name: 'Workstation',
      self: false,
      partner: null,
    },
  ];
  private readonly minted: Minted[] = [];
  private latest: Minted | null = null;
  private server: Server | null = null;
  private port = 0;

  get url(): string {
    return `http://127.0.0.1:${this.port}`;
  }

  /** The token of the device the last completed link added. Setting it
   *  rotates that device's token, as a re-link from elsewhere does, so the
   *  token the device holds reads nothing. */
  get deviceToken(): string {
    if (!this.latest) throw new Error('no link has completed');
    return this.latest.token;
  }

  set deviceToken(token: string) {
    if (!this.latest) throw new Error('no link has completed');
    this.latest.token = token;
  }

  /** The directory as the device the last completed link added reads it. */
  get directory(): { account: { id: string; name: string }; devices: ServiceDevice[] } {
    if (!this.latest) throw new Error('no link has completed');
    return { account: this.account, devices: this.listing(this.latest) };
  }

  /** The requests to one method and path. */
  to(method: string, path: string): AccountRequest[] {
    return this.requests.filter((r) => r.method === method && r.path === path);
  }

  async start(): Promise<this> {
    this.server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let body: Record<string, unknown> | null = null;
        try {
          body = text ? (JSON.parse(text) as Record<string, unknown>) : null;
        } catch {
          body = null;
        }
        const path = new URL(req.url ?? '/', 'http://x').pathname;
        this.requests.push({ method: req.method ?? 'GET', path, headers: req.headers, body });
        const [status, answer] = this.answer(req.method ?? 'GET', path, req.headers, body);
        res.statusCode = status;
        if (status === 204) {
          res.end();
          return;
        }
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(answer));
      });
    });
    await new Promise<void>((resolve) => this.server!.listen(0, '127.0.0.1', resolve));
    this.port = (this.server.address() as AddressInfo).port;
    return this;
  }

  async close(): Promise<void> {
    const server = this.server;
    this.server = null;
    if (!server) return;
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  /** The live device whose token the request carries. */
  private caller(headers: IncomingHttpHeaders): Minted | null {
    return (
      this.minted.find((d) => !d.revoked && headers.authorization === `Bearer ${d.token}`) ?? null
    );
  }

  /** A device's partner while both are live and each names the other. */
  private partnerOf(device: Minted): Minted | null {
    const partner = device.partner;
    return partner && !partner.revoked && !device.revoked && partner.partner === device
      ? partner
      : null;
  }

  private listing(self: Minted): ServiceDevice[] {
    return [
      ...this.others,
      ...this.minted
        .filter((d) => !d.revoked)
        .map((d) => ({
          endpointId: d.endpointId,
          kind: d.kind,
          name: d.name,
          self: d === self,
          partner: this.partnerOf(d)?.endpointId ?? null,
        })),
    ];
  }

  /** Adds the link's device, or re-links the device of its endpoint with a
   *  fresh token; an approver and the device become partners, and the
   *  approver's partner of the link's kind on another endpoint, which the
   *  device replaces, is revoked. */
  private mint(link: LinkRecord): Minted {
    const replaced = link.approver ? this.partnerOf(link.approver) : null;
    if (replaced && replaced.kind === link.kind && replaced.endpointId !== link.endpointId) {
      replaced.revoked = true;
      replaced.partner = null;
    }
    const fields = {
      token: `device-${randomBytes(8).toString('hex')}`,
      kind: link.kind as ServiceDevice['kind'],
      name: link.name,
      partner: link.approver,
      revoked: false,
    };
    let device = this.minted.find((d) => d.endpointId === link.endpointId);
    if (device) Object.assign(device, fields);
    else {
      device = { endpointId: link.endpointId, ...fields };
      this.minted.push(device);
    }
    if (link.approver) link.approver.partner = device;
    this.latest = device;
    return device;
  }

  private answer(
    method: string,
    path: string,
    headers: IncomingHttpHeaders,
    body: Record<string, unknown> | null,
  ): [number, unknown] {
    if (method === 'POST' && path === '/api/link/start') {
      if (this.startFailure) {
        return [this.startFailure.status, { ok: false, error: this.startFailure.error }];
      }
      const link: LinkRecord = {
        linkId: randomBytes(8).toString('hex'),
        nonce: randomBytes(16).toString('hex'),
        endpointId: String(body?.endpointId),
        kind: String(body?.kind),
        name: String(body?.name),
        codeChallenge: String(body?.codeChallenge),
        partner: typeof body?.partner === 'string' ? body.partner : null,
        approver: null,
        completed: false,
        burned: false,
        proofs: [],
      };
      this.links.push(link);
      return [200, { ok: true, linkId: link.linkId, nonce: link.nonce, expiresInSeconds: 600 }];
    }
    const approval = /^\/api\/link\/([^/]+)\/approve-device$/.exec(path);
    if (method === 'POST' && approval) {
      const caller = this.caller(headers);
      if (!caller) return [401, { ok: false, error: 'Unknown device token' }];
      const link = this.links.find((l) => l.linkId === approval[1]);
      if (!link || link.burned) return [410, { ok: false, state: 'expired' }];
      const partner = this.partnerOf(caller);
      if (
        link.partner !== caller.endpointId ||
        link.kind === caller.kind ||
        typeof body?.signature !== 'string' ||
        !verifies(
          caller.endpointId,
          `hearthscale-approve:${link.linkId}:${link.endpointId}`,
          body.signature,
        ) ||
        (partner !== null && partner.endpointId !== link.endpointId && partner.kind !== link.kind)
      ) {
        return [403, { ok: false, state: 'refused' }];
      }
      if (link.completed) return [409, { ok: false, state: 'linked' }];
      if (link.approver) return [409, { ok: false, state: 'approved' }];
      link.approver = caller;
      return [200, { ok: true, state: 'approved' }];
    }
    if (method === 'POST' && path === '/api/link/complete') {
      const link = this.links.find((l) => l.linkId === body?.linkId);
      if (!link || link.completed || link.burned)
        return [410, { ok: false, error: 'Unknown or expired link' }];
      const proof = proofOf(link, body);
      link.proofs.push(proof);
      const next = link.approver
        ? 'linked'
        : link.partner
          ? 'pending'
          : (this.polls.shift() ?? 'pending');
      if (typeof next === 'object')
        return [next.status, { ok: false, error: `status ${next.status}` }];
      if (next === 'pending') return [200, { ok: true, status: 'pending' }];
      if (!proof.verifier || !proof.signature) {
        link.burned = true;
        return [403, { ok: false, error: 'Proof failed; start again' }];
      }
      if (link.approver?.revoked) {
        link.burned = true;
        return [410, { ok: false, error: 'Unknown or expired link' }];
      }
      link.completed = true;
      return [200, { ok: true, status: 'linked', deviceToken: this.mint(link).token }];
    }
    if (method === 'GET' && path === '/api/directory/devices') {
      if (this.directoryStatus) return [this.directoryStatus, { ok: false, error: 'scripted' }];
      const caller = this.caller(headers);
      if (!caller) return [401, { ok: false, error: 'Unknown device token' }];
      return [200, { ok: true, account: this.account, devices: this.listing(caller) }];
    }
    if (method === 'DELETE' && path === '/api/directory/device') {
      if (this.revokeStatus) return [this.revokeStatus, { ok: false, error: 'scripted' }];
      const caller = this.caller(headers);
      if (!caller) return [401, { ok: false, error: 'Unknown device token' }];
      caller.revoked = true;
      caller.partner = null;
      return [204, null];
    }
    return [404, { ok: false, error: `no route ${method} ${path}` }];
  }
}

/** Whether `signature`, in base64, is the ed25519 signature of `message`
 *  by the key `endpointId` names. */
function verifies(endpointId: string, message: string, signature: string): boolean {
  try {
    const key = createPublicKey({
      key: Buffer.from(SPKI_HEADER + endpointId, 'hex'),
      format: 'der',
      type: 'spki',
    });
    return verify(null, Buffer.from(message), key, Buffer.from(signature, 'base64'));
  } catch {
    return false;
  }
}

/** Whether a poll's verifier and signature prove the link it names. */
function proofOf(
  link: LinkRecord,
  body: Record<string, unknown> | null,
): { verifier: boolean; signature: boolean } {
  const verifier =
    typeof body?.codeVerifier === 'string' &&
    createHash('sha256').update(body.codeVerifier).digest('hex') === link.codeChallenge;
  const signature =
    typeof body?.signature === 'string' &&
    verifies(link.endpointId, `hearthscale-link:${link.linkId}:${link.nonce}`, body.signature);
  return { verifier, signature };
}
