import type { CaptureResult, PostHog } from 'posthog-js';

/**
 * The website's analytics: PostHog's own script, bundled into the build and
 * run on every page in its cookieless mode. It sets no cookie and keeps
 * nothing in the browser's storage; PostHog makes the visitor's identifier
 * on its own servers. A personal page, one that shows the visitor's email
 * address, name or devices, carries `ph-no-capture` on its content, so its
 * page view counts and its text is never read.
 */

/** The two events the dashboard reads, with their properties. */
interface NamedEvents {
  download_clicked: { file: string };
  marketplace_open_clicked: { entry_id: string };
}

let loading: Promise<PostHog> | null = null;

/** Loads PostHog and starts its capture on this page. */
export function startAnalytics(): void {
  loading = load();
}

/** Sends one of the named events once PostHog has loaded. */
export function track<E extends keyof NamedEvents>(event: E, properties: NamedEvents[E]): void {
  void loading?.then((posthog) => posthog.capture(event, properties));
}

async function load(): Promise<PostHog> {
  if (!__POSTHOG_HOST__ || !__POSTHOG_PROJECT_TOKEN__) {
    throw new Error('This build names no PostHog host or project token');
  }
  const { default: posthog } = await import('posthog-js/full/no-external');
  posthog.init(__POSTHOG_PROJECT_TOKEN__, {
    api_host: __POSTHOG_HOST__,
    defaults: '2026-08-30',
    // No cookie and no storage: PostHog makes the visitor's identifier on
    // its servers, a hash of the IP address, the user agent and the site's
    // domain with a salt it changes each day. Session replay needs storage,
    // so it never starts in this mode.
    cookieless_mode: 'always',
    // With any other persistence, posthog-js still probes sessionStorage
    // and writes expired cookies to clear its own on every start.
    persistence: 'memory',
    // A visitor on a local address gets no person profile either.
    internal_or_test_user_hostname: null,
    autocapture: true,
    capture_pageview: 'history_change',
    capture_pageleave: true,
    capture_heatmaps: true,
    capture_dead_clicks: true,
    capture_exceptions: true,
    capture_performance: { web_vitals: true },
    disable_surveys: true,
    advanced_disable_feature_flags: true,
    before_send: withoutLinkIds,
  });
  return posthog;
}

/** A device link's id, in an address or in the address of a page that
 *  returns to one: an id lets its holder approve the link for a while, so
 *  it never leaves the browser. */
const LINK_ID = /(\/api\/link\/|%2Fapi%2Flink%2F)[A-Za-z0-9_-]{22}/gi;

/** An event with every link id replaced, in its values and its keys, at
 *  any depth: a heatmap keys its points by the page's address. */
function withoutLinkIds(event: CaptureResult | null): CaptureResult | null {
  if (!event) return event;
  const scrub = <T>(bag: T): T => JSON.parse(JSON.stringify(bag).replace(LINK_ID, '$1:id')) as T;
  event.properties = scrub(event.properties);
  if (event.$set) event.$set = scrub(event.$set);
  if (event.$set_once) event.$set_once = scrub(event.$set_once);
  return event;
}
