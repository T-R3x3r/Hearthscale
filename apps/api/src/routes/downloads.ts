import fs from 'node:fs/promises';
import { Router } from 'express';
import type { Request, RequestHandler, Response } from 'express';
import { resolveUserId } from '../auth/session.js';
import { config } from '../config.js';

export const downloadsRouter: Router = Router();

/**
 * The distributables are deliberately outside the SPA's static directory.
 * Seeing a button is not an access boundary: resolve the same Better Auth
 * session as every other product route before streaming any bytes.
 *
 * Both platforms share one implementation so they cannot drift: same session
 * gate, same 503 semantics for an image built before the artifact existed,
 * same no-store caching so a browser cannot retain a stale build across a
 * later deploy.
 */
function serveDownload(sourcePath: string, downloadName: string): RequestHandler {
  return async (req: Request, res: Response) => {
    const userId = await resolveUserId(req);
    if (!userId) return res.status(401).json({ ok: false, error: 'Not signed in' });

    if (sourcePath === '') {
      return res.status(503).json({ ok: false, error: 'Client download unavailable' });
    }

    try {
      const file = await fs.stat(sourcePath);
      if (!file.isFile() || file.size === 0) {
        return res.status(503).json({ ok: false, error: 'Client download unavailable' });
      }
    } catch {
      return res.status(503).json({ ok: false, error: 'Client download unavailable' });
    }

    // The stable URL always means "the build baked into this deployment". Do
    // not let a browser or shared proxy retain it across a later web deploy.
    return res.download(sourcePath, downloadName, {
      cacheControl: false,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  };
}

downloadsRouter.get('/downloads/macos', serveDownload(config.clientDmgPath, 'Hearthscale.dmg'));
downloadsRouter.get(
  '/downloads/windows',
  serveDownload(config.clientWindowsExePath, 'Hearthscale-setup.exe'),
);
