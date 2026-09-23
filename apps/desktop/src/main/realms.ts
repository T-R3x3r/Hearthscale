/**
 * The realms: an app's page runs as a guest element inside the shell page,
 * on the app's own storage partition, loading the platform-served realm
 * document with the realm preload as its only bridge. The shell renderer
 * places the guests and tells each which slot it draws; this manager
 * admits a guest, pins it to its document, and stamps every
 * app-originated request with the app before it reaches the platform.
 */
import { join } from 'node:path';
import type { RealmAppearance } from '../shared/realm-appearance.ts';
import { app, ipcMain, shell, type BrowserWindow, type WebContents } from 'electron';

interface Connection {
  url: string;
  token: string;
}

/** A page may open or close a tab of one of its own panels. */
interface PanelRequest {
  id: string;
  key?: string;
  title?: string;
}

export class RealmManager {
  private readonly guests = new Map<number, { appId: string; contents: WebContents }>();
  private catalog = new Map<string, { name: string; version: string }>();

  constructor(
    private readonly win: BrowserWindow,
    private readonly conn: Connection,
    private readonly appearance: () => RealmAppearance,
  ) {
    this.admitGuests();
    this.registerIpc();
    void this.refreshCatalog();
    void this.forwardEvents();
  }

  applyAppearance(): void {
    const appearance = this.appearance();
    for (const guest of this.guests.values()) {
      guest.contents.send('hs:realm:appearance', appearance);
    }
  }

  /** The app whose realm a webContents renders, or null for any other. */
  appOf(webContentsId: number): string | null {
    return this.guests.get(webContentsId)?.appId ?? null;
  }

  /** Every realm's current frame, for the dev-run verification hook. */
  async captureAll(): Promise<[string, Electron.NativeImage][]> {
    const shots: [string, Electron.NativeImage][] = [];
    for (const guest of this.guests.values()) {
      shots.push([guest.appId, await guest.contents.capturePage()]);
    }
    return shots;
  }

  /** The app a realm document's address names, or null for any other page. */
  private appOfUrl(url: string): string | null {
    const prefix = `${this.conn.url}/realm/`;
    if (!url.startsWith(prefix)) return null;
    const id = url.slice(prefix.length);
    return /^[a-z0-9][a-z0-9-]*$/.test(id) ? id : null;
  }

  /** A guest whose source is a realm document is a realm: it gets the realm
   *  preload and nothing else, must sit on its app's partition, and never
   *  leaves its document. Any other guest, the browser panel's, passes
   *  untouched. */
  private admitGuests(): void {
    let admitted: string | null = null;
    this.win.webContents.on('will-attach-webview', (event, webPreferences, params) => {
      const appId = this.appOfUrl(params.src ?? '');
      if (!appId) return;
      if (params.partition !== `persist:app-${appId}`) {
        event.preventDefault();
        return;
      }
      webPreferences.preload = join(import.meta.dirname, '../preload/realm.mjs');
      webPreferences.sandbox = false;
      webPreferences.nodeIntegration = false;
      webPreferences.contextIsolation = true;
      admitted = appId;
    });
    this.win.webContents.on('did-attach-webview', (_event, contents) => {
      if (!admitted) return;
      const appId = admitted;
      admitted = null;
      this.guests.set(contents.id, { appId, contents });
      contents.on('will-navigate', (event) => event.preventDefault());
      contents.setWindowOpenHandler(() => ({ action: 'deny' }));
      contents.on('destroyed', () => this.guests.delete(contents.id));
      // Half of the headless verification hook: realm pages print to the
      // terminal like the shell renderer does. A packaged build never reads it.
      if (!app.isPackaged && process.env.HEARTHSCALE_SHOT) {
        contents.on('console-message', (event) => {
          console.log(`[realm:${appId}:${event.level}] ${event.message}`);
        });
        contents.on('did-fail-load', (_e, code, description, url) => {
          console.log(`[realm:${appId}] load failed ${code} ${description} ${url}`);
        });
      }
    });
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
      // The catalog refreshes again on the next change.
    }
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
                for (const guest of this.guests.values()) {
                  if (guest.appId === event.app) {
                    guest.contents.send('hs:realm:event', { name, data: event.data });
                  }
                }
              }
              if (event.type === 'app/changed') await this.refreshCatalog();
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
  }
}
