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
import { BrowserWindow, dialog, ipcMain, shell } from 'electron';
import type { Client, Mount } from '@hearthscale/client';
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

/** The system's picker for one app, its button naming the access: the
 *  person's act on this window. The pick becomes the app's grant on the
 *  window's own attachment, and the mount follows from it; null when the
 *  person cancels. */
export async function pickRoot(
  win: BrowserWindow,
  client: Client,
  app: { id: string; name: string },
  purpose: unknown,
  shape: unknown,
  mode: unknown,
): Promise<Mount | null> {
  if (typeof purpose !== 'string' || !purpose) throw new Error('"purpose" is required');
  if (shape !== 'folder' && shape !== 'file') throw new Error('"shape" is "folder" or "file"');
  if (mode !== 'read' && mode !== 'read-write') {
    throw new Error('"mode" is "read" or "read-write"');
  }
  // macOS shows `message` in its panel and never `title`.
  const picked = await dialog.showOpenDialog(win, {
    title: purpose,
    message: purpose,
    buttonLabel: mode === 'read-write' ? `Let ${app.name} read and change` : `Let ${app.name} read`,
    properties: [shape === 'file' ? 'openFile' : 'openDirectory'],
  });
  const path = picked.filePaths[0];
  if (picked.canceled || !path) return null;
  const right = mode === 'read-write' ? 'fs.write' : 'fs.read';
  await client.grants.add({
    principal: { kind: 'app', id: app.id },
    right,
    subject: path,
    label: `${app.name} may ${right === 'fs.write' ? 'read and write' : 'read'} ${path}`,
  });
  const environment = await client.apps.environment(app.id);
  return environment.mounts.find((m) => m.path === path) ?? null;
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
   *  it calls on its own token. */
  attach(contents: WebContents, appId: string): void {
    this.guests.set(contents.id, appId);
    contents.once('destroyed', () => this.guests.delete(contents.id));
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
    ipcMain.handle(
      'hs:realm:pick-root',
      async (event, purpose: unknown, shape: unknown, mode: unknown) => {
        const appId = this.appOf(event.sender);
        if (!appId) throw new Error('no realm');
        const client = this.daemon.windowClient(this.win.webContents);
        if (!client) throw new Error('the platform is not running');
        if (!(await client.apps.get(appId)).manifest.uses?.includes('roots')) {
          throw new Error('the app does not name "roots" in "uses"');
        }
        const name = this.catalogue.get(appId)?.name ?? appId;
        return pickRoot(this.win, client, { id: appId, name }, purpose, shape, mode);
      },
    );
    ipcMain.handle('hs:realm:open', async (event, target: { url?: string; session?: string }) => {
      const appId = this.appOf(event.sender);
      if (!appId) throw new Error('no realm');
      if (typeof target?.url === 'string' && /^https:\/\//i.test(target.url)) {
        await shell.openExternal(target.url);
        return;
      }
      const session = target?.session;
      if (typeof session !== 'string' || !/^[0-9a-f-]{36}$/i.test(session)) {
        throw new Error('"open" takes an https address or a conversation id');
      }
      const client = this.daemon.windowClient(this.win.webContents);
      if (!client) throw new Error('the platform is not running');
      if ((await client.sessions.get(session)).app !== appId) {
        throw new Error('a page opens only a conversation of its own app');
      }
      this.win.webContents.send('hs:open-session', session);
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
