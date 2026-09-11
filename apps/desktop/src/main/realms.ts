/**
 * The realms: per app, one `WebContentsView` for its main slot and one for
 * its panel slot, on one storage partition, each loading the
 * platform-served realm document with the realm preload as its only
 * bridge. Two views, because an app's own main view and its own panel show
 * side by side in one window. The shell renderer says where a realm shows
 * and which slot it renders; this manager owns the views and stamps every
 * app-originated request with the app before it reaches the platform.
 */
import { join } from 'node:path';
import type { RealmAppearance } from '../shared/realm-appearance.ts';
import { WebContentsView, ipcMain, shell, type BrowserWindow } from 'electron';

interface Connection {
  url: string;
  token: string;
}

export type SlotKind = 'main' | 'panel';

/** Which surface a realm draws: the main view, or one panel, with the
 *  instance key of a many-instance panel. */
export interface RealmSlot {
  kind: SlotKind;
  id?: string;
  key?: string;
}

interface Realm {
  view: WebContentsView;
  appId: string;
  kind: SlotKind;
  attached: boolean;
  /** The slot last shown; re-sent when the realm document signals ready,
   *  because the first send races the page load. */
  lastSlot: RealmSlot | null;
  /** Runs while the realm is hidden; on expiry the renderer is closed. */
  idle: NodeJS.Timeout | null;
}

/** How long a hidden realm keeps its renderer before it is closed. */
const REALM_IDLE_MS = 60_000;

/** A page may open or close a tab of one of its own panels. */
interface PanelRequest {
  id: string;
  key?: string;
  title?: string;
}

const realmKey = (appId: string, kind: SlotKind) => `${appId}/${kind}`;

export class RealmManager {
  private readonly realms = new Map<string, Realm>();
  private readonly byWebContents = new Map<number, string>();
  private catalog = new Map<string, { name: string; version: string }>();

  constructor(
    private readonly win: BrowserWindow,
    private readonly conn: Connection,
    private readonly appearance: () => RealmAppearance,
  ) {
    this.registerIpc();
    void this.refreshCatalog();
    void this.forwardEvents();
  }

  applyAppearance(): void {
    const appearance = this.appearance();
    for (const realm of this.realms.values()) {
      realm.view.webContents.send('hs:realm:appearance', appearance);
    }
  }

  private async api(path: string, init?: RequestInit): Promise<Response> {
    return fetch(`${this.conn.url}${path}`, {
      ...init,
      headers: {
        authorization: `Bearer ${this.conn.token}`,
        ...(init?.body ? { 'content-type': 'application/json' } : {}),
      },
    });
  }

  private async refreshCatalog(): Promise<void> {
    try {
      const entries = (await (await this.api('/app')).json()) as {
        manifest: { id: string; name: string; version: string };
      }[];
      this.catalog = new Map(
        entries.map((e) => [e.manifest.id, { name: e.manifest.name, version: e.manifest.version }]),
      );
    } catch {
      // The catalog refreshes again on the next show.
    }
  }

  private ofApp(appId: string): Realm[] {
    return [...this.realms.values()].filter((r) => r.appId === appId);
  }

  /** One long stream in the main process fans app events out to the realms
   *  that own them; a drop reconnects with backoff. */
  private async forwardEvents(): Promise<void> {
    for (;;) {
      try {
        const res = await fetch(`${this.conn.url}/event`, {
          headers: { authorization: `Bearer ${this.conn.token}` },
        });
        if (!res.ok || !res.body) throw new Error(`event: ${res.status}`);
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let cut;
          while ((cut = buffer.indexOf('\n\n')) !== -1) {
            const chunk = buffer.slice(0, cut);
            buffer = buffer.slice(cut + 2);
            for (const line of chunk.split('\n')) {
              if (!line.startsWith('data: ')) continue;
              const event = JSON.parse(line.slice(6)) as {
                type: string;
                app?: string;
                name?: string;
                data?: unknown;
              };
              // The platform names an app's event `app:<id>/<type>`; the
              // page hears the type its backend emitted.
              if (event.type === 'app/event' && event.app) {
                const name = (event.name ?? '').slice(`app:${event.app}/`.length);
                for (const realm of this.ofApp(event.app)) {
                  realm.view.webContents.send('hs:realm:event', { name, data: event.data });
                }
              }
              if (event.type === 'app/disabled' && event.app) this.close(event.app);
              if (event.type === 'app/changed') {
                await this.refreshCatalog();
                for (const realm of [...this.realms.values()]) {
                  if (!this.catalog.has(realm.appId)) this.close(realm.appId);
                }
              }
            }
          }
        }
      } catch {
        // Reconnect below.
      }
      if (this.win.isDestroyed()) return;
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }

