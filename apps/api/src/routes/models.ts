import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/client.js';
import { recommend } from '../models/rank.js';
import { loadModels } from '../models/store.js';
import { readLimit } from '../throttle.js';

/**
 * The models that suit one computer, for its Server. The route is public and
 * needs no account. The question holds only the computer's memory and the
 * Server's runtimes, the caller's address feeds the throttle, and nothing of it
 * is stored.
 */
export const modelsRouter: Router = Router();

const memory = z
  .int()
  .min(0)
  .max(1 << 30);

const ask = z.object({
  systemMib: memory,
  graphicsMib: memory,
  sharedMemory: z.boolean(),
  runtimes: z.array(z.string().max(64)).max(32),
  kinds: z.array(z.string().max(64)).max(64).optional(),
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
