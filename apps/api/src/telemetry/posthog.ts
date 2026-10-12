import type { ApiEvent, TelemetryEvent } from '@hearthscale/contract';
import { config } from '../config.js';

/** How long the api waits for PostHog before it treats a batch as not taken. */
const TIMEOUT_MS = 10_000;

/** Cloudflare's `CF-IPCountry` values that name no country: unknown and Tor. */
const NO_COUNTRY = new Set(['XX', 'T1']);

/** The country Cloudflare places the caller in, from its `CF-IPCountry`
 *  header: an ISO 3166-1 alpha-2 code, or null. */
export function countryOf(header: string | null | undefined): string | null {
  const code = header?.trim().toUpperCase() ?? '';
  return /^[A-Z]{2}$/.test(code) && !NO_COUNTRY.has(code) ? code : null;
}

/** One event as PostHog's batch capture takes it. The event's own id is
 *  PostHog's `uuid`, so a batch forwarded twice is stored once.
 *  `$geoip_disable` keeps PostHog from placing the event by the request's
 *  address, which is the api's own; `$process_person_profile` keeps the
 *  identities apart, with no person profile to merge them. */
function toPostHog(event: TelemetryEvent | ApiEvent, country: string | null) {
  return {
    uuid: event.id,
    event: event.event,
    distinct_id: event.distinct_id,
    timestamp: event.time,
    properties: {
      ...event.properties,
      source: event.source,
      ...(country ? { country } : {}),
      $geoip_disable: true,
      $process_person_profile: false,
    },
  };
}

/** Sends events to PostHog's batch capture. True when PostHog took them;
 *  false when it could not be reached, refused them or did not answer in
 *  time. */
export async function forward(
  events: { event: TelemetryEvent | ApiEvent; country: string | null }[],
): Promise<boolean> {
  try {
    const response = await fetch(`${config.posthog.host}/batch/`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        api_key: config.posthog.projectToken,
        batch: events.map(({ event, country }) => toPostHog(event, country)),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    await response.body?.cancel();
    if (response.ok) return true;
    console.error(`[telemetry] PostHog answered ${response.status}`);
    return false;
  } catch (error) {
    console.error(
      '[telemetry] PostHog was not reached:',
      error instanceof Error ? error.message : error,
    );
    return false;
  }
}
