import { Router } from 'express';
import {
  TELEMETRY_FUTURE_SECONDS,
  TELEMETRY_QUEUE_DAYS,
  telemetryBatch,
  telemetryEvent,
  type TelemetryAnswer,
  type TelemetryEvent,
} from '@hearthscale/contract';
import { hasPostHog } from '../config.js';
import { countryOf, forward } from '../telemetry/posthog.js';
import { perMinute } from '../throttle.js';

/**
 * The usage events of the desktop clients and the Servers whose person
 * left sharing on. Each event of a batch is checked on its own: the valid
 * ones go to PostHog with the caller's country, the others are refused by
 * id, so one bad event never holds a sender's queue. The caller's address
 * feeds the throttle and is never stored or forwarded.
 */
export const telemetryRouter: Router = Router();

/** Many computers may share one address, and a sender empties a long queue
 *  batch after batch. */
const throttled = perMinute(60);

telemetryRouter.post('/telemetry', async (req, res) => {
  if (!hasPostHog())
    return res.status(503).json({ ok: false, error: 'Usage events are not taken' });
  if (throttled(req.ip ?? 'unknown')) {
    res.setHeader('Retry-After', '60');
    return res.status(429).json({ ok: false, error: 'Too many requests; wait a minute' });
  }
  const batch = telemetryBatch.safeParse(req.body);
  if (!batch.success) return res.status(400).json({ ok: false, error: 'Malformed batch' });

  const now = Date.now();
  const oldest = now - TELEMETRY_QUEUE_DAYS * 86400_000;
  const latest = now + TELEMETRY_FUTURE_SECONDS * 1000;
  const taken: TelemetryEvent[] = [];
  const refused: TelemetryAnswer['refused'] = [];
  for (const item of batch.data.events) {
    const event = telemetryEvent.safeParse(item);
    if (!event.success) {
      const issue = event.error.issues[0]!;
      const path = issue.code === 'unrecognized_keys' ? [...issue.path, issue.keys[0]] : issue.path;
      refused.push({ id: item.id, reason: 'invalid', field: path.join('.') });
      continue;
    }
    const time = Date.parse(event.data.time);
    if (time < oldest) refused.push({ id: item.id, reason: 'too_old' });
    else if (time > latest) refused.push({ id: item.id, reason: 'in_future' });
    else taken.push(event.data);
  }

  const country = countryOf(req.get('cf-ipcountry'));
  if (taken.length > 0 && !(await forward(taken.map((event) => ({ event, country }))))) {
    return res.status(503).json({ ok: false, error: 'Usage events are not taken' });
  }
  return res.json({ ok: true, refused } satisfies TelemetryAnswer);
});
