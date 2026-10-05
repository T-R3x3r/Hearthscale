/**
 * Views: the `ui://` resources an app declares, the instances a window
 * hosts, and the calls a hosted view makes. A resource is the view's
 * packaged entry wrapped in a document that reaches the design system
 * and the MCP Apps SDK from this daemon and nothing else. An instance is
 * one view a window hosts for one tool result of one session; the view
 * calls its app's offered tools through it, with the host app as the
 * caller and itself on the chain, reads the assets the session
 * references and the resources its source serves, and writes and watches
 * the files opened in its app. The instance id stays with the window that minted it: a
 * view never holds a token. A view's call runs under the result the view
 * renders, in that result's session.
 */
import { readFile } from 'node:fs/promises';
import { Hono } from 'hono';
import { APP_ID_PATTERN } from '@hearthscale/contract';
import type { AppCatalogue } from '../apps/catalogue.ts';
import type { Attachments } from '../authority/tokens.ts';
import type { AuthorityLog } from '../authority/log.ts';
import { Refusal, refusing, scoped, type Variables } from '../authority/principals.ts';
import type { Capabilities } from '../capabilities/index.ts';
import type { McpSources } from '../connectors/sources.ts';
import type { Dispatcher, Invocation } from '../harness/dispatch.ts';
import type { AssetStore } from '../session/assets.ts';
import { shortId } from '../session/store/ids.ts';
import type { SessionStore } from '../session/store/store.ts';
import { fileUnder } from './realm.ts';

export interface ViewRoutesOptions {
  apps: AppCatalogue;
  attachments: Attachments;
  authority: AuthorityLog;
  store: SessionStore;
  assets: AssetStore;
  capabilities: Capabilities;
  dispatcher: Dispatcher;
  /** The MCP servers whose `ui://` views a source serves. */
  mcp: McpSources;
}

/** Where the host writes its look into a view's document before the first
 *  paint; the script after it follows the host's changes of scheme and
 *  look. */
const APPEARANCE = `<!--hearthscale:appearance-->
<script>addEventListener('message', (event) => {
  const message = event.data;
  if (event.source !== parent || !message || message.method !== 'ui/notifications/host-context-changed') return;
  const context = message.params || {};
  const root = document.documentElement;
  if (context.theme === 'light' || context.theme === 'dark') {
    root.dataset.theme = context.theme;
    root.style.colorScheme = context.theme;
  }
  const look = context['hearthscale/appearance'];
  const sheet = document.getElementById('hs-appearance');
  if (typeof look === 'string' && sheet) sheet.textContent = look;
});</script>`;

/** The document a view's entry runs in: the design system's sheet and
 *  the SDK from this daemon, the host's look, the entry inlined, and a
 *  policy that reaches this daemon for resources and nothing for
 *  connections. */
function resourceDocument(origin: string, title: string, entry: string): string {
  const importMap = JSON.stringify({
    imports: { '@modelcontextprotocol/ext-apps': `${origin}/ui/mcp-apps.js` },
  });
  const csp = [
    "default-src 'none'",
    `script-src 'unsafe-inline' ${origin}`,
    `style-src 'unsafe-inline' ${origin}`,
    `img-src ${origin} data: blob:`,
    `font-src ${origin} data:`,
    "connect-src 'none'",
    "frame-src 'none'",
  ].join('; ');
  return `<!doctype html>
<html class="hs-shell hs-view"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<title>${title}</title>
<link rel="stylesheet" href="${origin}/ui/ui.css">
${APPEARANCE}
<style>html,body{margin:0;background:transparent}</style>
<script type="importmap">${importMap}</script>
</head><body>
<script type="module">${entry.replace(/<\/script/gi, '<\\/script')}</script>
</body></html>`;
}

