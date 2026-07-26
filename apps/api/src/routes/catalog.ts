import { Router } from 'express';

import { MODEL_CATALOG } from '../catalog-data.js';

export const catalogRouter: Router = Router();

/**
 * The model catalog the desktop client fetches at startup.
 *
 * **Deliberately unauthenticated.** The client needs this before it has a
 * device token: onboarding shows "we recommend Qwen3 14B for this Mac" on the
 * hardware screen, which runs before pairing completes. Requiring auth would
 * mean either shipping a second bootstrap credential or reordering onboarding
 * so the user picks a model after pairing — neither worth it for a list of
 * public Hugging Face URLs that leaks nothing about any account.
 *
 * Cached briefly rather than not at all. Every client start hits this, and a
 * catalog that changes a few times a year does not need to be revalidated on
 * each launch — but the window stays short so a corrected sha256 reaches
 * clients in minutes, not days.
 */
catalogRouter.get('/catalog', (_req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.status(200).json({ ok: true, catalog: MODEL_CATALOG });
});
