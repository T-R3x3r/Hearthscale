import {
  createHash,
  randomBytes,
  timingSafeEqual,
  verify as edVerify,
  createPublicKey,
} from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { and, eq, ne, sql } from 'drizzle-orm';
import { linkedDevice, liveLink, type LinkedDeviceKind } from '@hearthscale/db';
import { getDb } from '../db/client.js';
import { resolveDevice } from '../auth/device.js';
import { resolveUser } from '../auth/session.js';
import { perMinute } from '../throttle.js';
import { config } from '../config.js';
import { countryOf } from '../telemetry/posthog.js';
import { recordApiEvent } from '../telemetry/outbox.js';

/**
 * Device linking. A device starts a link, the link is approved, and the
 * device completes it with its code verifier and ed25519 signature. One of
 * two approves it: a signed-in account with a name, on the site's
 * `/link/<id>` page, or the link's partner through `approve-device`: the
 * program of the other kind on the same computer, already linked, which the
 * link names at its start and which signs the approval with its own key.
 * A link approved by its partner joins the partner's account and makes the
 * two rows partners. The page reads and approves the link through `state`
 * and `approve`; their `state` word, which `approve-device` answers too,
 * names what the page shows: `pending`, `approved`, `linked`, `expired`,
 * `signed-out` or `refused`.
 */
export const linkRouter: Router = Router();

linkRouter.use('/link', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

const LINK_TTL_MS = 10 * 60 * 1000;
const ENDPOINT_ID = /^[0-9a-f]{64}$/;
const KINDS: readonly LinkedDeviceKind[] = ['platform', 'inference'];

interface Link {
  endpointId: string;
  kind: LinkedDeviceKind;
  name: string;
  codeChallenge: string;
  nonce: string;
  /** The endpoint id of the program that may approve the link through
   *  `approve-device`; null for a link only the page approves. */
  partner: string | null;
  createdAt: number;
  approvedBy: string | null;
  /** The row id of the device that approved the link, which becomes the
   *  new row's partner; null for an approval on the page. */
  approver: string | null;
  /** Set when the device completes the link; no call changes it after. */
  linked: boolean;
}

/** Links live in memory, in one api process, for ten minutes from their
 *  start: pending, approved, then linked, which the approval page still
 *  reads. A restart mid-flow just means the device retries from start. */
const links = new Map<string, Link>();

function sweep(): void {
  const now = Date.now();
  for (const [id, link] of links) {
    if (now - link.createdAt > LINK_TTL_MS) links.delete(id);
  }
}

/** `start` is an unauthenticated write, so it is throttled per address.
 *  `approve-device` is throttled per device once its token resolves, and
 *  per address while it does not. */
const throttled = perMinute();
const throttledApproval = perMinute();
const throttledUnknownToken = perMinute();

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
    | {
        endpointId?: unknown;
        kind?: unknown;
        name?: unknown;
        codeChallenge?: unknown;
        partner?: unknown;
      }
    | undefined;
  const endpointId = typeof body?.endpointId === 'string' ? body.endpointId.toLowerCase() : '';
  const kind = KINDS.find((candidate) => candidate === body?.kind);
  const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 64) : '';
  const codeChallenge = typeof body?.codeChallenge === 'string' ? body.codeChallenge : '';
  const partner = typeof body?.partner === 'string' ? body.partner.toLowerCase() : null;
  if (
    !ENDPOINT_ID.test(endpointId) ||
    !kind ||
    !name ||
    !/^[0-9a-f]{64}$/.test(codeChallenge) ||
    (body?.partner != null &&
      (partner === null || !ENDPOINT_ID.test(partner) || partner === endpointId))
  ) {
    return res.status(400).json({ ok: false, error: 'Malformed link request' });
  }

  const linkId = randomBytes(16).toString('base64url');
  const nonce = randomBytes(32).toString('base64url');
  links.set(linkId, {
    endpointId,
    kind,
    name,
    codeChallenge,
    nonce,
    partner,
    createdAt: Date.now(),
    approvedBy: null,
    approver: null,
    linked: false,
  });
  return res.json({ ok: true, linkId, nonce, expiresInSeconds: LINK_TTL_MS / 1000 });
});

/** The address the device opens and the sign-in returns to: it leads to
 *  the site's approval page for the link. */
linkRouter.get('/link/:id', (req, res) => {
  res.redirect(`/link/${encodeURIComponent(req.params.id)}`);
});

/** The link and the account asking for it. Where there is none, answers
 *  410 for an unknown or expired link, 403 for a link only its partner
 *  approves, or 401 for a caller with no session or no name yet, whom the
 *  page sends to the sign-in. */
