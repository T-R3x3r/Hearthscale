/**
 * One realm per app: a `WebContentsView` with its own storage partition,
 * loading the platform-served realm document, with the realm preload as
 * its only bridge. The shell renderer says where a realm shows and which
 * slot it renders; this manager owns the views and stamps every
 * app-originated request with the app before it reaches the platform.
 */
import { join } from 'node:path';
import type { RealmAppearance } from '../shared/realm-appearance.ts';
import { WebContentsView, ipcMain, shell, type BrowserWindow } from 'electron';

interface Connection {
  url: string;
  token: string;
}

interface Realm {
  view: WebContentsView;
  appId: string;
  attached: boolean;
  /** The slot last shown; re-sent when the realm document signals ready,
   *  because the first send races the page load. */
  lastSlot: { kind: 'main' | 'panel'; id?: string } | null;
  /** Runs while the realm is hidden; on expiry the renderer is closed. */
  idle: NodeJS.Timeout | null;
}

/** How long a hidden realm keeps its renderer before it is closed. */
const REALM_IDLE_MS = 60_000;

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

  /** One long stream in the main process fans app events out to the realm
   *  that owns them; a drop reconnects with backoff. */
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
              if (event.type === 'app/event' && event.app) {
                const realm = this.realms.get(event.app);
                realm?.view.webContents.send('hs:realm:event', {
                  name: event.name,
                  data: event.data,
                });
              }
              if (event.type === 'app/disabled' && event.app) this.close(event.app);
              if (event.type === 'app/changed') {
                await this.refreshCatalog();
                for (const appId of this.realms.keys()) {
                  if (!this.catalog.has(appId)) this.close(appId);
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

  private ensure(appId: string): Realm {
    const existing = this.realms.get(appId);
    if (existing) return existing;
    const view = new WebContentsView({
      webPreferences: {
        preload: join(import.meta.dirname, '../preload/realm.mjs'),
        // Each app's realm keeps its own storage, cookies and caches.
        partition: `persist:app-${appId}`,
        sandbox: false,
      },
    });
    view.setBackgroundColor('#00000000');
    const realm: Realm = { view, appId, attached: false, lastSlot: null, idle: null };
    // Half of the headless verification hook: realm pages print to the
    // terminal like the shell renderer does. Dev-run only, off unless set.
    if (process.env.HEARTHSCALE_SHOT) {
      view.webContents.on('console-message', (event) => {
        console.log(`[realm:${appId}:${event.level}] ${event.message}`);
      });
      view.webContents.on('did-fail-load', (_e, code, description, url) => {
        console.log(`[realm:${appId}] load failed ${code} ${description} ${url}`);
      });
    }
    this.realms.set(appId, realm);
    const webContentsId = view.webContents.id;
    this.byWebContents.set(webContentsId, appId);
    view.webContents.on('destroyed', () => {
      this.byWebContents.delete(webContentsId);
    });
    void view.webContents.loadURL(`${this.conn.url}/realm/${appId}`);
    return realm;
  }

  show(
    appId: string,
    slot: { kind: 'main' | 'panel'; id?: string },
    bounds: Electron.Rectangle,
  ): void {
    const realm = this.ensure(appId);
    if (realm.idle) {
      clearTimeout(realm.idle);
      realm.idle = null;
    }
    if (!realm.attached) {
      this.win.contentView.addChildView(realm.view);
      realm.attached = true;
    }
    realm.view.setBounds(bounds);
    realm.lastSlot = slot;
    realm.view.webContents.send('hs:realm:slot', slot);
  }

  /** Every attached realm's current frame, for the dev-run verification
   *  hook: guests never appear in the window's own capture. */
  async captureAttached(): Promise<[string, Electron.NativeImage][]> {
    const shots: [string, Electron.NativeImage][] = [];
    for (const realm of this.realms.values()) {
      if (realm.attached) shots.push([realm.appId, await realm.view.webContents.capturePage()]);
    }
    return shots;
  }

  hide(appId: string): void {
    const realm = this.realms.get(appId);
    if (!realm) return;
    if (realm.attached) {
      this.win.contentView.removeChildView(realm.view);
      realm.attached = false;
    }
    if (realm.idle) clearTimeout(realm.idle);
    realm.idle = setTimeout(() => this.close(appId), REALM_IDLE_MS);
  }

  /** Closes the realm's renderer; only `webContents.close()` reclaims the
   *  process, a detached or hidden view keeps it alive. */
  close(appId: string): void {
    const realm = this.realms.get(appId);
    if (!realm) return;
    if (realm.idle) clearTimeout(realm.idle);
    if (realm.attached) this.win.contentView.removeChildView(realm.view);
    this.realms.delete(appId);
    realm.view.webContents.close();
  }

  /** Closes every realm, on the way out. */
  closeAll(): void {
    for (const appId of [...this.realms.keys()]) this.close(appId);
  }

  /** The app whose realm a webContents renders, or null for any other. */
  appOf(webContentsId: number): string | null {
    return this.byWebContents.get(webContentsId) ?? null;
  }

  private registerIpc(): void {
    // The shell renderer places realms; the realm itself never sets its
    // own bounds.
    ipcMain.on(
      'hs:realm:show',
      (
        _event,
        appId: string,
        slot: { kind: 'main' | 'panel'; id?: string },
        bounds: Electron.Rectangle,
      ) => {
        this.show(appId, slot, bounds);
      },
    );
    ipcMain.on('hs:realm:hide', (_event, appId: string) => this.hide(appId));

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

    ipcMain.handle('hs:realm:call', async (event, name: string, body: unknown) => {
      const appId = this.appOf(event.sender.id);
      if (!appId || typeof name !== 'string') throw new Error('no realm');
      const res = await this.api(`/app/${appId}/call`, {
        method: 'POST',
        body: JSON.stringify({ name, body }),
      });
      const payload = (await res.json()) as { value?: unknown; error?: string };
      if (!res.ok) throw new Error(payload.error ?? `call failed (${res.status})`);
      return payload.value ?? null;
    });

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

    ipcMain.handle('hs:realm:open', async (event, target: { url?: string }) => {
      if (!this.appOf(event.sender.id)) throw new Error('no realm');
      if (typeof target?.url === 'string' && /^https?:\/\//i.test(target.url)) {
        await shell.openExternal(target.url);
      }
    });

    // The realm document registers its slot listener only after its module
    // loads, so the slot the first show() sent is re-sent here.
    ipcMain.on('hs:realm:ready', (event) => {
      const appId = this.appOf(event.sender.id);
      const realm = appId ? this.realms.get(appId) : null;
      if (realm?.lastSlot) realm.view.webContents.send('hs:realm:slot', realm.lastSlot);
    });
  }
}