  private ensure(appId: string, kind: SlotKind): Realm {
    const key = realmKey(appId, kind);
    const existing = this.realms.get(key);
    if (existing) return existing;
    const view = new WebContentsView({
      webPreferences: {
        preload: join(import.meta.dirname, '../preload/realm.mjs'),
        // Each app's realms share one storage, cookies and caches.
        partition: `persist:app-${appId}`,
        sandbox: false,
      },
    });
    view.setBackgroundColor('#00000000');
    const realm: Realm = { view, appId, kind, attached: false, lastSlot: null, idle: null };
    // Half of the headless verification hook: realm pages print to the
    // terminal like the shell renderer does. Dev-run only, off unless set.
    if (process.env.HEARTHSCALE_SHOT) {
      view.webContents.on('console-message', (event) => {
        console.log(`[realm:${appId}:${kind}:${event.level}] ${event.message}`);
      });
      view.webContents.on('did-fail-load', (_e, code, description, url) => {
        console.log(`[realm:${appId}:${kind}] load failed ${code} ${description} ${url}`);
      });
    }
    this.realms.set(key, realm);
    const webContentsId = view.webContents.id;
    this.byWebContents.set(webContentsId, appId);
    view.webContents.on('destroyed', () => {
      this.byWebContents.delete(webContentsId);
    });
    void view.webContents.loadURL(`${this.conn.url}/realm/${appId}`);
    return realm;
  }

  show(appId: string, slot: RealmSlot, bounds: Electron.Rectangle): void {
    const realm = this.ensure(appId, slot.kind);
    if (realm.idle) {
      clearTimeout(realm.idle);
      realm.idle = null;
    }
    if (!realm.attached) {
      this.win.contentView.addChildView(realm.view);
      realm.attached = true;
    }
    realm.view.setBounds(bounds);
    // A resize reports the same slot again; the document re-draws only
    // when the slot itself changes.
    const last = realm.lastSlot;
    if (last && last.kind === slot.kind && last.id === slot.id && last.key === slot.key) return;
    realm.lastSlot = slot;
    realm.view.webContents.send('hs:realm:slot', slot);
  }

  /** Every attached realm's current frame, for the dev-run verification
   *  hook: guests never appear in the window's own capture. */
  async captureAttached(): Promise<[string, Electron.NativeImage][]> {
    const shots: [string, Electron.NativeImage][] = [];
    for (const realm of this.realms.values()) {
      if (realm.attached) {
        shots.push([realmKey(realm.appId, realm.kind), await realm.view.webContents.capturePage()]);
      }
    }
    return shots;
  }

  hide(appId: string, kind: SlotKind): void {
    const realm = this.realms.get(realmKey(appId, kind));
    if (!realm) return;
    if (realm.attached) {
      this.win.contentView.removeChildView(realm.view);
      realm.attached = false;
    }
    if (realm.idle) clearTimeout(realm.idle);
    realm.idle = setTimeout(() => this.closeOne(realm), REALM_IDLE_MS);
  }

  /** Closes the realm's renderer; only `webContents.close()` reclaims the
   *  process, a detached or hidden view keeps it alive. */
  private closeOne(realm: Realm): void {
    if (realm.idle) clearTimeout(realm.idle);
    if (realm.attached) this.win.contentView.removeChildView(realm.view);
    this.realms.delete(realmKey(realm.appId, realm.kind));
    realm.view.webContents.close();
  }

  /** Closes both of an app's realms. */
  close(appId: string): void {
    for (const realm of this.ofApp(appId)) this.closeOne(realm);
  }

  /** Closes every realm, on the way out. */
  closeAll(): void {
    for (const realm of [...this.realms.values()]) this.closeOne(realm);
  }

  /** The app whose realm a webContents renders, or null for any other. */
  appOf(webContentsId: number): string | null {
    return this.byWebContents.get(webContentsId) ?? null;
  }

  /** A well-formed panel request from a page, or null. */
  private panelRequest(raw: unknown): PanelRequest | null {
    if (!raw || typeof raw !== 'object') return null;
    const { id, key, title } = raw as { id?: unknown; key?: unknown; title?: unknown };
    if (typeof id !== 'string' || !id) return null;
    if (key !== undefined && typeof key !== 'string') return null;
    if (title !== undefined && typeof title !== 'string') return null;
    return { id, ...(key !== undefined && { key }), ...(title !== undefined && { title }) };
  }