async function linkFor(id: string, req: Request, res: Response) {
  sweep();
  const link = links.get(id);
  if (!link) {
    res.status(410).json({ ok: false, state: 'expired' });
    return null;
  }
  if (link.partner) {
    res.status(403).json({ ok: false, state: 'refused' });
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
 *  and whether the link is approved or linked. A link another account
 *  approved reads as refused, with nothing of the computer. */
linkRouter.get('/link/:id/state', async (req, res) => {
  const found = await linkFor(req.params.id, req, res);
  if (!found) return;
  const { endpointId, name, approvedBy, linked } = found.link;
  if (approvedBy && approvedBy !== found.user.id) {
    return res.status(403).json({ ok: false, state: 'refused' });
  }
  return res.json({
    ok: true,
    state: linked ? 'linked' : approvedBy ? 'approved' : 'pending',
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
  if (found.link.linked) return res.status(409).json({ ok: false, state: 'linked' });
  if (found.link.approvedBy) return res.status(409).json({ ok: false, state: 'approved' });
  found.link.approvedBy = found.user.id;
  return res.json({ ok: true, state: 'approved' });
});

/**
 * The approval by the link's partner, for its own account. The caller
 * proves its key with an ed25519 signature over
 * `hearthscale-approve:<id>:<the link's endpoint id>`, which names the
 * device it lets in, besides its device token, and is refused unless the
 * link names it as partner, its kind differs from the link's, and any live
 * partner it has is the link's own endpoint or of the link's kind. A
 * partner of the link's kind on another endpoint is the program the link
 * replaces, as a Server set up again with a new key: completing the link
 * revokes it. A device calls it with its token, so it carries no cookie
 * and no Origin.
 */
linkRouter.post('/link/:id/approve-device', async (req, res) => {
  sweep();
  const db = getDb();
  if (!db) return res.status(503).json({ ok: false, error: 'Database not configured' });
  const caller = await resolveDevice(req.headers.authorization);
  if (!caller) {
    if (throttledUnknownToken(req.ip ?? 'unknown')) {
      return res.status(429).json({ ok: false, error: 'Too many attempts; wait a minute' });
    }
    return res.status(401).json({ ok: false, error: 'Unknown device token' });
  }
  if (throttledApproval(caller.id)) {
    return res.status(429).json({ ok: false, error: 'Too many attempts; wait a minute' });
  }
  const id = req.params.id;
  const link = links.get(id);
  if (!link) return res.status(410).json({ ok: false, state: 'expired' });

  const body = req.body as { signature?: unknown } | undefined;
  const signature = typeof body?.signature === 'string' ? body.signature : '';
  if (
    link.partner !== caller.endpointId ||
    link.kind === caller.kind ||
    !verifyDeviceSignature(
      caller.endpointId,
      `hearthscale-approve:${id}:${link.endpointId}`,
      signature,
    )
  ) {
    return res.status(403).json({ ok: false, state: 'refused' });
  }
  if (caller.partnerId) {
    const [partner] = await db
      .select({ endpointId: linkedDevice.endpointId, kind: linkedDevice.kind })
      .from(linkedDevice)
      .where(
        and(
          eq(linkedDevice.id, caller.partnerId),
          eq(linkedDevice.userId, caller.userId),
          eq(linkedDevice.partnerId, caller.id),
          liveLink,
        ),
      );
    if (partner && partner.endpointId !== link.endpointId && partner.kind !== link.kind) {
      return res.status(403).json({ ok: false, state: 'refused' });
    }
  }

  if (links.get(id) !== link) return res.status(410).json({ ok: false, state: 'expired' });
  if (link.linked) return res.status(409).json({ ok: false, state: 'linked' });
  if (link.approvedBy) return res.status(409).json({ ok: false, state: 'approved' });
  link.approvedBy = caller.userId;
  link.approver = caller.id;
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

  // A completed link answers the device as an unknown one: one completion
  // per link.
  const link = links.get(linkId);
  if (!link || link.linked) {
    return res.status(410).json({ ok: false, error: 'Unknown or expired link' });
  }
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
    links.delete(linkId);
    return res.status(403).json({ ok: false, error: 'Proof failed; start again' });
  }
  // Marked before the first await, so a second call cannot complete it too.
  // A failed write forgets the link, and the device starts over.
  link.linked = true;

  const approver = link.approver;
  const approvedBy = link.approvedBy;
  const deviceToken = randomBytes(32).toString('base64url');
  const device = {
    userId: approvedBy,
    kind: link.kind,
    name: link.name,
    tokenHash: sha256(deviceToken),
    partnerId: approver,
  };
  // Re-linking rotates the token, moves the device to the approver and starts
  // the link's year again. An approval by the partner makes each of the two
  // rows name the other, revokes the approver's partner of the link's kind
  // on another endpoint, which the new row replaces, and holds only while
  // the approving row is still live on the approving account.
  let approverGone = false;
  try {
    await db.transaction(async (tx) => {
      if (approver) {
        const [live] = await tx
          .select({ id: linkedDevice.id, partnerId: linkedDevice.partnerId })
          .from(linkedDevice)
          .where(and(eq(linkedDevice.id, approver), eq(linkedDevice.userId, approvedBy), liveLink))
          .for('update');
        if (!live) {
          approverGone = true;
          return;
        }
        if (live.partnerId) {
          await tx
            .update(linkedDevice)
            .set({ revokedAt: new Date(), partnerId: null })
            .where(
              and(
                eq(linkedDevice.id, live.partnerId),
                eq(linkedDevice.userId, approvedBy),
                eq(linkedDevice.partnerId, approver),
                eq(linkedDevice.kind, link.kind),
                ne(linkedDevice.endpointId, link.endpointId),
                liveLink,
              ),
            );
        }
      }
      const [row] = await tx
        .insert(linkedDevice)
        .values({
          id: randomBytes(12).toString('base64url'),
          endpointId: link.endpointId,
          ...device,
        })
        .onConflictDoUpdate({
          target: linkedDevice.endpointId,
          set: { ...device, revokedAt: null, expiresAt: sql`default` },
        })
        .returning({ id: linkedDevice.id });
      if (approver && row) {
        await tx
          .update(linkedDevice)
          .set({ partnerId: row.id })
          .where(eq(linkedDevice.id, approver));
      }
    });
  } catch (error) {
    links.delete(linkId);
    throw error;
  }
  if (approverGone) {
    links.delete(linkId);
    return res.status(410).json({ ok: false, error: 'Unknown or expired link' });
  }
  await recordApiEvent(
    'device_linked',
    approvedBy,
    { kind: link.kind },
    countryOf(req.get('cf-ipcountry')),
  );
  return res.json({ ok: true, status: 'linked', deviceToken });
});
