const PRODUCTION_APP_ORIGIN = 'https://app.hearthscale.com';

type WebSurface = 'app' | 'local' | 'marketing';

/**
 * The production hostname is the product namespace, so its routes do not need
 * an additional `/app` prefix. `app.localhost` mirrors that shape for local
 * work that needs to exercise the canonical URLs. Both hosts are served by the
 * same container, and the session cookie is scoped to the apex.
 */
function webSurface(hostname: string): WebSurface {
  if (hostname === 'app.hearthscale.com' || hostname === 'app.localhost') return 'app';
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]') {
    return 'local';
  }
  return 'marketing';
}

/**
 * The product, from the marketing site: its "log in" link.
 *
 * Three cases, and the middle one is the easy one to get wrong: a bare
 * `localhost` runs every surface on one origin under a path prefix, while
 * `app.localhost` mirrors production's host split and must link to the
 * `app.localhost` origin, not to production. Only a real domain gets the
 * `hearthscale.com` origin.
 */
export function appHomeHref(location: Location = window.location): string {
  const surface = webSurface(location.hostname);
  if (surface === 'local') return `${location.origin}/app`;
  if (location.hostname.endsWith('.localhost')) {
    return `${location.protocol}//app.localhost${location.port ? `:${location.port}` : ''}/`;
  }
  return `${PRODUCTION_APP_ORIGIN}/`;
}
