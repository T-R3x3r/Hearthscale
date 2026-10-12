import { createHash } from 'node:crypto';
import { config } from './config.js';

/**
 * The Content Security Policy of every page the api serves: the site's
 * built pages, the Marketplace's live pages and the pages the api draws
 * itself. Scripts are the site's own files and the page's
 * inline scripts by hash; styles are the site's own and inline, which the
 * server render's `style` attributes, the highlighted code and the Mermaid
 * diagrams need; pictures also come from `data:` addresses in the
 * stylesheet and from any `https:` host, where a listing's icon, screenshots
 * and README pictures live. Requests go to the api and to the PostHog host
 * the website analytics send to.
 */
export function contentSecurityPolicy(inlineScripts: string[]): string {
  const hashes = inlineScripts.map(
    (script) => `'sha256-${createHash('sha256').update(script).digest('base64')}'`,
  );
  return [
    "default-src 'self'",
    `script-src 'self' ${hashes.join(' ')}`.trim(),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https:",
    `connect-src 'self' ${posthogSources().join(' ')}`.trim(),
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/** The text of every inline script of a page that runs, the ones with no
 *  attributes; a data block names its type and is never run. */
export function inlineScriptsOf(html: string): string[] {
  return [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1]!);
}

/** The hosts posthog-js sends to: the ingest host and, for PostHog Cloud
 *  EU, the assets host its remote settings come from. Another host, such
 *  as the local stand-in, serves both itself. */
function posthogSources(): string[] {
  const host = config.posthog.host;
  if (host === '') return [];
  return host === 'https://eu.i.posthog.com' ? [host, 'https://eu-assets.i.posthog.com'] : [host];
}