  private registerIpc(): void {
    // The shell renderer places realms; the realm itself never sets its
    // own bounds.
    ipcMain.on(
      'hs:realm:show',
      (_event, appId: string, slot: RealmSlot, bounds: Electron.Rectangle) => {
        this.show(appId, slot, bounds);
      },
    );
    ipcMain.on('hs:realm:hide', (_event, appId: string, kind: SlotKind) => this.hide(appId, kind));

    ipcMain.on('hs:realm:info', (event) => {
      const appId = this.appOf(event.sender.id);
      const meta = appId ? this.catalog.get(appId) : null;
      event.returnValue = appId
        ? {
            id: appId,
            name: meta?.name ?? appId,
            version: meta?.version ?? '',
            appearance: this.appearance(),
          }
        : null;
    });

    // A refusal travels as a value, so the page reads the backend's own
    // words rather than the IPC layer's wrapping of them.
    ipcMain.handle(
      'hs:realm:call',
      async (
        event,
        name: string,
        body: unknown,
      ): Promise<{ value: unknown } | { error: string }> => {
        const appId = this.appOf(event.sender.id);
        if (!appId || typeof name !== 'string') return { error: 'no realm' };
        const res = await this.api(`/app/${appId}/call`, {
          method: 'POST',
          body: JSON.stringify({ name, body }),
        });
        const payload = (await res.json()) as { value?: unknown; error?: string };
        if (!res.ok) return { error: payload.error ?? `call failed (${res.status})` };
        return { value: payload.value ?? null };
      },
    );

    ipcMain.handle('hs:realm:store-get', async (event, key: string) => {
      const appId = this.appOf(event.sender.id);
      if (!appId) throw new Error('no realm');
      const res = await this.api(`/app/${appId}/store/${encodeURIComponent(key)}`);
      const payload = (await res.json()) as { value?: unknown };
      return payload.value ?? null;
    });

    ipcMain.handle('hs:realm:store-set', async (event, key: string, value: unknown) => {
      const appId = this.appOf(event.sender.id);
      if (!appId) throw new Error('no realm');
      await this.api(`/app/${appId}/store/${encodeURIComponent(key)}`, {
        method: 'PUT',
        body: JSON.stringify({ value }),
      });
    });

    // This app's sessions only: the summary's owner is checked before a
    // single entry crosses.
    ipcMain.handle('hs:realm:session-entries', async (event, id: string) => {
      const appId = this.appOf(event.sender.id);
      if (!appId || !/^[0-9a-f-]{36}$/i.test(id)) throw new Error('no realm');
      const summaryRes = await this.api(`/session/${id}`);
      if (!summaryRes.ok) throw new Error('no such session');
      const summary = (await summaryRes.json()) as { app: string };
      if (summary.app !== appId) throw new Error('capability.denied: not this app’s session');
      const res = await this.api(`/session/${id}/entries?path=leaf`);
      const text = await res.text();
      return text
        .split('\n')
        .filter((line) => line.length > 0)
        .map((line) => JSON.parse(line) as unknown);
    });

    ipcMain.handle('hs:realm:roots', async (event) => {
      const appId = this.appOf(event.sender.id);
      if (!appId) throw new Error('no realm');
      const res = await this.api('/grant');
      const grants = (await res.json()) as {
        principal: { kind: string; id?: string };
        capability: string;
        label: string;
      }[];
      return grants
        .filter((g) => g.principal.kind === 'app' && g.principal.id === appId)
        .map((g) => ({ label: g.label, capability: g.capability }));
    });

    // A link opens in the user's browser; a session opens in the shell,
    // which selects its app and the session. The session must exist: the
    // page names an id, never a shell state.
    ipcMain.handle('hs:realm:open', async (event, target: { url?: string; session?: string }) => {
      if (!this.appOf(event.sender.id)) throw new Error('no realm');
      if (typeof target?.url === 'string' && /^https?:\/\//i.test(target.url)) {
        await shell.openExternal(target.url);
        return;
      }
      if (typeof target?.session === 'string' && /^[0-9a-f-]{36}$/i.test(target.session)) {
        const res = await this.api(`/session/${target.session}`);
        if (!res.ok) throw new Error('no such session');
        this.win.webContents.send('hs:realm-open-session', target.session);
      }
    });

    // A page opens and closes tabs of its own panels; the shell decides
    // where, knowing which window the app is drawn in.
    ipcMain.handle('hs:realm:panel-open', (event, raw: unknown) => {
      const appId = this.appOf(event.sender.id);
      const request = this.panelRequest(raw);
      if (!appId || !request) throw new Error('a panel request names a panel id');
      this.win.webContents.send('hs:realm-panel', { app: appId, action: 'open', ...request });
    });
    ipcMain.handle('hs:realm:panel-close', (event, raw: unknown) => {
      const appId = this.appOf(event.sender.id);
      const request = this.panelRequest(raw);
      if (!appId || !request) throw new Error('a panel request names a panel id');
      this.win.webContents.send('hs:realm-panel', { app: appId, action: 'close', ...request });
    });

    // The realm document registers its slot listener only after its module
    // loads, so the slot the first show() sent is re-sent here.
    ipcMain.on('hs:realm:ready', (event) => {
      const appId = this.appOf(event.sender.id);
      const realm = [...this.realms.values()].find(
        (r) => r.view.webContents.id === event.sender.id,
      );
      if (appId && realm?.lastSlot) realm.view.webContents.send('hs:realm:slot', realm.lastSlot);
    });
  }
}
