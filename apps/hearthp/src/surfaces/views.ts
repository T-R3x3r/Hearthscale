/**
 * Views: the `ui://` resources an app declares or its MCP servers serve,
 * what a view may reach, the instances a window hosts, the calls a hosted
 * view makes, and the context it pushes. A resource is the view's
 * packaged entry wrapped in a document that loads the design system and
 * the MCP Apps SDK from this daemon, or the document an MCP server
 * serves; the host frames it under the policy `viewPolicy` answers. An
 * instance is one view a window hosts for one tool result of one session;
 * the view calls its app's offered tools and the ones only its app's
 * screens call through it, with the host app as the caller and itself on
 * the chain, reads the assets the session
 * references and the resources its source serves, and writes and watches
 * the files opened in its app. The instance id stays with the window that minted it: a
 * view never holds a token. A view's call runs under the result the view
 * renders, in that result's session. Each block a view pushes is a chip
 * of the window that hosts it, until the person removes it or it rides
 * the window's next message; once the person removed a chip of a view,
 * the view adds none until the person acts in it.
 */
import { readFile } from 'node:fs/promises';
import { Hono } from 'hono';
import {
  APP_ID_PATTERN,
  type Content,
  type ContextChip,
  type ContextPart,
  type Manifest,
  type ModelContextState,
  type Placement,
  type PlatformEvent,
  policyCovers,
  toolFact,
  type UserPart,
  type ViewPolicy,
  type ViewSize,
  VIEW_ASSET_SCHEME,
  VIEW_RAW_BYTES,
} from '@hearthscale/contract';
import type { AppCatalogue } from '../apps/catalogue.ts';
import type { AppSettings } from '../apps/settings.ts';
import type { Attachments, ViewInstance } from '../authority/tokens.ts';
import type { AuthorityLog } from '../authority/log.ts';
import { Refusal, refusing, scoped, type Variables } from '../authority/principals.ts';
import type { Capabilities } from '../capabilities/index.ts';
import type { McpView } from '../connectors/server.ts';
import type { McpSources } from '../connectors/sources.ts';
import type { Dispatcher, Invocation } from '../harness/dispatch.ts';
import type { AssetStore } from '../session/assets.ts';
import type { EventBus } from '../session/bus.ts';
import { shortId } from '../session/store/ids.ts';
import type { SessionStore } from '../session/store/store.ts';
import type { TurnRunner } from '../session/turn.ts';
import type { Surface } from '../surface/surface.ts';
import { fileUnder } from './public.ts';

export interface ViewRoutesOptions {
  apps: AppCatalogue;
  attachments: Attachments;
  authority: AuthorityLog;
  store: SessionStore;
  assets: AssetStore;
  capabilities: Capabilities;
  dispatcher: Dispatcher;
  contexts: ViewContexts;
  settings: AppSettings;
  turns: TurnRunner;
  bus: EventBus;
  surface: Surface;
  /** The MCP servers whose `ui://` views a source serves. */
  mcp: McpSources;
}

/** The most one update of a view's context may carry, in characters of
 *  its JSON. */
const CONTEXT_CHARS = 8 * 1024 * 1024;

/** The longest chip label kept. */
const TITLE_CHARS = 200;

/** How long a click keeps a frame's user activation in Chromium. A click
 *  in a view before the person removed its chip still counts within this
 *  time after the removal, so the view's context comes back only on an
 *  update this long after it. */
const ACTIVATION_MS = 5000;

type Block = ContextChip['block'];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A content block of an update, checked: text, a picture or a sound in
 *  base64, a resource link, or an embedded resource of text or base64. */
function checkedBlock(value: unknown, at: number): Block {
  const fault = (what: string) => new Refusal('invalid', `content block ${at + 1} ${what}`);
  if (!isObject(value) || typeof value.type !== 'string') throw fault('has no type');
  switch (value.type) {
    case 'text':
      if (typeof value.text !== 'string') throw fault('has no text');
      break;
    case 'image':
    case 'audio':
      if (typeof value.data !== 'string' || typeof value.mimeType !== 'string')
        throw fault('needs data and mimeType');
      break;
    case 'resource_link':
      if (typeof value.uri !== 'string') throw fault('has no uri');
      break;
    case 'resource': {
      const resource = value.resource;
      if (
        !isObject(resource) ||
        typeof resource.uri !== 'string' ||
        (typeof resource.text !== 'string' && typeof resource.blob !== 'string')
      ) {
        throw fault('needs a resource with a uri and its text or blob');
      }
      break;
    }
    default:
      throw fault(`is of a type the host does not take: ${value.type}`);
  }
  return value as Block;
}

