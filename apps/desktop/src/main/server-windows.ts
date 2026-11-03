import { BrowserWindow, ipcMain, session, shell, type WebContents } from 'electron';
import { join } from 'node:path';
import type { Appearance } from '@hearthscale/inference-ui/host';

export const SERVER_SCHEME = 'hs-server';

/** The only session that reaches a Server's management routes. */
const PARTITION = 'server-windows';

export interface ManagedServer {
  id: string;
  name: string;
}

interface ServerWindowOptions {
  relay: (server: string, path: string, request: Request, signal: AbortSignal) => Promise<Response>;
  appearance: () => Appearance;
  background: () => string;
  icon: string;
}

const OPEN = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE',
  'access-control-allow-headers': 'content-type',
};

export class ServerWindows {
  private readonly windows = new Map<string, { window: BrowserWindow; name: string }>();
  private readonly halt = new AbortController();

  constructor(private readonly options: ServerWindowOptions) {
    const windows = session.fromPartition(PARTITION);
    windows.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    windows.setPermissionCheckHandler(() => false);
    windows.protocol.handle(SERVER_SCHEME, async (request) => {
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: OPEN });
      const url = new URL(request.url);
      const answer = await options.relay(
        url.hostname,
        `${url.pathname}${url.search}`,
        request,
        this.halt.signal,
      );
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

  keep(servers: ManagedServer[]): void {
    for (const [id, held] of this.windows) {
      const server = servers.find((s) => s.id === id);
      if (server) this.rename(held, server);
      else held.window.destroy();
    }
  }

  closeAll(): void {
    this.halt.abort();
    for (const { window } of this.windows.values()) window.destroy();
  }

  show(server: ManagedServer): void {
    if (this.halt.signal.aborted) return;
    const held = this.windows.get(server.id);
    if (held && !held.window.isDestroyed()) {
      this.rename(held, server);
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

  private rename(held: { window: BrowserWindow; name: string }, server: ManagedServer): void {
    if (held.name === server.name) return;
    held.name = server.name;
    held.window.setTitle(server.name);
    this.load(held.window, server);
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