export function viewRoutes(options: ViewRoutesOptions): Hono<{ Variables: Variables }> {
  const { apps, attachments, store, assets, capabilities, dispatcher, mcp } = options;
  const app = new Hono<{ Variables: Variables }>();

  /** The view an app declares under an id, or a refusal. */
  const declared = (appId: string, viewId: string) => {
    const manifest = APP_ID_PATTERN.test(appId) ? apps.manifest(appId) : null;
    const view = manifest?.capabilities?.views?.find((v) => v.id === viewId);
    if (!manifest || !view) throw new Refusal('not-found', `${appId} declares no view ${viewId}`);
    return { manifest, view };
  };

  /** A `ui://` view a source's MCP server serves, or a refusal. */
  const served = async (source: string, uri: string) => {
    const view = await refusing('unavailable', () => mcp.view(source, uri));
    if (!view) throw new Refusal('not-found', `${source} serves no view ${uri}`);
    return view;
  };

  app.get('/views/:app/:view', scoped('surface'), async (c) => {
    const appId = c.req.param('app');
    if (c.req.param('view').startsWith('ui://')) {
      const view = await served(appId, c.req.param('view'));
      return c.body(view.html, 200, { 'content-type': 'text/html;profile=mcp-app' });
    }
    const { manifest, view } = declared(appId, c.req.param('view'));
    const entry = await fileUnder(apps.dir(appId)!, view.entry);
    if (!entry) throw new Refusal('not-found', `${appId} has no file ${view.entry}`);
    const origin = new URL(c.req.url).origin;
    const html = resourceDocument(
      origin,
      `${manifest.name}: ${view.title}`,
      entry.toString('utf8'),
    );
    return c.body(html, 200, { 'content-type': 'text/html;profile=mcp-app' });
  });

  /** A window hosts one view for one tool result: the instance the host
   *  names on the view's behalf, the placements the view declares, and
   *  its title. */
  app.post('/views/instances', scoped('surface'), async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      app?: unknown;
      view?: unknown;
      session?: unknown;
      call?: unknown;
    };
    if (typeof body.app !== 'string' || typeof body.view !== 'string')
      throw new Refusal('invalid', 'app and view name the view');
    if (typeof body.session !== 'string' || typeof body.call !== 'string')
      throw new Refusal('invalid', 'session and call name the tool result the view renders');
    const view = body.view.startsWith('ui://')
      ? await served(body.app, body.view).then((v) => ({ title: v.title, sizes: v.modes }))
      : declared(body.app, body.view).view;
    const summary = store.summary(body.session);
    if (!summary) throw new Refusal('not-found', 'no such session');
    const entries = await store.entries(body.session);
    const result = entries?.find(
      (e) =>
        e.type === 'tool.result' &&
        e.callId === body.call &&
        e.view !== undefined &&
        e.view.app === body.app &&
        e.view.id === body.view,
    );
    if (!result) throw new Refusal('refused', 'the session holds no result that renders this view');
    const caller = c.get('caller');
    const minted = attachments.mintView(caller.attachment.id, {
      app: body.app,
      host: summary.app,
      session: body.session,
      call: body.call,
    });
    if (!minted) throw new Refusal('unauthorized', 'the attachment has ended');
    await options.authority.append(caller.principal, {
      type: 'token.minted',
      kind: 'view',
      app: body.app,
    });
    return c.json({ instance: minted.instance, sizes: view.sizes, title: view.title }, 201);
  });

  /** The instance a window names, or a refusal for one it does not host. */
  const instanceOf = (c: { get(key: 'caller'): Variables['caller'] }, raw: unknown) => {
    const caller = c.get('caller');
    const view = typeof raw === 'string' ? attachments.viewOf(caller.attachment.id, raw) : null;
    if (!view) throw new Refusal('not-found', 'this window hosts no such view');
    return view;
  };

  /** A hosted view calls one of its app's offered tools. A tool that
   *  changes something or reaches out runs only on a click inside the
   *  view. */
  app.post('/views/calls', scoped('surface'), async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      instance?: unknown;
      name?: unknown;
      input?: unknown;
      activation?: unknown;
    };
    const view = instanceOf(c, body.instance);
    if (typeof body.name !== 'string' || !body.name)
      throw new Refusal('invalid', 'name is required');
    const input =
      body.input && typeof body.input === 'object' && !Array.isArray(body.input)
        ? (body.input as Record<string, unknown>)
        : {};
    const name = `${view.app}_${body.name}`;
    const entry = capabilities.resolve(view.host, name);
    if (!entry || entry.source !== view.app)
      throw new Refusal('not-found', `${view.app} offers no tool ${body.name}`);
    const raw = body.activation;
    const activation =
      raw && typeof raw === 'object' && !Array.isArray(raw)
        ? (() => {
            const label = (raw as { label?: unknown }).label;
            return typeof label === 'string' && label.trim()
              ? { label: label.trim().slice(0, 200) }
              : {};
          })()
        : null;
    if ((entry.mutating || entry.outbound) && !activation) {
      throw new Refusal(
        'refused',
        `${body.name} changes something or reaches out; it runs on a click inside the view`,
      );
    }
    const summary = store.summary(view.session);
    const entries = await store.entries(view.session);
    const rendered = entries?.find((e) => e.type === 'tool.result' && e.callId === view.call);
    if (!summary || rendered?.type !== 'tool.result')
      throw new Refusal('not-found', 'the result this view renders is gone');
    const prepared = entries?.find((e) => e.type === 'call.prepared' && e.callId === view.call);
    const openedPath =
      prepared?.type === 'call.prepared' ? mcp.pathOf(view.app, prepared.arguments) : null;
    const invocation: Invocation = {
      id: shortId(),
      under: view.call,
      app: view.host,
      caller: view.host,
      chain: [
        { kind: 'app', id: view.host },
        { kind: 'view', id: view.app, host: view.host },
      ],
      depth: 1,
      origin: 'view',
      session: {
        id: view.session,
        turn: rendered.turn,
        authoritySession: summary.authoritySession,
      },
      signal: new AbortController().signal,
      ...(activation && { activation }),
      ...(openedPath && { openedPath }),
    };
    const settled = await dispatcher.callNamed(invocation, name, input);
    return c.json({
      content: settled.content,
      ...(settled.structured && { structured: settled.structured }),
      isError: settled.isError,
    });
  });

  /** An asset the owning session references, as a view's resource read
   *  takes it: its media type and its bytes in base64. */
  app.get('/views/assets/:instance/:id', scoped('surface'), async (c) => {
    const view = instanceOf(c, c.req.param('instance'));
    const id = c.req.param('id');
    const held = assets.get(id);
    if (!held || !assets.held(id, { kind: 'session', id: view.session }))
      throw new Refusal('not-found', 'the session references no such asset');
    const bytes = await readFile(assets.path(id));
    return c.json({ mediaType: held.mediaType, blob: bytes.toString('base64') });
  });

  /** A hosted view's `resources/read` of an address its source serves:
   *  a file opened in its app, or a resource of its app's MCP servers. */
  app.post('/views/resources/read', scoped('surface'), async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      instance?: unknown;
      uri?: unknown;
      meta?: unknown;
    };
    const view = instanceOf(c, body.instance);
    const { uri, meta } = body;
    if (typeof uri !== 'string') throw new Refusal('invalid', 'uri names the resource');
    if (meta !== undefined && (typeof meta !== 'object' || meta === null || Array.isArray(meta)))
      throw new Refusal('invalid', 'meta is an object');
    return c.json(await mcp.read(view.app, uri, meta as Record<string, unknown> | undefined));
  });

  /** A hosted view's `openai/resources/write` of a file opened in its
   *  app. */
  app.post('/views/resources/write', scoped('surface'), async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const view = instanceOf(c, body.instance);
    const { uri, ifMatch, text, blob } = body;
    if (typeof uri !== 'string') throw new Refusal('invalid', 'uri names the file');
    if (ifMatch !== undefined && typeof ifMatch !== 'string')
      throw new Refusal('invalid', 'ifMatch is an ETag');
    if ((typeof text === 'string') === (typeof blob === 'string'))
      throw new Refusal('invalid', 'the bytes are one of text and blob');
    const version = typeof ifMatch === 'string' ? { ifMatch } : {};
    return c.json(
      await mcp.write(
        view,
        typeof text === 'string'
          ? { uri, ...version, text }
          : { uri, ...version, blob: blob as string },
      ),
    );
  });

  /** A hosted view's `resources/subscribe` and `resources/unsubscribe` of
   *  a file opened in its app; each change is `view.resource.updated`. */
  for (const verb of ['subscribe', 'unsubscribe'] as const) {
    app.post(`/views/resources/${verb}`, scoped('surface'), async (c) => {
      const body = (await c.req.json().catch(() => ({}))) as { instance?: unknown; uri?: unknown };
      const view = instanceOf(c, body.instance);
      if (typeof body.uri !== 'string') throw new Refusal('invalid', 'uri names the file');
      if (verb === 'subscribe') await mcp.subscribe(view, body.uri);
      else mcp.unsubscribe(view, body.uri);
      return c.json({});
    });
  }

  return app;
}
