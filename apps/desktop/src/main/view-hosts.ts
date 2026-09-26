/**
 * The views hosted over realms: one shell-owned `WebContentsView` per box
 * a realm's chat keeps for a view, loading the design system's view-host
 * page on an origin of its own with the view-host preload as its only
 * bridge, under the Chromium sandbox. The realm says where each box lies
 * in its own page; this host lays the view over it inside the realm's
 * slot, tells the page which part of the box is on screen, and hides it
 * with the realm under a card. The page's calls reach the daemon on the
 * window's attachment and never see a token; the text a view drafts goes
 * to the realm's composer.
 */
import { join } from 'node:path';
import type { RealmAppearance } from '@hearthscale/contract';
import type { ViewMode, ViewTarget } from '@hearthscale/ui';
import { BrowserWindow, WebContentsView, app, ipcMain, shell } from 'electron';
import type { Daemon } from './daemon.ts';
import type { Realms } from './realms.ts';

interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The part of the box on screen, in the page's pixels. */
interface ViewClip {
  top: number;
  left: number;
  width: number;
  height: number;
}

/** Where a box lies in the realm's page, in device-independent pixels
 *  from the realm's top-left corner, and the part of it the page shows
 *  once its own scrolling has cut it. */
interface Placement {
  bounds: Bounds;
  visible: Bounds | null;
}

interface Host {
  key: string;
  realmKey: string;
  target: ViewTarget;
  mode: ViewMode;
  view: WebContentsView;
  /** Null while the box is off the realm's page. */
  box: Placement | null;
  /** The realm page's zoom, which the host page wears too. */
  zoom: number;
  clip: ViewClip;
  /** The view instances the daemon minted for this host. */
  instances: Set<string>;
}

const VIEW_MODES: ViewMode[] = ['inline', 'panel', 'fullscreen'];
const PROXY_URL = 'hs-view://host/sandbox.html';
const HOST_URL = 'hs-view-host://host/host.html';

const HIDDEN: ViewClip = { top: 0, left: 0, width: 0, height: 0 };

function isBounds(raw: unknown): raw is Bounds {
  if (!raw || typeof raw !== 'object') return false;
  const b = raw as Record<string, unknown>;
  return ['x', 'y', 'width', 'height'].every(
    (k) => typeof b[k] === 'number' && Number.isFinite(b[k]),
  );
}

/** A well-formed placement from a realm, or undefined for a malformed one. */
function placementOf(raw: unknown): Placement | null | undefined {
  if (raw === null) return null;
  if (!raw || typeof raw !== 'object') return undefined;
  const { bounds, visible } = raw as Record<string, unknown>;
  if (!isBounds(bounds) || (visible !== null && !isBounds(visible))) return undefined;
  return { bounds, visible: visible as Bounds | null };
}

/** A well-formed view target from a realm, or null. */
function targetOf(raw: unknown): ViewTarget | null {
  if (!raw || typeof raw !== 'object') return null;
  const t = raw as Record<string, unknown>;
  if (
    typeof t.app !== 'string' ||
    typeof t.view !== 'string' ||
    typeof t.session !== 'string' ||
    typeof t.call !== 'string' ||
    typeof t.toolName !== 'string' ||
    !t.arguments ||
    typeof t.arguments !== 'object' ||
    !t.result ||
    typeof t.result !== 'object'
  ) {
    return null;
  }
  const result = t.result as Record<string, unknown>;
  if (!Array.isArray(result.content) || typeof result.isError !== 'boolean') return null;
  return {
    app: t.app,
    view: t.view,
    session: t.session,
    call: t.call,
    toolName: t.toolName,
    arguments: t.arguments as Record<string, unknown>,
    result: { content: result.content as ViewTarget['result']['content'], isError: result.isError },
  };
}

const sameTarget = (a: ViewTarget, b: ViewTarget): boolean =>
  a.app === b.app && a.view === b.view && a.session === b.session && a.call === b.call;

export class ViewHosts {
  private readonly hosts = new Map<string, Host>();
  private readonly byContents = new Map<number, Host>();

  constructor(
    private readonly win: BrowserWindow,
    private readonly daemon: Daemon,
    private readonly realms: Realms,
    private readonly options: {
      appearance: () => RealmAppearance;
    },
  ) {
    this.registerIpc();
  }

  applyAppearance(): void {
    const appearance = this.options.appearance();
    for (const host of this.hosts.values()) {
      host.view.webContents.send('hs:realm:appearance', appearance);
    }
  }

  /** The realm moved, resized, showed or hid: its views follow. */
  realmPlaced(realmKey: string): void {
    for (const host of this.hosts.values()) if (host.realmKey === realmKey) this.layout(host);
  }

  /** The realm is gone: its views go with it. */
  dropRealm(realmKey: string): void {
    for (const host of [...this.hosts.values()]) {
      if (host.realmKey === realmKey) this.drop(host);
    }
  }

