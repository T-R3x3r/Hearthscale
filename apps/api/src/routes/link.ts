import { createHash, randomBytes, timingSafeEqual, verify as edVerify, createPublicKey } from 'node:crypto';
import { Router } from 'express';
import { eq } from 'drizzle-orm';
import { linkedDevice } from '@hearthscale/db';
import { getDb } from '../db/client.js';
import { resolveUserId } from '../auth/session.js';

/**
 * Device linking (`docs/mvp/11-device-linking.md`): binds an iroh device key
 * to the signed-in account and hands the device a directory token. The link
 * id in the URL proves nothing — completion needs the code verifier and an
 * ed25519 signature by the device key, so a leaked URL binds nothing.
 */
export const linkRouter: Router = Router();

const LINK_TTL_MS = 10 * 60 * 1000;
const ENDPOINT_ID = /^[0-9a-f]{64}$/;

interface PendingLink {
  endpointId: string;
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

/** Per-IP throttle for `start`: it is the only unauthenticated write. */
const starts = new Map<string, { count: number; windowStart: number }>();

function throttled(ip: string): boolean {
  const now = Date.now();
  const entry = starts.get(ip);
  if (!entry || now - entry.windowStart > 60_000) {
    starts.set(ip, { count: 1, windowStart: now });
    return false;
  }
  entry.count += 1;
  return entry.count > 10;
}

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
    | { endpointId?: unknown; name?: unknown; codeChallenge?: unknown }
    | undefined;
  const endpointId = typeof body?.endpointId === 'string' ? body.endpointId.toLowerCase() : '';
  const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 64) : '';
  const codeChallenge = typeof body?.codeChallenge === 'string' ? body.codeChallenge : '';
  if (!ENDPOINT_ID.test(endpointId) || !name || !/^[0-9a-f]{64}$/.test(codeChallenge)) {
    return res.status(400).json({ ok: false, error: 'Malformed link request' });
  }

  const linkId = randomBytes(16).toString('base64url');
  const nonce = randomBytes(32).toString('base64url');
  pending.set(linkId, {
    endpointId,
    name,
    codeChallenge,
    nonce,
    createdAt: Date.now(),
    approvedBy: null,
  });
  return res.json({ ok: true, linkId, nonce, expiresInSeconds: LINK_TTL_MS / 1000 });
});

/** The approval page. Interim api-served HTML in brand colors; the rewired
 *  webapp replaces it with a design-system page. */
linkRouter.get('/link/:id', async (req, res) => {
  sweep();
  const link = pending.get(req.params.id);
  if (!link) {
    return res.status(410).send(page('Link expired', 'This link is no longer valid. Start again from the Hearthscale app on your device.'));
  }
  const userId = await resolveUserId(req);
  if (!userId) {
    return res.send(
      page(
        'Sign in first',
        'Sign in to your Hearthscale account in this browser, then open this link again from the app.',
        `<a class="btn" href="/">Open Hearthscale</a>`,
      ),
    );
  }
  const fingerprint = `${link.endpointId.slice(0, 8)}…${link.endpointId.slice(-8)}`;
  return res.send(
    page(
      'Link this device?',
      `<strong>${escapeHtml(link.name)}</strong> asks to join your account's device list. Its key fingerprint is <code>${fingerprint}</code>. Linking only makes it visible to your devices — connecting still asks for approval on the device itself.`,
      `<form method="post" action="/api/link/${encodeURIComponent(req.params.id)}/approve"><button class="btn" type="submit">Link device</button></form>`,
    ),
  );
});

linkRouter.post('/link/:id/approve', async (req, res) => {
  sweep();
  const link = pending.get(req.params.id);
  if (!link) {
    return res.status(410).send(page('Link expired', 'Start again from the Hearthscale app.'));
  }
  const userId = await resolveUserId(req);
  if (!userId) return res.status(401).send(page('Not signed in', 'Sign in and try again.'));
  link.approvedBy = userId;
  return res.send(
    page('Device linked', 'You can close this tab and return to the Hearthscale app.'),
  );
});

linkRouter.post('/link/complete', async (req, res) => {
  sweep();
  const db = getDb();
  if (!db) return res.status(503).json({ ok: false, error: 'Database not configured' });

  const body = req.body as
    | { linkId?: unknown; codeVerifier?: unknown; signature?: unknown }
    | undefined;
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
  const now = new Date();
  const [existing] = await db
    .select({ id: linkedDevice.id })
    .from(linkedDevice)
    .where(eq(linkedDevice.endpointId, link.endpointId));
  if (existing) {
    // Re-linking rotates the token and moves the device to the approver.
    await db
      .update(linkedDevice)
      .set({
        userId: link.approvedBy,
        name: link.name,
        tokenHash: sha256(deviceToken),
        lastSeenAt: now,
        revokedAt: null,
      })
      .where(eq(linkedDevice.id, existing.id));
  } else {
    await db.insert(linkedDevice).values({
      id: randomBytes(12).toString('base64url'),
      userId: link.approvedBy,
      endpointId: link.endpointId,
      name: link.name,
      tokenHash: sha256(deviceToken),
      lastSeenAt: now,
    });
  }
  return res.json({ ok: true, status: 'linked', deviceToken });
});

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function page(title: string, body: string, action = ''): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} — Hearthscale</title>
<style>
  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;
    background:#f8f7f4;color:#0c162b;font-family:-apple-system,BlinkMacSystemFont,'Helvetica Neue',Arial,sans-serif}
  @media(prefers-color-scheme:dark){body{background:#010409;color:#eaeff7}
    .card{background:#04080f!important;border-color:#0d1522!important}}
  .card{max-width:420px;margin:16px;padding:32px 28px;background:#fff;border:1px solid #e4e0d8;
    border-radius:12px;text-align:center}
  h1{font-size:18px;margin:0 0 10px}
  p{font-size:13.5px;line-height:1.6;margin:0 0 18px;opacity:.8}
  code{font-family:ui-monospace,Consolas,monospace;font-size:12px}
  .btn{display:inline-block;padding:9px 22px;border:0;border-radius:8px;cursor:pointer;
    background:linear-gradient(180deg,#ffd074,#ff9d2e);color:#08101f;font-weight:600;
    font-size:13.5px;text-decoration:none}
  .mark{margin-bottom:18px}
</style></head><body><div class="card">
<svg class="mark" width="40" height="31" viewBox="9 14 46 36" fill="none"><g stroke="url(#g)" stroke-width="6" stroke-linecap="round"><path d="M14 46V31"/><path d="M23 46V24"/><path d="M32 46V19"/><path d="M41 46V24"/><path d="M50 46V31"/></g><defs><linearGradient id="g" x1="32" y1="19" x2="32" y2="46" gradientUnits="userSpaceOnUse"><stop stop-color="#ffd074"/><stop offset="1" stop-color="#ff9d2e"/></linearGradient></defs></svg>
<h1>${title}</h1><p>${body}</p>${action}
</div></body></html>`;
}
