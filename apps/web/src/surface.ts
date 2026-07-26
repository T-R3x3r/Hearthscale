export const PRODUCTION_APP_ORIGIN = 'https://app.hearthscale.com';

export type WebSurface = 'app' | 'local' | 'marketing';

/**
 * The production hostname is the product namespace, so its routes do not need
 * an additional `/app` prefix. `app.localhost` mirrors that shape for browser
 * tests and local work that needs to exercise the canonical URLs.
 */
export function webSurface(hostname: string): WebSurface {
  if (hostname === 'app.hearthscale.com' || hostname === 'app.localhost') return 'app';
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]') {
    return 'local';
  }
  return 'marketing';
}

/** Marketing login links stay local during development and use the canonical
 * product hostname everywhere else. */
export function appHomeHref(location: Location = window.location): string {
  return webSurface(location.hostname) === 'local'
    ? `${location.origin}/app`
    : `${PRODUCTION_APP_ORIGIN}/`;
}

/** `/app/chat/123` -> `/chat/123`; `/app` and `/app/` -> `/`. */
export function cleanLegacyAppPath(pathname: string): string {
  const suffix = pathname.slice('/app'.length);
  return suffix === '' || suffix === '/' ? '/' : suffix;
}
