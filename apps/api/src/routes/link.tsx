import {
  createHash,
  randomBytes,
  timingSafeEqual,
  verify as edVerify,
  createPublicKey,
} from 'node:crypto';
import type { ReactNode } from 'react';
import { Router } from 'express';
import { eq } from 'drizzle-orm';
import {
  Button,
  Card,
  Mark,
  PageTitle,
  ThemeRoot,
  renderToStaticMarkup,
} from '@hearthscale/ui/server';
import { linkedDevice, type LinkedDeviceKind } from '@hearthscale/db';
import { getDb } from '../db/client.js';
import { resolveUserId } from '../auth/session.js';

/**
 * Device linking (`docs/archive/PLATFORM.md` §11): binds an iroh device key
 * to the signed-in account and hands the device a directory token. The link
 * id in the URL proves nothing — completion needs the code verifier and an
 * ed25519 signature by the device key, so a leaked URL binds nothing.
 */
export const linkRouter: Router = Router();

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
    | { endpointId?: unknown; kind?: unknown; name?: unknown; codeChallenge?: unknown }
    | undefined;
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

/** The approval page, rendered from `@hearthscale/ui`. */
linkRouter.get('/link/:id', async (req, res) => {
  sweep();
  const link = pending.get(req.params.id);
  if (!link) {
    return res
      .status(410)
      .send(
        page(
          'Link expired',
          'This link is no longer valid. Start again from the Hearthscale app on your device.',
        ),
      );
  }
  const userId = await resolveUserId(req);
  if (!userId) {
    return res.send(
      page(
        'Sign in to link this computer',
        'Hearthscale lists your computers so they can find each other. Everything on this computer works without an account.',
        <Button id="signin" variant="gold" size="lg">
          Continue with Google
        </Button>,
      ),
    );
  }
  const fingerprint = `${link.endpointId.slice(0, 8)}…${link.endpointId.slice(-8)}`;
  return res.send(
    page(
      'Link this device?',
      <>
        <strong>{link.name}</strong> asks to join your account&apos;s device list. Its key
        fingerprint is <code>{fingerprint}</code>. Linking only makes it visible to your devices —
        connecting still asks for approval on the device itself.
      </>,
      <form method="post" action={`/api/link/${encodeURIComponent(req.params.id)}/approve`}>
        <Button variant="gold" size="lg" type="submit">
          Link device
        </Button>
      </form>,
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
        kind: link.kind,
        name: link.name,
        tokenHash: sha256(deviceToken),
        revokedAt: null,
      })
      .where(eq(linkedDevice.id, existing.id));
  } else {
    await db.insert(linkedDevice).values({
      id: randomBytes(12).toString('base64url'),
      userId: link.approvedBy,
      endpointId: link.endpointId,
      kind: link.kind,
      name: link.name,
      tokenHash: sha256(deviceToken),
    });
  }
  return res.json({ ok: true, status: 'linked', deviceToken });
});

/**
 * The page's only script. It resolves the colour scheme, which a static render
 * cannot, and starts the social sign-in, which has no GET form: Better Auth
 * answers `POST /api/auth/sign-in/social` with the authorization URL as JSON,
 * so a link or a plain form would render that JSON instead of following it.
 */
const SCRIPT = `
const root = document.querySelector('.hs-shell');
const dark = window.matchMedia('(prefers-color-scheme: dark)');
const scheme = () => { root.dataset.theme = dark.matches ? 'dark' : 'light'; };
scheme();
dark.addEventListener('change', scheme);
const signin = document.getElementById('signin');
if (signin) {
  signin.addEventListener('click', async () => {
    signin.disabled = true;
    const r = await fetch('/api/auth/sign-in/social', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ provider: 'google', callbackURL: location.pathname }),
    });
    location.href = (await r.json()).url;
  });
}
`;

function page(title: string, body: ReactNode, action?: ReactNode): string {
  return `<!doctype html>${renderToStaticMarkup(
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <title>{`${title} — Hearthscale`}</title>
        <link rel="stylesheet" href="/ui/ui.css" />
      </head>
      <body style={{ margin: 0 }}>
        <ThemeRoot
          style={{
            minHeight: '100dvh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Card style={{ maxWidth: 420, margin: 16, padding: '32px 28px', textAlign: 'center' }}>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 18 }}>
              <Mark width={40} height={31} />
            </div>
            <PageTitle hero lead={body}>
              {title}
            </PageTitle>
            {action}
          </Card>
        </ThemeRoot>
        <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />
      </body>
    </html>,
  )}`;
}
