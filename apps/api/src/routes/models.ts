import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/client.js';
import { measuredSpeeds } from '../models/measured.js';
import { recommend } from '../models/rank.js';
import { loadModels } from '../models/store.js';
import { readLimit } from '../throttle.js';

/**
 * The models that suit one computer, for its Server and the site, and the
 * writing speeds measured on the Servers' computers. Both routes are public and
 * need no account. A question holds only the computer's memory and the
 * Server's runtimes, the caller's address feeds the throttle, and nothing of it
 * is stored.
 */
export const modelsRouter: Router = Router();

/** How long a browser or a cache may keep the measured speeds, in seconds. */
const MEASURED_MAX_AGE = 600;

modelsRouter.get('/models/measured', readLimit(300), (_req, res) => {
  const measured = measuredSpeeds();
  if (!measured) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(503).json({ ok: false, error: 'The measured speeds are not read yet' });
  }
  res.setHeader('Cache-Control', `public, max-age=${MEASURED_MAX_AGE}`);
  return res.json(measured);
});

const memory = z
  .int()
  .min(0)
  .max(1 << 30);

const ask = z.object({
  systemMib: memory,
  graphicsMib: memory,
  sharedMemory: z.boolean(),
  runtimes: z.array(z.string().max(64)).max(32),
});

modelsRouter.post('/models/recommend', readLimit(300), async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!getDb()) return res.status(503).json({ ok: false, error: 'No model data here' });
  const parsed = ask.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: 'Malformed question' });
  const data = await loadModels();
  if (!data) return res.status(503).json({ ok: false, error: 'The model data is not read yet' });
  const { rows, ranking, usualParts, version } = data;
  return res.json({ ...recommend(rows, ranking, parsed.data, version), usualParts });
});
