/**
 * A stand-in for the account service a daemon links to, served on
 * loopback and named by `HEARTHSCALE_API`: it starts a link, answers the
 * daemon's poll as a test scripts it, checks the PKCE verifier and the
 * signature over the link the way the service does, lists the account's
 * devices to the device token it minted and revokes that device. Every
 * request is kept with its headers and body.
 */
import { createHash, createPublicKey, randomBytes, verify } from 'node:crypto';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { AccountDirectory } from '../../packages/contract/src/index.ts';

export interface AccountRequest {
  method: string;
  path: string;
  headers: IncomingHttpHeaders;
  body: Record<string, unknown> | null;
}

/** What a started link carried, and what the poll proved. */
export interface LinkRecord {
  linkId: string;
  nonce: string;
  endpointId: string;
  kind: string;
  name: string;
  codeChallenge: string;
  /** Each poll's verdict: the verifier hashed to the challenge and the
   *  signature verified against the endpoint id. */
  proofs: { verifier: boolean; signature: boolean }[];
}

/** One answer to a poll of `/api/link/complete`. */
export type PollAnswer = { status: number } | 'pending' | 'linked';

/** The DER header of an ed25519 public key, before its 32 bytes. */
const SPKI_HEADER = '302a300506032b6570032100';

export class FakeAccount {
  readonly requests: AccountRequest[] = [];
  readonly links: LinkRecord[] = [];
  /** How the next polls are answered, in order; empty answers `pending`. */
  readonly polls: PollAnswer[] = [];
  /** Set, `/api/link/start` answers this status and error instead. */
  startFailure: { status: number; error: string } | null = null;
  /** Set, the directory read answers this status instead. */
  directoryStatus: number | null = null;
  /** Set, the revoke answers this status instead. */
  revokeStatus: number | null = null;
  /** The token a linked poll mints. */
  deviceToken = `device-${randomBytes(8).toString('hex')}`;
  readonly directory: AccountDirectory & { plan: string } = {
    account: { name: 'Simon on the fake service' },
    devices: [
      {
        endpointId: 'a'.repeat(64),
        kind: 'inference',
        name: 'Workstation',
        linkedAt: '2026-09-01T10:00:00.000Z',
      },
    ],
    plan: 'free',
  };
  private server: Server | null = null;
  private port = 0;

  get url(): string {
    return `http://127.0.0.1:${this.port}`;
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

  private authorized(headers: IncomingHttpHeaders): boolean {
    return headers.authorization === `Bearer ${this.deviceToken}`;
  }

  private answer(
    method: string,
    path: string,
    headers: IncomingHttpHeaders,
    body: Record<string, unknown> | null,
  ): [number, unknown] {
    if (method === 'POST' && path === '/api/link/start') {
      if (this.startFailure) return [this.startFailure.status, { error: this.startFailure.error }];
      const link: LinkRecord = {
        linkId: randomBytes(8).toString('hex'),
        nonce: randomBytes(16).toString('hex'),
        endpointId: String(body?.endpointId),
        kind: String(body?.kind),
        name: String(body?.name),
        codeChallenge: String(body?.codeChallenge),
        proofs: [],
      };
      this.links.push(link);
      return [200, { linkId: link.linkId, nonce: link.nonce }];
    }
    if (method === 'POST' && path === '/api/link/complete') {
      const link = this.links.find((l) => l.linkId === body?.linkId);
      if (!link) return [404, { error: 'no such link' }];
      link.proofs.push(proofOf(link, body));
      const next = this.polls.shift() ?? 'pending';
      if (typeof next === 'object') return [next.status, { error: `status ${next.status}` }];
      if (next === 'pending') return [200, { status: 'pending' }];
      return [200, { status: 'linked', deviceToken: this.deviceToken }];
    }
    if (method === 'GET' && path === '/api/directory/devices') {
      if (this.directoryStatus) return [this.directoryStatus, { error: 'scripted' }];
      if (!this.authorized(headers)) return [401, { error: 'unknown token' }];
      return [200, this.directory];
    }
    if (method === 'DELETE' && path === '/api/directory/device') {
      if (this.revokeStatus) return [this.revokeStatus, { error: 'scripted' }];
      if (!this.authorized(headers)) return [401, { error: 'unknown token' }];
      return [200, { revoked: true }];
    }
    return [404, { error: `no route ${method} ${path}` }];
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
  let signature = false;
  try {
    const key = createPublicKey({
      key: Buffer.from(SPKI_HEADER + link.endpointId, 'hex'),
      format: 'der',
      type: 'spki',
    });
    signature =
      typeof body?.signature === 'string' &&
      verify(
        null,
        Buffer.from(`hearthscale-link:${link.linkId}:${link.nonce}`),
        key,
        Buffer.from(body.signature, 'base64'),
      );
  } catch {
    signature = false;
  }
  return { verifier, signature };
}
