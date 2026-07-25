import { Router } from 'express';
import { config, hasBrokerCredentials } from '../config.js';
import { getDb } from '../db/client.js';
import { resolveUserId } from '../auth/session.js';

export const pairRouter: Router = Router();

const INTERNAL_KEY_HEADER = 'x-hearthscale-internal-key';

/**
 * The `/pair` page posts here after the user types the code shown by their
 * client. This server is what turns "a signed-in browser" into "an account id"
 * — the broker never sees the session, only the resulting user id over the
 * internal channel.
 *
 * The broker distinguishes an unknown code (404) from an expired or
 * already-claimed one (409), and so does this: the user typed it, so "check the
 * code" and "that code has expired" need to read differently.
 */
pairRouter.post('/pair', async (req, res) => {
  if (!getDb()) return res.status(503).json({ ok: false, error: 'Database not configured' });
  if (!hasBrokerCredentials()) {
    return res.status(503).json({ ok: false, error: 'Broker not configured' });
  }

  const userId = await resolveUserId(req);
  if (!userId) return res.status(401).json({ ok: false, error: 'Not signed in' });

  const body = req.body as { code?: unknown; deviceName?: unknown } | undefined;
  const code = typeof body?.code === 'string' ? body.code.trim() : '';
  if (code === '' || code.length > 32) {
    return res.status(400).json({ ok: false, error: 'Enter the code shown by your device' });
  }
  const deviceName =
    typeof body?.deviceName === 'string' && body.deviceName.trim() !== ''
      ? body.deviceName.trim().slice(0, 120)
      : null;

  let response: Response;
  try {
    response = await fetch(`${config.brokerUrl.replace(/\/+$/, '')}/internal/pair/confirm`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        [INTERNAL_KEY_HEADER]: config.internalApiSecret,
      },
      body: JSON.stringify({ code, userId, deviceName }),
    });
  } catch {
    return res.status(502).json({ ok: false, error: 'Could not reach the broker' });
  }

  if (response.ok) return res.json({ ok: true });
  if (response.status === 404) {
    return res
      .status(404)
      .json({ ok: false, error: "That code doesn't exist — check it and try again" });
  }
  if (response.status === 409) {
    return res.status(409).json({ ok: false, error: 'That code has expired or was already used' });
  }
  return res.status(502).json({ ok: false, error: 'Pairing failed' });
});