  private keyOf(realmKey: string, session: string, call: string): string {
    return `${realmKey}\u0000${session}:${call}`;
  }

  private place(
    realmKey: string,
    target: ViewTarget,
    mode: ViewMode,
    zoom: number,
    box: Placement | null,
  ): void {
    const key = this.keyOf(realmKey, target.session, target.call);
    let host = this.hosts.get(key);
    if (!host) {
      if (this.daemon.current().kind !== 'running') return;
      const view = new WebContentsView({
        webPreferences: {
          preload: join(import.meta.dirname, '../preload/view-host.cjs'),
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
        },
      });
      host = {
        key,
        realmKey,
        target,
        mode,
        view,
        box,
        zoom,
        clip: HIDDEN,
        instances: new Set(),
      };
      this.hosts.set(key, host);
      this.byContents.set(view.webContents.id, host);
      const contents = view.webContents;
      contents.on('will-navigate', (event) => event.preventDefault());
      contents.setWindowOpenHandler(() => ({ action: 'deny' }));
      contents.on('destroyed', () => this.byContents.delete(contents.id));
      // Half of the headless verification hook: view-host pages print to
      // the terminal like the shell renderer does. A packaged build never
      // reads it.
      if (!app.isPackaged && process.env.HEARTHSCALE_SHOT) {
        contents.on('console-message', (event) => {
          console.log(`[view:${target.app}:${event.level}] ${event.message}`);
        });
        contents.on('did-fail-load', (_e, code, description, url) => {
          console.log(`[view:${target.app}] load failed ${code} ${description} ${url}`);
        });
      }
      this.win.contentView.addChildView(view);
      void contents.loadURL(HOST_URL).catch((e: unknown) => {
        console.log(`[view:${target.app}] ${e instanceof Error ? e.message : String(e)}`);
      });
    }
    host.box = box;
    host.zoom = zoom;
    this.layout(host);
  }

  /** Lays the host over the part of its box the realm shows inside its
   *  slot, and tells the page where that part starts in the box. */
  private layout(host: Host): void {
    const realm = this.realms.placementOf(host.realmKey);
    const hide = () => {
      host.view.setVisible(false);
      host.clip = HIDDEN;
    };
    if (!realm?.bounds || !host.box?.visible) return hide();
    const full = {
      x: realm.bounds.x + host.box.bounds.x,
      y: realm.bounds.y + host.box.bounds.y,
      width: host.box.bounds.width,
      height: host.box.bounds.height,
    };
    const shown = host.box.visible;
    const x1 = Math.max(realm.bounds.x + shown.x, realm.bounds.x);
    const y1 = Math.max(realm.bounds.y + shown.y, realm.bounds.y);
    const x2 = Math.min(
      realm.bounds.x + shown.x + shown.width,
      realm.bounds.x + realm.bounds.width,
    );
    const y2 = Math.min(
      realm.bounds.y + shown.y + shown.height,
      realm.bounds.y + realm.bounds.height,
    );
    if (x2 <= x1 || y2 <= y1) return hide();
    host.view.setBounds({
      x: Math.round(x1),
      y: Math.round(y1),
      width: Math.round(x2 - x1),
      height: Math.round(y2 - y1),
    });
    host.view.setVisible(realm.visible);
    const clip = {
      top: (y1 - full.y) / host.zoom,
      left: (x1 - full.x) / host.zoom,
      width: full.width / host.zoom,
      height: full.height / host.zoom,
    };
    const same =
      clip.top === host.clip.top &&
      clip.left === host.clip.left &&
      clip.width === host.clip.width &&
      clip.height === host.clip.height;
    host.clip = clip;
    if (!same && !host.view.webContents.isDestroyed()) {
      host.view.webContents.send('hs:view:clip', clip);
    }
  }

  /** The host goes; the realm under it takes the focus it held. */
  private drop(host: Host): void {
    this.hosts.delete(host.key);
    this.byContents.delete(host.view.webContents.id);
    const focused = !host.view.webContents.isDestroyed() && host.view.webContents.isFocused();
    this.win.contentView.removeChildView(host.view);
    host.view.webContents.close();
    if (focused) this.realmContents(host)?.focus();
  }

  private hostOf(sender: Electron.WebContents): Host | null {
    return this.byContents.get(sender.id) ?? null;
  }

  private client() {
    const client = this.daemon.windowClient(this.win.webContents);
    if (!client) throw new Error('the platform is not running');
    return client;
  }

  /** The realm guest a host page sits over, for its composer. */
  private realmContents(host: Host): Electron.WebContents | null {
    return this.realms.contentsOf(host.realmKey);
  }