/** The label a block names for its chip. */
function titleOf(block: Block): string | undefined {
  const meta = block._meta;
  const title = isObject(meta) ? meta['openai/title'] : undefined;
  return typeof title === 'string' && title.trim() ? title.trim().slice(0, TITLE_CHARS) : undefined;
}

/** The chips each window holds, in the order the views pushed them, the
 *  id of each view's last update, and the views whose chip the person
 *  removed, by their window. */
export class ViewContexts {
  private readonly chips = new Map<string, ContextChip[]>();
  private readonly updates = new Map<string, string>();
  private readonly muted = new Map<string, { attachment: string; at: number }>();

  constructor(
    private readonly options: {
      attachments: Attachments;
      assets: AssetStore;
      emit(event: PlatformEvent): void;
    },
  ) {}

  /** A view's update: its blocks, and its structured content as one more
   *  chip, replace the chips it pushed before. A view whose chip the person
   *  removed changes nothing until an update a click inside it started. */
  update(
    view: ViewInstance,
    blocks: Block[],
    structured: Record<string, unknown> | undefined,
    activation: boolean,
  ): { updateId: string; state: ModelContextState } {
    if (!this.heard(view, activation)) {
      return {
        updateId: this.updates.get(view.instance) ?? shortId(),
        state: this.state(view.attachment, view.instance),
      };
    }
    const updateId = shortId();
    this.chips.set(
      view.attachment,
      (this.chips.get(view.attachment) ?? []).filter((c) => c.instance !== view.instance),
    );
    this.updates.set(view.instance, updateId);
    this.add(
      view,
      [...blocks, ...(structured ? [{ type: 'structured', structuredContent: structured }] : [])],
      activation,
    );
    return { updateId, state: this.state(view.attachment, view.instance) };
  }

  /** More chips of a view, after the ones it holds; none from a view whose
   *  chip the person removed, until a click inside it started them. */
  add(view: ViewInstance, blocks: Block[], activation: boolean): void {
    if (!this.heard(view, activation)) return;
    if (!this.updates.has(view.instance)) this.updates.set(view.instance, shortId());
    const chip = (block: Block): ContextChip => {
      const title = titleOf(block);
      return {
        id: shortId(),
        app: view.app,
        instance: view.instance,
        ...(title && { title }),
        block,
      };
    };
    this.chips.set(view.attachment, [
      ...(this.chips.get(view.attachment) ?? []),
      ...blocks.map(chip),
    ]);
    this.tell(view.attachment, view.instance);
  }

  /** The chips a window holds, of views it still hosts. */
  list(attachment: string): ContextChip[] {
    const live = (this.chips.get(attachment) ?? []).filter(
      (c) => this.options.attachments.viewOf(attachment, c.instance) !== null,
    );
    this.chips.set(attachment, live);
    return live;
  }

  /** The person removes one chip; false when the window holds none by
   *  that id. */
  remove(attachment: string, id: string): boolean {
    const held = this.list(attachment);
    const gone = held.find((c) => c.id === id);
    if (!gone) return false;
    this.chips.set(
      attachment,
      held.filter((c) => c !== gone),
    );
    this.muted.set(gone.instance, { attachment, at: Date.now() });
    this.tell(attachment, gone.instance);
    return true;
  }

  /** Whether a view's context is taken: always, but from a view whose
   *  chip the person removed, only once the person acts in it again. */
  private heard(view: ViewInstance, activation: boolean): boolean {
    const muted = this.muted.get(view.instance);
    if (!muted) return true;
    if (!activation || Date.now() - muted.at < ACTIVATION_MS) return false;
    this.muted.delete(view.instance);
    return true;
  }

