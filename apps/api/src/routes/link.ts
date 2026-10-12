import {
  createHash,
  randomBytes,
  timingSafeEqual,
  verify as edVerify,
  createPublicKey,
} from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { linkedDevice, type LinkedDeviceKind } from '@hearthscale/db';
import { getDb } from '../db/client.js';
import { resolveUser } from '../auth/session.js';
import { perMinute } from '../throttle.js';
import { config } from '../config.js';
import { countryOf } from '../telemetry/posthog.js';
import { recordApiEvent } from '../telemetry/outbox.js';

/**
 * Device linking. A device starts a link, a signed-in account with a name
 * approves it on the site's `/link/<id>` page, and the device completes it
 * with its code verifier and ed25519 signature. The page reads and approves
 * the link through `state` and `approve`, whose `state` word names what the
 * page shows: `pending`, `approved`, `expired`, `signed-out` or `refused`.
 */
export const linkRouter: Router = Router();

linkRouter.use('/link', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

const LINK_TTL_MS = 10 * 60 * 1000;
const ENDPOINT_ID = /^[0-9a-f]{64}$/;
const KINDS: readonly LinkedDeviceKind[] = ['platform', 'inference'];

interface PendingLink {
  endpointId: string;
  kind: LinkedDeviceKind;
  name: string;
  codeChallenge: string;
  nonce: string;
  createdAt: number;
  approvedBy: string | null;
}

/** Pending links live in memory: single-use, ten-minute lifetime, one api
 *  process. A restart mid-flow just means the device retries from start. */
const pending = new Map<string, PendingLink>();

function sweep(): void {
  const now = Date.now();
  for (const [id, link] of pending) {
    if (now - link.createdAt > LINK_TTL_MS) pending.delete(id);
  }
}

/** `start` is an unauthenticated write, so it is throttled. */
const throttled = perMinute();

function verifyDeviceSignature(endpointId: string, message: string, signatureB64: string): boolean {
  try {
    const key = createPublicKey({
      key: { kty: 'OKP', crv: 'Ed25519', x: Buffer.from(endpointId, 'hex').toString('base64url') },
      format: 'jwk',
    });
    return edVerify(null, Buffer.from(message), key, Buffer.from(signatureB64, 'base64'));
  } catch {
    return false;
  }
}

const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');

linkRouter.post('/link/start', (req, res) => {
  sweep();
  if (throttled(req.ip ?? 'unknown')) {
    return res.status(429).json({ ok: false, error: 'Too many attempts; wait a minute' });
  }
  const body = req.body as
    { endpointId?: unknown; kind?: unknown; name?: unknown; codeChallenge?: unknown } | undefined;
  const endpointId = typeof body?.endpointId === 'string' ? body.endpointId.toLowerCase() : '';
  const kind = KINDS.find((candidate) => candidate === body?.kind);
  const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 64) : '';
  const codeChallenge = typeof body?.codeChallenge === 'string' ? body.codeChallenge : '';
  if (!ENDPOINT_ID.test(endpointId) || !kind || !name || !/^[0-9a-f]{64}$/.test(codeChallenge)) {
    return res.status(400).json({ ok: false, error: 'Malformed link request' });
  }

  const linkId = randomBytes(16).toString('base64url');
  const nonce = randomBytes(32).toString('base64url');
  pending.set(linkId, {
    endpointId,
    kind,
    name,
    codeChallenge,
    nonce,
    createdAt: Date.now(),
    approvedBy: null,
  });
  return res.json({ ok: true, linkId, nonce, expiresInSeconds: LINK_TTL_MS / 1000 });
});

/** The address the device opens and the sign-in returns to: it leads to
 *  the site's approval page for the link. */
linkRouter.get('/link/:id', (req, res) => {
  res.redirect(`/link/${encodeURIComponent(req.params.id)}`);
});

/** The pending link and the account asking for it. Where there is none,
 *  answers 410 for an unknown or expired link, or 401 for a caller with no
 *  session or no name yet, whom the page sends to the sign-in. */
async function linkFor(id: string, req: Request, res: Response) {
  sweep();
  const link = pending.get(id);
  if (!link) {
    res.status(410).json({ ok: false, state: 'expired' });
    return null;
  }
  const user = await resolveUser(req);
  if (!user?.name.trim()) {
    res.status(401).json({ ok: false, state: 'signed-out' });
    return null;
  }
  return { link, user };
}

/** What the approval page shows: the computer's name and key fingerprint,
 *  and whether the link is approved. */
linkRouter.get('/link/:id/state', async (req, res) => {
  const found = await linkFor(req.params.id, req, res);
  if (!found) return;
  const { endpointId, name, approvedBy } = found.link;
  res.json({
    ok: true,
    state: approvedBy ? 'approved' : 'pending',
    name,
    fingerprint: `${endpointId.slice(0, 8)}…${endpointId.slice(-8)}`,
  });
});

/** The approval. The Origin check refuses a request that another site
 *  makes from the visitor's browser. */
linkRouter.post('/link/:id/approve', async (req, res) => {
  if (!config.trustedOrigins.includes(req.get('origin') ?? '')) {
    return res.status(403).json({ ok: false, state: 'refused' });
  }
  const found = await linkFor(req.params.id, req, res);
  if (!found) return;
  if (found.link.approvedBy) return res.status(409).json({ ok: false, state: 'approved' });
  found.link.approvedBy = found.user.id;
  return res.json({ ok: true, state: 'approved' });
});

linkRouter.post('/link/complete', async (req, res) => {
  sweep();
  const db = getDb();
  if (!db) return res.status(503).json({ ok: false, error: 'Database not configured' });

  const body = req.body as
    { linkId?: unknown; codeVerifier?: unknown; signature?: unknown } | undefined;
  const linkId = typeof body?.linkId === 'string' ? body.linkId : '';
  const codeVerifier = typeof body?.codeVerifier === 'string' ? body.codeVerifier : '';
  const signature = typeof body?.signature === 'string' ? body.signature : '';

  const link = pending.get(linkId);
  if (!link) return res.status(410).json({ ok: false, error: 'Unknown or expired link' });
  if (!link.approvedBy) return res.json({ ok: true, status: 'pending' });

  // Any failed proof burns the link: retrying means starting over.
  const challenge = Buffer.from(sha256(codeVerifier), 'hex');
  const expected = Buffer.from(link.codeChallenge, 'hex');
  const verifierOk = challenge.length === expected.length && timingSafeEqual(challenge, expected);
  const signatureOk = verifyDeviceSignature(
    link.endpointId,
    `hearthscale-link:${linkId}:${link.nonce}`,
    signature,
  );
  if (!verifierOk || !signatureOk) {
    pending.delete(linkId);
    return res.status(403).json({ ok: false, error: 'Proof failed; start again' });
  }
  pending.delete(linkId);

  const deviceToken = randomBytes(32).toString('base64url');
  const device = {
    userId: link.approvedBy,
    kind: link.kind,
    name: link.name,
    tokenHash: sha256(deviceToken),
  };
  // Re-linking rotates the token and moves the device to the approver.
  await db
    .insert(linkedDevice)
    .values({ id: randomBytes(12).toString('base64url'), endpointId: link.endpointId, ...device })
    .onConflictDoUpdate({ target: linkedDevice.endpointId, set: { ...device, revokedAt: null } });
  await recordApiEvent(
    'device_linked',
    link.approvedBy,
    { kind: link.kind },
    countryOf(req.get('cf-ipcountry')),
  );
  return res.json({ ok: true, status: 'linked', deviceToken });
});
