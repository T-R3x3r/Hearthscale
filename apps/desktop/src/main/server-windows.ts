/**
 * The dashboards of the Hearthscale Servers on other computers that this
 * computer manages: one window per Server, the dashboard the Server's own
 * window draws. The windows share a session no other page uses, whose
 * `hs-server://<server>/<path>` requests the main process relays to the
 * platform's route of that Server's management plane; no other page can
 * reach a Server's management routes.
 */
import { BrowserWindow, ipcMain, session, shell, type WebContents } from 'electron';
import { join } from 'node:path';

/** The scheme a Server window's page reaches its Server by. */
export const SERVER_SCHEME = 'hs-server';

const PARTITION = 'server-windows';

/** A Server this computer manages, as the rail names it. */
export interface ManagedServer {
  id: string;
  name: string;
}

/** The look a Server window wears, as the dashboard reads it: the scheme,
 *  and each scheme's colourway with its sheet. */
export interface ServerWindowAppearance {
  scheme: 'system' | 'light' | 'dark';
  light: { folder: string; sheet: string | null } | null;
  dark: { folder: string; sheet: string | null } | null;
}

export interface ServerWindowOptions {
  /** One request of a Server's management plane, relayed through the
   *  platform. */
  relay: (server: string, path: string, request: Request) => Promise<Response>;
  appearance: () => ServerWindowAppearance;
  /** The colour a new window paints before its page does. */
  background: () => string;
  icon: string;
}

/** The answer to a preflight, and the header on every answer: the page's
 *  origin is the dev server or a file, never the scheme's own. */
const OPEN = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE',
  'access-control-allow-headers': 'content-type',
};

export class ServerWindows {
  private readonly windows = new Map<string, { window: BrowserWindow; name: string }>();

  constructor(private readonly options: ServerWindowOptions) {
    session.fromPartition(PARTITION).protocol.handle(SERVER_SCHEME, async (request) => {
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: OPEN });
      const url = new URL(request.url);
      const answer = await options.relay(url.hostname, `${url.pathname}${url.search}`, request);
      const headers = new Headers(answer.headers);
      headers.set('access-control-allow-origin', '*');
      return new Response(answer.body, { status: answer.status, headers });
    });
    const own = (sender: WebContents) =>
      [...this.windows.values()].find(({ window }) => window.webContents === sender)?.window;
    ipcMain.handle('hs:server-window:appearance', (event) =>
      own(event.sender) ? options.appearance() : null,
    );
    ipcMain.handle('hs:server-window:maximized', (event) => own(event.sender)?.isMaximized());
    ipcMain.on('hs:server-window:minimize', (event) => own(event.sender)?.minimize());
    ipcMain.on('hs:server-window:toggle-maximize', (event) => {
      const window = own(event.sender);
      if (window?.isMaximized()) window.unmaximize();
      else window?.maximize();
    });
    ipcMain.on('hs:server-window:close', (event) => own(event.sender)?.close());
    ipcMain.handle('hs:server-window:open-external', (event, url: unknown) => {
      if (own(event.sender) && typeof url === 'string' && url.startsWith('https://')) {
        return shell.openExternal(url);
      }
    });
  }

  /** Shows a Server's window, opening it where none is open. */
  show(server: ManagedServer): void {
    const held = this.windows.get(server.id);
    if (held && !held.window.isDestroyed()) {
      if (held.name !== server.name) {
        held.name = server.name;
        held.window.setTitle(server.name);
        this.load(held.window, server);
      }
      if (held.window.isMinimized()) held.window.restore();
      held.window.show();
      held.window.focus();
      return;
    }
    const window = new BrowserWindow({
      width: 1180,
      height: 780,
      minWidth: 860,
      minHeight: 560,
      frame: false,
      backgroundColor: this.options.background(),
      icon: this.options.icon,
      title: server.name,
      webPreferences: {
        preload: join(import.meta.dirname, '../preload/server.cjs'),
        partition: PARTITION,
        sandbox: true,
      },
    });
    this.windows.set(server.id, { window, name: server.name });
    window.on('closed', () => {
      if (this.windows.get(server.id)?.window === window) this.windows.delete(server.id);
    });
    const resized = () => {
      if (!window.isDestroyed()) window.webContents.send('hs:server-window:resized');
    };
    window.on('maximize', resized);
    window.on('unmaximize', resized);
    window.on('resize', resized);
    window.webContents.on('will-navigate', (event) => event.preventDefault());
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    this.load(window, server);
  }

  private load(window: BrowserWindow, server: ManagedServer): void {
    const query = new URLSearchParams({ server: server.id, name: server.name }).toString();
    const dev = process.env.ELECTRON_RENDERER_URL;
    const loaded = dev
      ? window.loadURL(`${dev}/server.html?${query}`)
      : window.loadFile(join(import.meta.dirname, '../renderer/server.html'), { search: query });
    loaded.catch((e: unknown) => {
      if (!window.isDestroyed()) console.error('server windows: the dashboard did not load', e);
    });
  }
}