  /** Every chip a window holds, as the parts of the message it sends to a
   *  session; the chips are gone after. A picture, a sound or a file
   *  becomes an asset of that session. */
  async take(attachment: string, session: string): Promise<ContextPart[]> {
    const held = this.list(attachment);
    if (held.length === 0) return [];
    const parts: ContextPart[] = [];
    for (const chip of held) {
      parts.push({
        kind: 'context',
        app: chip.app,
        ...(chip.title && { title: chip.title }),
        content: await this.contentOf(chip, session),
      });
    }
    this.chips.delete(attachment);
    for (const instance of new Set(held.map((c) => c.instance))) this.tell(attachment, instance);
    return parts;
  }

  ended(attachment: string): void {
    for (const chip of this.chips.get(attachment) ?? []) this.updates.delete(chip.instance);
    this.chips.delete(attachment);
    for (const [instance, muted] of this.muted) {
      if (muted.attachment === attachment) this.muted.delete(instance);
    }
  }

  /** What a view's `openai/modelContext` holds: its last update's id and
   *  the blocks of its chips that are left; null when none is left. */
  private state(attachment: string, instance: string): ModelContextState {
    const own = (this.chips.get(attachment) ?? []).filter((c) => c.instance === instance);
    const updateId = this.updates.get(instance);
    if (own.length === 0 || !updateId) return null;
    const structured = own.find((c) => c.block.type === 'structured');
    return {
      updateId,
      content: own.filter((c) => c !== structured).map((c) => c.block),
      ...(structured && {
        structuredContent: structured.block.structuredContent as Record<string, unknown>,
      }),
    };
  }

  private tell(attachment: string, instance: string): void {
    this.options.emit({
      type: 'view.context',
      to: attachment,
      instance,
      state: this.state(attachment, instance),
    });
  }