  private registerIpc(): void {
    // From a realm: where the boxes of its chat lie.
    ipcMain.on('hs:realm:view-place', (event, raw: unknown) => {
      const guest = this.realms.guestOf(event.sender);
      if (!guest || !raw || typeof raw !== 'object') return;
      const { target, mode, zoom, placement } = raw as Record<string, unknown>;
      const known = targetOf(target);
      const box = placementOf(placement);
      if (
        !known ||
        typeof mode !== 'string' ||
        !VIEW_MODES.includes(mode as ViewMode) ||
        typeof zoom !== 'number' ||
        !(zoom > 0) ||
        box === undefined
      ) {
        return;
      }
      this.place(guest.key, known, mode as ViewMode, zoom, box);
    });
    ipcMain.on('hs:realm:view-drop', (event, raw: unknown) => {
      const guest = this.realms.guestOf(event.sender);
      if (!guest || !raw || typeof raw !== 'object') return;
      const { session, call } = raw as Record<string, unknown>;
      if (typeof session !== 'string' || typeof call !== 'string') return;
      const host = this.hosts.get(this.keyOf(guest.key, session, call));
      if (host) this.drop(host);
    });

    // From a host page: what it frames, and the view's requests.
    ipcMain.on('hs:view:info', (event) => {
      const host = this.hostOf(event.sender);
      const state = this.daemon.current();
      event.returnValue =
        host && state.kind === 'running'
          ? {
              target: host.target,
              mode: host.mode,
              theme: this.options.appearance().scheme,
              origin: state.url,
              proxyUrl: PROXY_URL,
              appearance: this.options.appearance(),
              clip: host.clip,
            }
          : null;
    });
    ipcMain.handle('hs:view:resource', (event, appId: unknown, view: unknown) => {
      const host = this.hostOf(event.sender);
      if (!host) throw new Error('no view host');
      if (appId !== host.target.app || view !== host.target.view) {
        throw new Error('a host frames the one view it was placed for');
      }
      return this.client().views.resource(host.target.app, host.target.view);
    });
    ipcMain.handle('hs:view:instance', async (event, raw: unknown) => {
      const host = this.hostOf(event.sender);
      const target = targetOf(raw);
      if (!host || !target || !sameTarget(target, host.target)) {
        throw new Error('a host frames the one view it was placed for');
      }
      const minted = await this.client().views.instance({
        app: target.app,
        view: target.view,
        session: target.session,
        call: target.call,
      });
      host.instances.add(minted.instance);
      return minted;
    });
    ipcMain.handle(
      'hs:view:call',
      (event, instance: unknown, name: unknown, input: unknown, activation: unknown) => {
        const host = this.hostOf(event.sender);
        if (!host || typeof instance !== 'string' || !host.instances.has(instance)) {
          throw new Error('this host holds no such view');
        }
        if (typeof name !== 'string') throw new Error('a call names a tool');
        const known =
          input && typeof input === 'object' && !Array.isArray(input)
            ? (input as Record<string, unknown>)
            : {};
        const pressed =
          activation && typeof activation === 'object'
            ? (activation as { label?: unknown }).label
            : undefined;
        return this.client().views.call(
          instance,
          name,
          known,
          activation && typeof activation === 'object'
            ? typeof pressed === 'string'
              ? { label: pressed }
              : {}
            : null,
        );
      },
    );
    ipcMain.handle('hs:view:asset', (event, instance: unknown, id: unknown) => {
      const host = this.hostOf(event.sender);
      if (!host || typeof instance !== 'string' || !host.instances.has(instance)) {
        throw new Error('this host holds no such view');
      }
      if (typeof id !== 'string') throw new Error('an asset read names an asset');
      return this.client().views.asset(instance, id);
    });
    ipcMain.handle('hs:view:message', (event, text: unknown) => {
      const host = this.hostOf(event.sender);
      if (!host || typeof text !== 'string') throw new Error('no view host');
      this.realmContents(host)?.send('hs:realm:composer-draft', text);
    });
    ipcMain.handle('hs:view:open-link', async (event, url: unknown) => {
      const host = this.hostOf(event.sender);
      if (!host) throw new Error('no view host');
      if (typeof url !== 'string' || !/^https:\/\//i.test(url)) {
        throw new Error('only an https: link opens');
      }
      await shell.openExternal(url);
    });
    // The sidebar is the shell's: a view asking for it goes to the shell's
    // panel, as a view of the shell's own chat does. Any other placement
    // stays inline over the realm.
    ipcMain.handle('hs:view:display-mode', (event, mode: unknown): ViewMode => {
      const host = this.hostOf(event.sender);
      if (!host) throw new Error('no view host');
      if (mode === 'panel') {
        this.win.webContents.send('hs:view-open-panel', host.target);
        return 'panel';
      }
      return 'inline';
    });
    ipcMain.on('hs:view:size', (event, height: unknown) => {
      const host = this.hostOf(event.sender);
      if (!host || typeof height !== 'number' || !Number.isFinite(height)) return;
      this.realmContents(host)?.send('hs:realm:view-size', host.target.call, height);
    });
  }
}
