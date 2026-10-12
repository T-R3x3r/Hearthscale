import {
  createHash,
  randomBytes,
  timingSafeEqual,
  verify as edVerify,
  createPublicKey,
} from 'node:crypto';
import type { ReactNode } from 'react';
import { Router } from 'express';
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
import { resolveUser } from '../auth/session.js';
import { perMinute } from '../throttle.js';
import { config } from '../config.js';
import { countryOf } from '../telemetry/posthog.js';
import { recordApiEvent } from '../telemetry/outbox.js';
import { contentSecurityPolicy } from '../csp.js';

/**
 * Device approval requires a signed-in account. Completion requires the
 * initiating device's code verifier and ed25519 signature.
 */
export const linkRouter: Router = Router();

linkRouter.use('/link', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', POLICY);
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
          'This link is no longer valid. Start again from the Hearthscale app on your computer.',
        ),
      );
  }
  const user = await resolveUser(req);
  if (!user || !user.name.trim()) {
    return res.redirect(`/account?returnTo=${encodeURIComponent(`/api/link/${req.params.id}`)}`);
  }
  const fingerprint = `${link.endpointId.slice(0, 8)}…${link.endpointId.slice(-8)}`;
  return res.send(
    page(
      'Link this computer?',
      <>
        <strong>{link.name}</strong> asks to join your account&apos;s list of computers. Its key
        fingerprint is <code>{fingerprint}</code>. Linking only makes it visible to your other
        computers — connecting still asks for approval on the computer itself.
      </>,
      <form method="post" action={`/api/link/${encodeURIComponent(req.params.id)}/approve`}>
        <Button variant="primary" size="lg" type="submit">
          Link computer
        </Button>
      </form>,
    ),
  );
});

linkRouter.post('/link/:id/approve', async (req, res) => {
  if (!config.trustedOrigins.includes(req.get('origin') ?? '')) {
    return res
      .status(403)
      .send(page('Approval refused', 'Open the link from the Hearthscale app to approve it.'));
  }
  sweep();
  const link = pending.get(req.params.id);
  if (!link) {
    return res.status(410).send(page('Link expired', 'Start again from the Hearthscale app.'));
  }
  const user = await resolveUser(req);
  if (!user) return res.status(401).send(page('Not signed in', 'Sign in and try again.'));
  if (!user.name.trim()) {
    return res.redirect(
      303,
      `/account?returnTo=${encodeURIComponent(`/api/link/${req.params.id}`)}`,
    );
  }
  if (link.approvedBy) {
    return res.status(409).send(page('Already approved', 'Return to the Hearthscale app.'));
  }
  link.approvedBy = user.id;
  return res.send(
    page('Computer linked', 'You can close this tab and return to the Hearthscale app.'),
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

const SCRIPT = `
const root = document.querySelector('.hs-shell');
const dark = window.matchMedia('(prefers-color-scheme: dark)');
const scheme = () => { root.dataset.theme = dark.matches ? 'dark' : 'light'; };
scheme();
dark.addEventListener('change', scheme);
`;

const POLICY = contentSecurityPolicy([SCRIPT]);

/** A page of the link flow. It names a device, so its content carries
 *  PostHog's `ph-no-capture`; `/link-page.js`, from the site's build,
 *  counts its page view when the visitor allowed analytics. */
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
          className="ph-no-capture"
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
        <script type="module" src="/link-page.js" />
      </body>
    </html>,
  )}`;
}
