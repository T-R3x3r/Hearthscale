import type { CaptureResult, PostHog } from 'posthog-js';

/**
 * The website's analytics: PostHog's own script, bundled into the build
 * and loaded only after the visitor answers Allow analytics. Before that
 * answer the site loads no PostHog code, sends nothing to a PostHog host
 * and stores nothing for analytics. A personal page, one that shows the
 * visitor's email address, name or devices, counts its page view, records
 * no replay, and carries `ph-no-capture` on its content.
 */

export type Consent = 'allowed' | 'declined';

/** Where this browser keeps the visitor's answer. */
const CONSENT_KEY = 'analytics-consent';

/** The visitor's stored answer, or null before they gave one. */
export function storedConsent(): Consent | null {
  const value = localStorage.getItem(CONSENT_KEY);
  return value === 'allowed' || value === 'declined' ? value : null;
}

/** Keeps the visitor's answer and acts on it at once. */
export function setConsent(consent: Consent, personal: boolean): void {
  localStorage.setItem(CONSENT_KEY, consent);
  if (consent === 'allowed') void startAnalytics(personal);
  else stopAnalytics();
}

/** The two events the dashboard reads, with their properties. */
interface NamedEvents {
  download_clicked: { file: string };
  marketplace_open_clicked: { entry_id: string };
}

/** Sends one of the named events; nothing while analytics are not running,
 *  since PostHog drops every event until the opt-in. */
export function track<E extends keyof NamedEvents>(event: E, properties: NamedEvents[E]): void {
  void loading?.then((posthog) => posthog.capture(event, properties));
}

let loading: Promise<PostHog> | null = null;

/** Starts capture, and replay unless the page is personal: the first call
 *  loads PostHog, a call after a stop opts in again. */
export async function startAnalytics(personal: boolean): Promise<void> {
  loading ??= load(personal);
  const posthog = await loading;
  if (storedConsent() !== 'allowed' || posthog.has_opted_in_capturing()) return;
  posthog.opt_in_capturing({ captureEventName: false });
  if (!personal) posthog.startSessionRecording();
}

async function load(personal: boolean): Promise<PostHog> {
  if (!__POSTHOG_HOST__ || !__POSTHOG_PROJECT_TOKEN__) {
    throw new Error('This build names no PostHog host or project token');
  }
  const { default: posthog } = await import('posthog-js/full/no-external');
  posthog.init(__POSTHOG_PROJECT_TOKEN__, {
    api_host: __POSTHOG_HOST__,
    defaults: '2026-08-30',
    // No cookie: nothing of it goes with a request to the api or to
    // another subdomain.
    persistence: 'localStorage',
    // PostHog captures and stores nothing until `opt_in_capturing`, and
    // nothing again once the visitor's answer turns to no and its keys are
    // deleted.
    opt_out_capturing_by_default: true,
    opt_out_persistence_by_default: true,
    // Each event leaves as it is captured, so none waits in a queue past a
    // No thanks.
    request_batching: false,
    // A visitor on a local address gets no person profile either.
    internal_or_test_user_hostname: null,
    autocapture: true,
    capture_pageview: 'history_change',
    capture_pageleave: true,
    capture_heatmaps: true,
    capture_dead_clicks: true,
    capture_exceptions: true,
    capture_performance: { network_timing: true, web_vitals: true },
    enable_recording_console_log: true,
    disable_session_recording: personal,
    session_recording: { maskAllInputs: true },
    disable_surveys: true,
    advanced_disable_feature_flags: true,
    before_send: withoutLinkIds,
  });
  window.addEventListener('storage', (event) => {
    if (event.key === CONSENT_KEY && event.newValue !== 'allowed') stopAnalytics();
  });
  return posthog;
}

/** Stops capture and replay at once and deletes what PostHog stored. The
 *  opt-out comes first, so the replay PostHog still holds is dropped
 *  rather than sent. */
function stopAnalytics(): void {
  void loading?.then((posthog) => {
    posthog.opt_out_capturing();
    posthog.stopSessionRecording();
    forgetPostHog();
  });
}

/** Deletes every PostHog key of this origin's storage, and every `ph_`
 *  cookie on this host or a parent domain. The opt-out removes PostHog's
 *  state; its consent and window keys stay. */
function forgetPostHog(): void {
  for (const storage of [localStorage, sessionStorage]) {
    for (const key of Object.keys(storage)) {
      if (/^(ph_|__ph_)/.test(key)) storage.removeItem(key);
    }
  }
  const parts = location.hostname.split('.');
  const domains = [
    '',
    ...parts.slice(0, -1).map((_, at) => `; Domain=.${parts.slice(at).join('.')}`),
  ];
  for (const cookie of document.cookie.split('; ')) {
    const name = cookie.slice(0, cookie.indexOf('='));
    if (!name.startsWith('ph_')) continue;
    for (const domain of domains) document.cookie = `${name}=; Max-Age=0; Path=/${domain}`;
  }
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
