/**
 * The network of views. A view's sandbox proxy loads as
 * `hs-view://<app>/sandbox.html?view=<id>`, an origin per app, and its
 * answer carries the view's content security policy as a header, which
 * the view's document inherits: the daemon's origin for scripts, styles,
 * pictures, fonts and media, WebAssembly, workers from `blob:`, and the
 * hosts its app declares. A request filter on every session that frames
 * views is the enforcement that holds whatever policy a document carries:
 * a request from inside a proxy reaches the daemon's origin for those
 * resources and the hosts the view's app declares, and nothing else. The
 * offline switch, a preference of this client, takes every declared host
 * away from every view at once.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ipcMain,
  type BrowserWindow,
  type OnBeforeRequestListenerDetails,
  type Session,
  type WebFrameMain,
} from 'electron';
import { APP_ID_PATTERN, type ViewPolicy } from '@hearthscale/contract';
import type { Daemon } from './daemon.ts';

const SCHEME = 'hs-view';

/** What a view reaches while no host is declared, or while offline. */
const NOTHING: ViewPolicy = {
  connectDomains: [],
  resourceDomains: [],
  frameDomains: [],
  permissions: [],
};

/** The request types a view loads from the daemon's origin. */
const FROM_DAEMON = new Set(['script', 'stylesheet', 'image', 'font', 'media']);

/** The view a proxy address names, or null for any other address. */
function viewOf(url: string): { app: string; view: string } | null {
  if (!url.startsWith(`${SCHEME}://`)) return null;
  const parsed = new URL(url);
  const view = parsed.searchParams.get('view');
  if (!APP_ID_PATTERN.test(parsed.hostname) || parsed.pathname !== '/sandbox.html' || !view) {
    return null;
  }
  return { app: parsed.hostname, view };
}

/** The view whose proxy holds a frame: the frame itself, or the nearest
 *  ancestor that is a proxy. */
function viewAbove(frame: WebFrameMain | null | undefined): { app: string; view: string } | null {
  for (let at = frame; at; at = at.parent) {
    const view = viewOf(at.url);
    if (view) return view;
  }
  return null;
}

/** Whether a source expression of a policy matches an address: a scheme
 *  alone, or a scheme, a host or a `*.` wildcard over hosts, and the port
 *  it names, `*` for any port, or else the scheme's own. */
function matches(source: string, url: URL): boolean {
  if (/^[a-z][a-z0-9+.-]*:$/.test(source)) return url.protocol === source;
  const at = /^([a-z][a-z0-9+.-]*:)\/\/(\*\.)?([^:/]+)(?::(\d+|\*))?$/.exec(source);
  if (!at) return false;
  const [, scheme, wildcard, host, port] = at;
  if (url.protocol !== scheme) return false;
  if (port !== undefined && port !== '*' && url.port !== port) return false;
  if (port === undefined && url.port !== '') return false;
  return wildcard ? url.hostname.endsWith(`.${host}`) : url.hostname === host;
}

/** The sources of a policy a request of one type is held to. */
function sourcesFor(policy: ViewPolicy, type: string): string[] {
  if (type === 'xhr' || type === 'webSocket' || type === 'ping') return policy.connectDomains;
  if (type === 'subFrame') return policy.frameDomains;
  return policy.resourceDomains;
}

/** The policy header of a view's proxy, which the view's document
 *  inherits. */
function policyHeader(daemon: string, policy: ViewPolicy): string {
  const resources = policy.resourceDomains.join(' ');
  const listed = (sources: string[]) => (sources.length > 0 ? sources.join(' ') : "'none'");
  return [
    "default-src 'none'",
    `script-src 'unsafe-inline' 'wasm-unsafe-eval' ${daemon} ${resources}`,
    `style-src 'unsafe-inline' ${daemon} ${resources}`,
    `img-src ${daemon} data: blob: ${resources}`,
    `font-src ${daemon} data: ${resources}`,
    `media-src ${daemon} data: blob: ${resources}`,
    `connect-src ${listed(policy.connectDomains)}`,
    'worker-src blob:',
    `frame-src ${listed(policy.frameDomains)}`,
    "form-action 'none'",
  ]
    .map((directive) => directive.trimEnd())
    .join('; ');
}

export class ViewNetwork {
  /** The policy each view's proxy loaded with, by app and view. */
  private readonly policies = new Map<string, ViewPolicy>();
  private offline: boolean;
  private readonly file: string;

  constructor(
    private readonly options: {
      daemon: Daemon;
      window: BrowserWindow;
      /** The folder of the design system's view-host pages. */
      pages: string;
      /** The client's own data folder, which keeps the offline switch. */
      dataDir: string;
    },
  ) {
    this.file = join(options.dataDir, 'views.json');
    this.offline = this.readOffline();
    ipcMain.handle('hs:views:offline', () => this.offline);
    ipcMain.handle('hs:views:set-offline', async (event, on: unknown) => {
      if (event.sender !== options.window.webContents || typeof on !== 'boolean') return;
      this.offline = on;
      await writeFile(this.file, JSON.stringify({ offline: on }));
    });
  }

  private readOffline(): boolean {
    try {
      return (
        (JSON.parse(readFileSync(this.file, 'utf8')) as { offline?: unknown }).offline === true
      );
    } catch {
      return false;
    }
  }

  private daemonOrigin(): string | null {
    const state = this.options.daemon.current();
    return state.kind === 'running' ? state.url : null;
  }

  /** What a view reaches now: its app's policy, or nothing while offline. */
  private reach(app: string, view: string): ViewPolicy {
    const policy = this.policies.get(`${app}\n${view}`) ?? NOTHING;
    return this.offline ? { ...NOTHING, permissions: policy.permissions } : policy;
  }

  /** Serves the views' proxy on a session and holds every request of the
   *  views it frames to their policy. */
  serve(session: Session): void {
    session.protocol.handle(SCHEME, (request) => this.proxy(request));
    session.webRequest.onBeforeRequest((details, callback) =>
      callback({ cancel: !this.admits(details) }),
    );
  }

  /** The proxy document of one view, with the view's policy as its
   *  header. */
  private async proxy(request: Request): Promise<Response> {
    const named = viewOf(request.url);
    const daemon = this.daemonOrigin();
    const client = this.options.daemon.windowClient(this.options.window.webContents);
    if (!named) return new Response('not here', { status: 404 });
    if (!daemon || !client) return new Response('the platform is not running', { status: 503 });
    const policy = await client.views.policy(named.app, named.view).catch(() => null);
    if (!policy) return new Response('no such view', { status: 404 });
    this.policies.set(`${named.app}\n${named.view}`, policy);
    const html = await readFile(join(this.options.pages, 'sandbox.html'), 'utf8');
    return new Response(html, {
      headers: {
        'content-type': 'text/html',
        'cache-control': 'no-store',
        'content-security-policy': policyHeader(daemon, this.reach(named.app, named.view)),
      },
    });
  }

  /** Whether a request may go: anything outside a view's proxy, and from
   *  inside one the daemon's resources and the declared hosts. */
  private admits(details: OnBeforeRequestListenerDetails): boolean {
    const view = viewAbove(details.frame);
    if (!view) return true;
    const url = new URL(details.url);
    if (url.protocol === `${SCHEME}:` || url.protocol === 'data:' || url.protocol === 'blob:') {
      return true;
    }
    if (url.origin === this.daemonOrigin()) return FROM_DAEMON.has(details.resourceType);
    const sources = sourcesFor(this.reach(view.app, view.view), details.resourceType);
    return sources.some((source) => matches(source, url));
  }
}
