/**
 * The realms: an app's own page runs in a `<webview>` guest the shell
 * draws, on the app's storage partition, loading the platform's realm
 * document with the realm preload as its only bridge, under the Chromium
 * sandbox. Main admits the guest as it attaches and registers it with
 * the daemon, which mints the realm token the guest's calls travel on;
 * the page never sees it. What the page and the shell tell each other
 * goes between them directly; main serves what needs it: the page's
 * facts, the folder picker, a link or a session to open, and its panels.
 */
import type { WebContents } from 'electron';
import { BrowserWindow, app, dialog, ipcMain, shell } from 'electron';
import type { Daemon } from './daemon.ts';

/** A well-formed panel request from a page, or null. */
function panelRequest(raw: unknown): { id: string; key?: string; title?: string } | null {
  if (!raw || typeof raw !== 'object') return null;
  const { id, key, title } = raw as { id?: unknown; key?: unknown; title?: unknown };
  if (typeof id !== 'string' || !id) return null;
  if (key !== undefined && typeof key !== 'string') return null;
  if (title !== undefined && typeof title !== 'string') return null;
  return { id, ...(key !== undefined && { key }), ...(title !== undefined && { title }) };
}

export class Realms {
  /** The app each realm guest renders, by the guest's webContents id. */
  private readonly guests = new Map<number, string>();
  private catalogue = new Map<string, { name: string; version: string }>();

  constructor(
    private readonly win: BrowserWindow,
    private readonly daemon: Daemon,
  ) {
    this.registerIpc();
  }

  /** The apps' names and versions, for the realm's own facts. */
  setCatalogue(entries: { id: string; name: string; version: string }[]): void {
    this.catalogue = new Map(entries.map((e) => [e.id, { name: e.name, version: e.version }]));
  }

  /** A realm guest the shell's window attached, for the app it renders:
   *  it never navigates, opens no window, and calls on its own token. */
  attach(contents: WebContents, appId: string): void {
    this.guests.set(contents.id, appId);
    contents.on('will-navigate', (event) => event.preventDefault());
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.once('destroyed', () => this.guests.delete(contents.id));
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
    void this.daemon.addGuest(contents, appId, this.win.webContents).catch((e: unknown) => {
      console.log(`[realm:${appId}] ${e instanceof Error ? e.message : String(e)}`);
    });
  }

  /** The app a message's sender renders, or null for any other sender. */
  private appOf(sender: WebContents): string | null {
    return this.guests.get(sender.id) ?? null;
  }

  private registerIpc(): void {
    ipcMain.on('hs:realm:info', (event) => {
      const appId = this.appOf(event.sender);
      const meta = appId ? this.catalogue.get(appId) : null;
      event.returnValue = appId
        ? { app: { id: appId, name: meta?.name ?? appId, version: meta?.version ?? '' } }
        : null;
    });
    // The picker is the person's act on this window; the grant is added on
    // the window's own attachment, and the mount follows from it.
    ipcMain.handle('hs:realm:pick-root', async (event, purpose: unknown, mode: unknown) => {
      const appId = this.appOf(event.sender);
      if (!appId) throw new Error('no realm');
      const right = mode === 'read-write' ? 'fs.write' : 'fs.read';
      const picked = await dialog.showOpenDialog(this.win, {
        title: typeof purpose === 'string' ? purpose : undefined,
        properties: ['openDirectory'],
      });
      const path = picked.filePaths[0];
      if (picked.canceled || !path) return null;
      const client = this.daemon.windowClient(this.win.webContents);
      if (!client) throw new Error('the platform is not running');
      await client.grants.add({
        principal: { kind: 'app', id: appId },
        right,
        subject: path,
        label: `${this.catalogue.get(appId)?.name ?? appId} may ${right === 'fs.write' ? 'read and write' : 'read'} ${path}`,
      });
      const environment = await client.apps.environment(appId);
      return environment.mounts.find((m) => m.path === path) ?? null;
    });
    ipcMain.handle('hs:realm:open', async (event, target: { url?: string; session?: string }) => {
      if (!this.appOf(event.sender)) throw new Error('no realm');
      if (typeof target?.url === 'string' && /^https:\/\//i.test(target.url)) {
        await shell.openExternal(target.url);
        return;
      }
      if (typeof target?.session === 'string' && /^[0-9a-f-]{36}$/i.test(target.session)) {
        this.win.webContents.send('hs:open-session', target.session);
      }
    });
    ipcMain.handle('hs:realm:panel', (event, action: unknown, raw: unknown) => {
      const appId = this.appOf(event.sender);
      const request = panelRequest(raw);
      if (!appId || !request || (action !== 'open' && action !== 'close')) {
        throw new Error('a panel request names a panel id');
      }
      this.win.webContents.send('hs:realm-panel', { app: appId, action, ...request });
    });
  }
}
