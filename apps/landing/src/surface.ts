export const PRODUCTION_APP_ORIGIN = 'https://app.hearthscale.com';
export const PRODUCTION_ADMIN_ORIGIN = 'https://admin.hearthscale.com';

export type WebSurface = 'app' | 'admin' | 'local' | 'marketing';

/**
 * The production hostname is the product namespace, so its routes do not need
 * an additional `/app` prefix. `app.localhost` mirrors that shape for browser
 * tests and local work that needs to exercise the canonical URLs.
 *
 * `admin.*` is its own surface rather than a route inside the app: the
 * operator console has nothing to do with a person's own chats, and sharing
 * the app's chrome put a list of conversations beside it. All three hosts are
 * served by the same container — Caddy's catch-all sends everything but
 * `broker.*` to it — and the session cookie is scoped to the apex, so an
 * account signed in on `app.` is already signed in here.
 */
export function webSurface(hostname: string): WebSurface {
  if (hostname === 'app.hearthscale.com' || hostname === 'app.localhost') return 'app';
  if (hostname === 'admin.hearthscale.com' || hostname === 'admin.localhost') return 'admin';
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]') {
    return 'local';
  }
  return 'marketing';
}

/**
 * Cross-surface links.
 *
 * Three cases, and the middle one is the easy one to get wrong: a bare
 * `localhost` runs every surface on one origin under a path prefix, while
 * `app.localhost` / `admin.localhost` mirror production's host split and must
 * link to each *other*, not to production. Only a real domain gets the
 * `hearthscale.com` origins.
 */
function siblingHref(location: Location, subdomain: 'app' | 'admin', production: string): string {
  const surface = webSurface(location.hostname);
  if (surface === 'local') return `${location.origin}/${subdomain}`;
  if (location.hostname.endsWith('.localhost')) {
    return `${location.protocol}//${subdomain}.localhost${location.port ? `:${location.port}` : ''}/`;
  }
  return `${production}/`;
}

/** The product. Marketing's "log in", and the admin console's way back. */
export function appHomeHref(location: Location = window.location): string {
  return siblingHref(location, 'app', PRODUCTION_APP_ORIGIN);
}

/** The admin console, linked from the app's account menu. */
export function adminHomeHref(location: Location = window.location): string {
  return siblingHref(location, 'admin', PRODUCTION_ADMIN_ORIGIN);
}

/** `/app/chat/123` -> `/chat/123`; `/app` and `/app/` -> `/`. */
export function cleanLegacyAppPath(pathname: string): string {
  const suffix = pathname.slice('/app'.length);
  return suffix === '' || suffix === '/' ? '/' : suffix;
}
