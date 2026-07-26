import fs from 'node:fs/promises';
import { Router } from 'express';
import { resolveUserId } from '../auth/session.js';
import { config } from '../config.js';

export const downloadsRouter: Router = Router();

/**
 * The distributable is deliberately outside the SPA's static directory.
 * Seeing a button is not an access boundary: resolve the same Better Auth
 * session as every other product route before streaming any bytes.
 */
downloadsRouter.get('/downloads/macos', async (req, res) => {
  const userId = await resolveUserId(req);
  if (!userId) return res.status(401).json({ ok: false, error: 'Not signed in' });

  if (config.clientDmgPath === '') {
    return res.status(503).json({ ok: false, error: 'Client download unavailable' });
  }

  try {
    const file = await fs.stat(config.clientDmgPath);
    if (!file.isFile() || file.size === 0) {
      return res.status(503).json({ ok: false, error: 'Client download unavailable' });
    }
  } catch {
    return res.status(503).json({ ok: false, error: 'Client download unavailable' });
  }

  // The stable URL always means "the build baked into this deployment". Do not
  // let a browser or shared proxy retain it across a later web deploy.
  return res.download(config.clientDmgPath, 'Hearth.dmg', {
    cacheControl: false,
    headers: { 'Cache-Control': 'private, no-store' },
  });
});
