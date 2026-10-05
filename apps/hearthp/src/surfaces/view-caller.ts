/**
 * A view's calls on the platform. The window that hosts a view calls on
 * its behalf under `/view/<instance>`, with its own attachment; the view
 * never holds a token. Behind the prefix the view acts as its app's realm
 * in that window: the routes it reaches answer its app's own sessions,
 * projects, store, folders, files, repositories, models, jobs and
 * terminals, a terminal line it types goes at its app's level, and the
 * log names the app. It reaches only the routes of the extensions its app
 * names in `uses`.
 */
import type { MiddlewareHandler } from 'hono';
import type { Uses } from '@hearthscale/contract';
import type { AppCatalogue } from '../apps/catalogue.ts';
import { Refusal, type Variables } from '../authority/principals.ts';
import type { Attachments } from '../authority/tokens.ts';

/** The prefix a window's calls for one of its views carry. */
export const VIEW_PREFIX = '/view/:instance';

const ID = '[^/]+';

/** Each route a view reaches, by method and path, with the `uses` entry
 *  that gates it. */
const VIEW_ROUTES: [method: string, path: RegExp, uses: Uses][] = [
  ['GET', /^\/sessions$/, 'sessions'],
  ['POST', /^\/sessions$/, 'sessions'],
  ['PATCH', new RegExp(`^/sessions/${ID}$`), 'sessions'],
  ['DELETE', new RegExp(`^/sessions/${ID}$`), 'sessions'],
  ['POST', new RegExp(`^/sessions/${ID}/fork$`), 'sessions'],
  ['GET', new RegExp(`^/sessions/${ID}/entries$`), 'sessions'],
  ['POST', new RegExp(`^/sessions/${ID}/events$`), 'sessions'],
  ['GET', /^\/projects$/, 'sessions'],
  ['POST', /^\/projects$/, 'sessions'],
  ['PATCH', new RegExp(`^/projects/${ID}$`), 'sessions'],
  ['DELETE', new RegExp(`^/projects/${ID}$`), 'sessions'],
  ['GET', new RegExp(`^/apps/${ID}/store/${ID}$`), 'store'],
  ['PUT', new RegExp(`^/apps/${ID}/store/${ID}$`), 'store'],
  ['DELETE', new RegExp(`^/apps/${ID}/store/${ID}$`), 'store'],
  ['GET', new RegExp(`^/apps/${ID}/environment$`), 'roots'],
  ['GET', /^\/fs\/(list|read|raw)$/, 'roots'],
  ['GET', /^\/vcs\/(repo|refs|diff|file)$/, 'roots'],
  ['POST', /^\/models\/complete$/, 'models'],
  ['POST', /^\/models\/jobs$/, 'jobs'],
  ['GET', new RegExp(`^/models/jobs/${ID}$`), 'jobs'],
  ['POST', new RegExp(`^/models/jobs/${ID}/cancel$`), 'jobs'],
  ['POST', /^\/terminals$/, 'terminals'],
  ['GET', new RegExp(`^/terminals/${ID}/stream$`), 'terminals'],
  ['POST', new RegExp(`^/terminals/${ID}/(write|resize)$`), 'terminals'],
  ['DELETE', new RegExp(`^/terminals/${ID}$`), 'terminals'],
];

/** Makes the caller of a call under `VIEW_PREFIX` the view it names: one
 *  the calling window hosts, calling a route its app's `uses` opens. */
export function viewCaller(
  attachments: Attachments,
  apps: AppCatalogue,
): MiddlewareHandler<{ Variables: Variables }> {
  return async (c, next) => {
    const caller = c.get('caller');
    if (caller.scope !== 'surface') {
      throw new Refusal('scope', 'a view calls only through the window that hosts it');
    }
    const instance = c.req.param('instance') ?? '';
    const view = attachments.viewOf(caller.attachment.id, instance);
    if (!view) throw new Refusal('not-found', 'this window hosts no such view');
    const path = c.req.path.slice(`/view/${instance}`.length);
    const route = VIEW_ROUTES.find(
      ([method, pattern]) => method === c.req.method && pattern.test(path),
    );
    if (!route) throw new Refusal('not-found', `a view reaches no ${c.req.method} ${path}`);
    const uses = route[2];
    if (!apps.manifest(view.app)?.uses?.includes(uses)) {
      throw new Refusal('refused', `the app does not name "${uses}" in "uses"`);
    }
    c.set('caller', {
      scope: 'realm',
      principal: { kind: 'app', id: view.app },
      attachment: caller.attachment,
      realm: { app: view.app, view: instance },
    });
    return next();
  };
}