  /** A chip as the content of a message's part. */
  private async contentOf(chip: ContextChip, session: string): Promise<Content> {
    const { block } = chip;
    const kept = async (base64: string, mediaType: string, name: string): Promise<Content> => {
      const asset = await this.options.assets.publish(
        Buffer.from(base64, 'base64'),
        mediaType,
        { kind: 'session', id: session },
        name,
      );
      return { kind: 'asset', asset: asset.id, mediaType, name };
    };
    switch (block.type) {
      case 'text':
        return { kind: 'text', text: block.text as string };
      case 'image':
      case 'audio':
        return kept(
          block.data as string,
          block.mimeType as string,
          chip.title ?? (block.type === 'image' ? 'picture' : 'sound'),
        );
      case 'resource_link':
        return {
          kind: 'resource_link',
          uri: block.uri as string,
          ...(typeof block.name === 'string' && { name: block.name }),
        };
      case 'resource': {
        const resource = block.resource as {
          uri: string;
          text?: string;
          blob?: string;
          mimeType?: string;
        };
        if (resource.text !== undefined) return { kind: 'text', text: resource.text };
        return kept(
          resource.blob!,
          resource.mimeType ?? 'application/octet-stream',
          chip.title ?? resource.uri,
        );
      }
      default:
        return { kind: 'text', text: JSON.stringify(block.structuredContent) };
    }
  }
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

/** The document a view's entry runs in: the kit (the design system's
 *  sheet with its tokens and `hs-*` classes, and the Remix Icon font with
 *  its `ri-*` classes) and the SDK from this daemon, the host's look, and
 *  the entry inlined. The host frames it under the policy `viewPolicy`
 *  answers. */
function resourceDocument(origin: string, title: string, entry: string): string {
  const importMap = JSON.stringify({
    imports: { '@modelcontextprotocol/ext-apps': `${origin}/ui/mcp-apps.js` },
  });
  return `<!doctype html>
<html class="hs-shell hs-view"><head><meta charset="utf-8">
<title>${title}</title>
<link rel="stylesheet" href="${origin}/ui/ui.css">
<link rel="stylesheet" href="${origin}/ui/remixicon/remixicon.css">
${APPEARANCE}
<style>html,body{margin:0;background:transparent}</style>
<script type="importmap">${importMap}</script>
</head><body>
<script type="module">${entry.replace(/<\/script/gi, '<\\/script')}</script>
</body></html>`;
}

/** The names that reach this machine itself, which a view may reach over
 *  plain `http:` and `ws:` as well. */
const LOOPBACK = new Set(['localhost', '127.0.0.1']);

/** What a view of an app may reach: each host its manifest's
 *  `environment.network` declares, over `https:` and `wss:`, on the port
 *  the entry names or else on any port, as the relay reads the entry; a
 *  host of this machine also over `http:` and `ws:`; `*` any host over
 *  `https:` and `wss:`; and the device capabilities the manifest names.
 *  A source with no manifest, a connector, reaches nothing. */
function viewPolicy(manifest: Manifest | null): ViewPolicy {
  const connect: string[] = [];
  const pages: string[] = [];
  for (const entry of manifest?.environment?.network ?? []) {
    if (entry === '*') {
      connect.push('https:', 'wss:');
      pages.push('https:');
      continue;
    }
    const host = /:\d+$/.test(entry) ? entry : `${entry}:*`;
    connect.push(`https://${host}`, `wss://${host}`);
    pages.push(`https://${host}`);
    if (LOOPBACK.has(entry.replace(/:\d+$/, ''))) {
      connect.push(`http://${host}`, `ws://${host}`);
      pages.push(`http://${host}`);
    }
  }
  return {
    connectDomains: connect,
    resourceDomains: pages,
    frameDomains: [...pages],
    permissions: manifest?.permissions ?? [],
  };
}

/** A policy narrowed to what a `ui://` view's server declares: each
 *  domain of its `_meta.ui.csp` that the policy covers. */
function narrowed(policy: ViewPolicy, csp: McpView['csp']): ViewPolicy {
  const within = (allowed: string[], declared: string[]) =>
    declared.filter((domain) => allowed.some((source) => policyCovers(source, domain)));
  return {
    connectDomains: within(policy.connectDomains, csp.connectDomains),
    resourceDomains: within(policy.resourceDomains, csp.resourceDomains),
    frameDomains: within(policy.frameDomains, csp.frameDomains),
    permissions: policy.permissions,
  };
}

/** The sizes a view surface may take: under a tool result where it is
 *  placed inline, the whole of its tile where it is placed in the rail or
 *  a tab. */
function surfaceSizes(placements: readonly Placement[]): ViewSize[] {
  return [...new Set(placements.map((p): ViewSize => (p === 'inline' ? 'inline' : 'fullscreen')))];
}

export function viewRoutes(options: ViewRoutesOptions): Hono<{ Variables: Variables }> {
  const { apps, attachments, store, assets, capabilities, dispatcher, mcp } = options;
  const app = new Hono<{ Variables: Variables }>();

  /** The view an app declares under an id, one of its views or a surface
   *  of kind `view`, with the sizes it may take; or a refusal. */
  const declared = (appId: string, viewId: string) => {
    const manifest = APP_ID_PATTERN.test(appId) ? apps.manifest(appId) : null;
    const view = manifest?.capabilities?.views?.find((v) => v.id === viewId);
    if (manifest && view) return { manifest, view };
    const surface = manifest?.surfaces?.find((s) => s.id === viewId);
    if (!manifest || surface?.kind !== 'view')
      throw new Refusal('not-found', `${appId} declares no view ${viewId}`);
    return { manifest, view: { ...surface, sizes: surfaceSizes(surface.placements) } };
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
    if (view.entry.startsWith('ui://')) {
      const mcpView = await served(appId, view.entry);
      return c.body(mcpView.html, 200, { 'content-type': 'text/html;profile=mcp-app' });
    }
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

  /** What a host needs to frame a view: its title, the placements it may
   *  take, what it may reach, the `uses` of its app, which gate the
   *  extensions it calls, its app's settings when the app declares any,
   *  and whether a `ui://` view's server asks for a border. */
  const framing = async (appId: string, viewId: string) => {
    if (viewId.startsWith('ui://')) {
      const view = await served(appId, viewId);
      const manifest = APP_ID_PATTERN.test(appId) ? apps.manifest(appId) : null;
      return {
        title: view.title,
        sizes: view.modes,
        policy: narrowed(viewPolicy(manifest), view.csp),
        uses: manifest?.uses ?? [],
        ...(manifest?.settings && { settings: options.settings.values(appId) }),
        ...(view.prefersBorder !== undefined && { prefersBorder: view.prefersBorder }),
      };
    }
    const { manifest, view } = declared(appId, viewId);
    const mcpView = view.entry.startsWith('ui://') ? await served(appId, view.entry) : null;
    return {
      title: view.title,
      sizes: view.sizes,
      policy: mcpView ? narrowed(viewPolicy(manifest), mcpView.csp) : viewPolicy(manifest),
      uses: manifest.uses ?? [],
      ...(manifest.settings && { settings: options.settings.values(appId) }),
      ...(mcpView?.prefersBorder !== undefined && { prefersBorder: mcpView.prefersBorder }),
    };
  };

  /** What a view may reach, for the host that frames it. */
  app.get('/views/policy/:app/:view', scoped('surface'), async (c) =>
    c.json((await framing(c.req.param('app'), c.req.param('view'))).policy),
  );

  /** A window hosts one view for one tool result of a session, or one
   *  view outside any conversation: a view surface that fills a tab or a
   *  modal, or the view of a result the window got from a settings
   *  button, a quick action or a form's preview, one the app declares or
   *  a `ui://` view its MCP server serves. The answer is the instance the
   *  host names on the view's behalf, and what `framing` answers. */
  app.post('/views/instances', scoped('surface'), async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      app?: unknown;
      view?: unknown;
      session?: unknown;
      call?: unknown;
      input?: unknown;
    };
    if (typeof body.app !== 'string' || typeof body.view !== 'string')
      throw new Refusal('invalid', 'app and view name the view');
    const caller = c.get('caller');
    if (body.session === undefined && body.call === undefined) {
      const refused = apps.runnable(body.app);
      if (refused) throw new Refusal('refused', refused);
      const manifest = apps.manifest(body.app);
      const surface = manifest?.surfaces?.find(
        (s) => s.id === body.view && s.kind === 'view' && s.placements.some((p) => p !== 'inline'),
      );
      const result =
        manifest?.capabilities?.views?.some((v) => v.id === body.view) ||
        (body.view.startsWith('ui://') &&
          (await mcp.view(body.app, body.view).catch(() => null)) !== null);
      if (!surface && !result)
        throw new Refusal(
          'not-found',
          `${body.app} places no view ${body.view} in a tab or a modal`,
        );
      const input = body.input ?? {};
      if (typeof input !== 'object' || input === null || Array.isArray(input))
        throw new Refusal('invalid', 'input is the tool input the view opens with, an object');
      const framed = await framing(body.app, body.view);
      const minted = attachments.mintView(caller.attachment.id, {
        app: body.app,
        host: body.app,
        input: JSON.stringify(input),
      });
      if (!minted) throw new Refusal('unauthorized', 'the attachment has ended');
      await options.authority.append(caller.principal, {
        type: 'token.minted',
        kind: 'view',
        app: body.app,
      });
      return c.json({ instance: minted.instance, ...framed }, 201);
    }
    if (typeof body.session !== 'string' || typeof body.call !== 'string')
      throw new Refusal('invalid', 'session and call name the tool result the view renders');
    const framed = await framing(body.app, body.view);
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
    return c.json({ instance: minted.instance, ...framed }, 201);
  });

