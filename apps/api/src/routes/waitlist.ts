import { Router } from 'express';
import { waitlist } from '@hearthscale/db';
import { getDb } from '../db/client.js';

export const waitlistRouter: Router = Router();

/**
 * The Hearth Agent waitlist signup — the marketing page's one write, so it is
 * deliberately public: no session, no account. Idempotent on the email (the
 * table's key), so re-submitting says "you're on the list" rather than
 * revealing whether an address was already known.
 */
waitlistRouter.post('/waitlist', async (req, res, next) => {
  try {
    const raw = (req.body as { email?: unknown } | undefined)?.email;
    const email = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
    // A shape check, not RFC enforcement — the address is only ever used to
    // send one launch announcement.
    if (email.length === 0 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ ok: false, error: 'Enter a valid email address' });
    }

    const db = getDb();
    if (!db) {
      return res.status(503).json({ ok: false, error: 'The waitlist is unavailable right now' });
    }
    await db.insert(waitlist).values({ email }).onConflictDoNothing();
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});
