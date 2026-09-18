import { Router } from 'express';
import { config, hasInbox } from '../config.js';
import { sendMail } from '../mail.js';
import { perMinute } from '../throttle.js';

/**
 * An organisation's request from the enterprise page: a name, a work
 * email, the organisation and a message, passed on to the inbox as one
 * mail, with the writer as its reply-to. The page asks first whether the
 * api takes requests at all, which needs mail and an inbox.
 */
export const enterpriseRouter: Router = Router();

const throttled = perMinute();

const field = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

enterpriseRouter.get('/enterprise/request', (_req, res) => {
  res.json({ ok: true, enabled: hasInbox() });
});

enterpriseRouter.post('/enterprise/request', async (req, res) => {
  if (!hasInbox()) return res.status(503).json({ ok: false, error: 'Requests are not taken' });
  if (throttled(req.ip ?? 'unknown')) {
    return res.status(429).json({ ok: false, error: 'Too many requests; wait a minute' });
  }
  const body = req.body as Record<string, unknown> | undefined;
  const name = field(body?.name, 120);
  const email = field(body?.email, 200);
  const organisation = field(body?.organisation, 200);
  const message = field(body?.message, 4000);
  if (!name || !organisation || !message || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ ok: false, error: 'Malformed request' });
  }
  try {
    await sendMail(
      config.mail.to,
      `Enterprise request from ${organisation}`,
      `${name} <${email}>, ${organisation}, writes:\n\n${message}`,
      email,
    );
  } catch (error) {
    console.error('[api] enterprise request not sent:', error);
    return res.status(502).json({ ok: false, error: 'The request was not sent' });
  }
  return res.json({ ok: true });
});
