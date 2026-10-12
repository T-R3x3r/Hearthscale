import { randomUUID } from 'node:crypto';
import {
  apiEvent,
  TELEMETRY_BATCH_EVENTS,
  TELEMETRY_QUEUE_DAYS,
  type ApiEvent,
} from '@hearthscale/contract';
import { telemetryOutbox } from '@hearthscale/db';
import { asc, inArray, lt } from 'drizzle-orm';
import { hasPostHog } from '../config.js';
import { getDb } from '../db/client.js';
import { forward } from './posthog.js';
import { usageIdOf } from './usage-id.js';

/** How often the outbox is read while it is empty or PostHog failed. */
const PERIOD_MS = 60_000;

/** Starts a round at once, unless one runs; set while the outbox runs. */
let wake: (() => void) | undefined;

/**
 * Keeps one of the api's own events of an account in the outbox, from
 * where PostHog gets it under the account's usage id: at once while
 * PostHog answers, else on a later round, also after a restart. Nothing is
 * recorded while PostHog is not configured. A failure is logged and never
 * reaches the caller, whose sign-in or link goes on.
 */
export async function recordApiEvent<E extends ApiEvent['event']>(
  event: E,
  userId: string,
  properties: Extract<ApiEvent, { event: E }>['properties'],
  country: string | null,
): Promise<void> {
  const db = getDb();
  if (!db || !hasPostHog()) return;
  try {
    const usage = await usageIdOf(db, userId);
    const parsed = apiEvent.safeParse({
      id: randomUUID(),
      time: new Date().toISOString(),
      source: 'api',
      distinct_id: usage,
      event,
      properties,
    });
    if (!parsed.success) {
      console.error(`[telemetry] the api's ${event} event does not fit the contract`);
      return;
    }
    await db
      .insert(telemetryOutbox)
      .values({ id: parsed.data.id, usageId: usage, event: parsed.data, country });
    wake?.();
  } catch {
    console.error(`[telemetry] the api's ${event} event was not recorded`);
  }
}

/** Sends the outbox to PostHog now and each period after, oldest first, and
 *  deletes what PostHog took and what is older than the queue cap; the
 *  returned function stops it. */
export function startTelemetryOutbox(): () => void {
  const db = getDb();
  if (!db || !hasPostHog()) return () => {};
  let stopped = false;
  let running = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const round = async () => {
    running = true;
    try {
      await db
        .delete(telemetryOutbox)
        .where(
          lt(telemetryOutbox.createdAt, new Date(Date.now() - TELEMETRY_QUEUE_DAYS * 86400_000)),
        );
      for (;;) {
        const rows = await db
          .select()
          .from(telemetryOutbox)
          .orderBy(asc(telemetryOutbox.createdAt))
          .limit(TELEMETRY_BATCH_EVENTS);
        if (rows.length === 0) break;
        if (!(await forward(rows))) break;
        await db.delete(telemetryOutbox).where(
          inArray(
            telemetryOutbox.id,
            rows.map((row) => row.id),
          ),
        );
      }
    } catch {
      // The error of a failed query quotes the events' values.
      console.error('[telemetry] the outbox was not read');
    } finally {
      running = false;
      if (!stopped) timer = setTimeout(() => void round(), PERIOD_MS).unref();
    }
  };
  wake = () => {
    if (running || stopped) return;
    clearTimeout(timer);
    void round();
  };
  void round();
  return () => {
    stopped = true;
    wake = undefined;
    clearTimeout(timer);
  };
}