  /** Whose assets a view reads and uploads: the conversation it belongs
   *  to, else its app's. */
  const ownerOf = (view: ViewInstance) =>
    view.session
      ? { kind: 'session' as const, id: view.session }
      : { kind: 'app' as const, id: view.app };

  /** The instance a window names, or a refusal for one it does not host. */
  const instanceOf = (c: { get(key: 'caller'): Variables['caller'] }, raw: unknown) => {
    const caller = c.get('caller');
    const view = typeof raw === 'string' ? attachments.viewOf(caller.attachment.id, raw) : null;
    if (!view) throw new Refusal('not-found', 'this window hosts no such view');
    return view;
  };

  /** A hosted view calls one of its app's offered tools, or one only its
   *  app's screens call. A tool that changes something or reaches out runs
   *  only on a click inside the view. */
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
    // A view outside any conversation calls as its app's own screen. On a
    // click there, a tool only the app's screens may call runs inside the
    // consent fact the person accepted for it, and a tool of the app's
    // bundled MCP server inside the environment fact that server runs
    // under. A call of a view that opened a file carries the file's path
    // to the app's MCP server.
    if (view.session === undefined || view.call === undefined) {
      const manifest = apps.manifest(view.app);
      const openedPath = view.input ? mcp.pathOf(view.app, view.input) : null;
      const screensOnly =
        entry.visibility?.includes('model') === false
          ? manifest?.tools?.find((t) => t.name === body.name)
          : undefined;
      const given = screensOnly
        ? toolFact(screensOnly)
        : manifest?.environment && mcp.bundles(view.app, body.name)
          ? `environment:${manifest.environment.kind}`
          : undefined;
      const invocation: Invocation = {
        ...dispatcher.root(view.app, 'view', c.req.raw.signal),
        chain: [
          { kind: 'app', id: view.app },
          { kind: 'view', id: view.app, host: view.app },
        ],
        ...(activation && { activation }),
        ...(activation && given && apps.record(view.app)?.facts?.includes(given) && { given }),
        ...(openedPath && { openedPath }),
      };
      const settled = await dispatcher.callNamed(invocation, name, input);
      return c.json({
        content: settled.content,
        ...(settled.structured && { structured: settled.structured }),
        isError: settled.isError,
      });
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

  /** A hosted view's `resources/read`: an asset the owning session
   *  references, by `VIEW_ASSET_SCHEME`, with its media type and its
   *  bytes in base64; any other address its source serves, a file opened
   *  in its app or a resource of its app's MCP servers. */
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
    if (!uri.startsWith(VIEW_ASSET_SCHEME)) {
      return c.json(await mcp.read(view.app, uri, meta as Record<string, unknown> | undefined));
    }
    const id = uri.slice(VIEW_ASSET_SCHEME.length);
    const held = assets.get(id);
    if (!held || !assets.held(id, ownerOf(view)))
      throw new Refusal(
        'not-found',
        view.session ? 'the session references no such asset' : `${view.app} holds no such asset`,
      );
    const bytes = await readFile(assets.path(id));
    return c.json({
      contents: [{ uri, mimeType: held.mediaType, blob: bytes.toString('base64') }],
    });
  });

  /** A hosted view's `hearthscale/ui/upload-file`: its bytes become an
   *  asset of the conversation it belongs to, else of its app. */
  app.post('/views/assets', scoped('surface'), async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      instance?: unknown;
      name?: unknown;
      mediaType?: unknown;
      blob?: unknown;
    };
    const view = instanceOf(c, body.instance);
    const { name, mediaType, blob } = body;
    if (typeof name !== 'string' || typeof mediaType !== 'string' || typeof blob !== 'string')
      throw new Refusal('invalid', 'the body is { instance, name, mediaType, blob }');
    const bytes = Buffer.from(blob, 'base64');
    if (bytes.length > VIEW_RAW_BYTES)
      throw new Refusal('invalid', `a view uploads at most ${VIEW_RAW_BYTES} bytes`);
    const asset = await assets.publish(bytes, mediaType, ownerOf(view), name);
    return c.json({ asset: asset.id }, 201);
  });

  /** A hosted view's `ui/update-model-context`: its blocks become chips
   *  of the window, in place of the chips it pushed before; `activation`
   *  is whether a click inside the view started it. */
  app.post('/views/context', scoped('surface'), async (c) => {
    const raw = await c.req.text();
    if (raw.length > CONTEXT_CHARS) {
      throw new Refusal('invalid', `a view's context is at most ${CONTEXT_CHARS} characters`);
    }
    let body: {
      instance?: unknown;
      content?: unknown;
      structuredContent?: unknown;
      activation?: unknown;
    };
    try {
      body = JSON.parse(raw) as typeof body;
    } catch {
      throw new Refusal(
        'invalid',
        'the body is { instance, content?, structuredContent?, activation? }',
      );
    }
    const view = instanceOf(c, body.instance);
    if (body.content !== undefined && !Array.isArray(body.content))
      throw new Refusal('invalid', 'content is a list of content blocks');
    if (body.structuredContent !== undefined && !isObject(body.structuredContent))
      throw new Refusal('invalid', 'structuredContent is an object');
    const blocks = ((body.content as unknown[] | undefined) ?? []).map(checkedBlock);
    const structured = body.structuredContent as Record<string, unknown> | undefined;
    return c.json(options.contexts.update(view, blocks, structured, body.activation === true));
  });

  /** A hosted view's `ui/message`. Its untitled words are the message's
   *  text and its untitled pictures are attached to it; every other block
   *  is a chip of the view. Sent, the message carries the window's chips
   *  as well and goes, as the view's words, to the conversation that
   *  shows the view, or for a view that fills a tab to the conversation
   *  of its app that `session` names, or with `target: 'new'` to a new
   *  conversation of the same app and agent; it is sent only on a click
   *  inside the view. Not sent, its text comes back as the composer's
   *  draft. */
  app.post('/views/messages', scoped('surface'), async (c) => {
    const raw = await c.req.text();
    if (raw.length > CONTEXT_CHARS) {
      throw new Refusal('invalid', `a view's message is at most ${CONTEXT_CHARS} characters`);
    }
    let body: {
      instance?: unknown;
      content?: unknown;
      target?: unknown;
      send?: unknown;
      activation?: unknown;
      session?: unknown;
    };
    try {
      body = JSON.parse(raw) as typeof body;
    } catch {
      throw new Refusal(
        'invalid',
        'the body is { instance, content, target?, send?, activation?, session? }',
      );
    }
    const view = instanceOf(c, body.instance);
    if (!Array.isArray(body.content))
      throw new Refusal('invalid', 'content is a list of content blocks');
    if (body.target !== undefined && body.target !== 'active' && body.target !== 'new')
      throw new Refusal('invalid', 'target is "active" or "new"');
    const blocks = (body.content as unknown[]).map(checkedBlock);
    const untitled = (block: Block) => titleOf(block) === undefined;
    const words = blocks
      .filter((b) => b.type === 'text' && untitled(b))
      .map((b) => b.text as string)
      .join('\n\n')
      .trim();
    const pictures = blocks.filter((b) => b.type === 'image' && untitled(b));
    const chips = blocks.filter((b) => !(untitled(b) && (b.type === 'text' || b.type === 'image')));
    if (body.send === false) {
      if (pictures.length + chips.length > 0)
        options.contexts.add(view, [...pictures, ...chips], body.activation === true);
      return c.json({ draft: words });
    }
    if (body.activation !== true) {
      throw new Refusal('refused', `${view.app} sends a message only on a click inside the view`);
    }
    if (body.session !== undefined && (view.session || typeof body.session !== 'string')) {
      throw new Refusal(
        'invalid',
        'session names a conversation, for a view that fills a tab and belongs to none',
      );
    }
    const home = view.session ?? (body.session as string | undefined);
    if (!home) {
      throw new Refusal(
        'refused',
        `${view.app} belongs to no conversation; it can leave its words in the composer`,
      );
    }
    const shown = store.summary(home);
    if (!shown) throw new Refusal('not-found', 'the conversation this view belongs to is gone');
    if (!view.session && shown.app !== view.app) {
      throw new Refusal('refused', `${home} is no conversation of ${view.app}`);
    }
    const agent = apps.agentOf(shown.app, shown.agent);
    if (typeof agent === 'string') throw new Refusal('refused', agent);
    const caller = c.get('caller');
    const by = { kind: 'app' as const, id: view.app };
    const session =
      body.target === 'new'
        ? await store.create({
            app: shown.app,
            appVersion: agent.version,
            agent: shown.agent,
            by,
            origin: 'view',
          })
        : home;
    if (chips.length > 0) options.contexts.add(view, chips, true);
    const parts: UserPart[] = [
      ...(words ? [{ kind: 'text' as const, text: words }] : []),
      ...(await Promise.all(
        pictures.map(async (picture, at) => {
          const mediaType = picture.mimeType as string;
          const name = `picture ${at + 1}`;
          const asset = await assets.publish(
            Buffer.from(picture.data as string, 'base64'),
            mediaType,
            { kind: 'session', id: session },
            name,
          );
          return { kind: 'asset' as const, asset: asset.id, name, mediaType };
        }),
      )),
      ...(await options.contexts.take(caller.attachment.id, session)),
    ];
    if (parts.length === 0) throw new Refusal('invalid', 'the message has nothing to send');
    await options.turns.post(session, { parts, by, origin: 'view' });
    options.surface.noteMessage(session, caller.attachment);
    options.bus.emit({ type: 'session.changed', session });
    return c.json({ session }, 202);
  });

  /** The chips the calling window holds. */
  app.get('/views/context', scoped('surface'), (c) =>
    c.json(options.contexts.list(c.get('caller').attachment.id)),
  );

  /** The person removes one chip of the calling window. */
  app.delete('/views/context/:chip', scoped('surface'), (c) => {
    if (!options.contexts.remove(c.get('caller').attachment.id, c.req.param('chip')))
      throw new Refusal('not-found', 'this window holds no such chip');
    return c.json({ removed: true });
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
