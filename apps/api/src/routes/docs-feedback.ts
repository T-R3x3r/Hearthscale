import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { docsFeedback, type DocsOpinion } from '@hearthscale/db';
import { getDb } from '../db/client.js';
import { perMinute } from '../throttle.js';

/**
 * A reader's word on a documentation page — good or bad, and a message if
 * they left one — kept in the database against the page's address. Nothing
 * identifies the reader.
 */
export const docsFeedbackRouter: Router = Router();

const throttled = perMinute();

docsFeedbackRouter.post('/docs/feedback', async (req, res) => {
  const db = getDb();
  if (!db) return res.status(503).json({ ok: false, error: 'Feedback is not taken' });
  if (throttled(req.ip ?? 'unknown')) {
    res.setHeader('Retry-After', '60');
    return res.status(429).json({ ok: false, error: 'Too many requests; wait a minute' });
  }
  const body = req.body as Record<string, unknown> | undefined;
  const path = typeof body?.path === 'string' ? body.path : '';
  const opinion = body?.opinion;
  const message = typeof body?.message === 'string' ? body.message.trim().slice(0, 4000) : '';
  if (!/^\/docs(\/[a-z0-9-]+)*$/.test(path) || (opinion !== 'good' && opinion !== 'bad')) {
    return res.status(400).json({ ok: false, error: 'Malformed feedback' });
  }
  await db.insert(docsFeedback).values({
    id: randomUUID(),
    path,
    opinion: opinion as DocsOpinion,
    message,
  });
  return res.json({ ok: true });
});
