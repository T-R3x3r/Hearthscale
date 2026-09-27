/**
 * The views hosted over realms: each one a `<webview>` guest the shell
 * draws over the box a realm's chat keeps for a view, on a partition of
 * its own, loading the design system's view-host page on an origin of its
 * own with the view-host preload as its only bridge, under the Chromium
 * sandbox. The shell binds each guest to the one view it frames; the
 * page's calls reach the daemon on the window's attachment and never see a
 * token.
 */
import type { ViewMode, ViewTarget } from '@hearthscale/ui';
import { BrowserWindow, app, ipcMain, shell, webContents, type WebContents } from 'electron';
import type { Daemon } from './daemon.ts';

const PROXY_URL = 'hs-view://host/sandbox.html';
const VIEW_MODES: ViewMode[] = ['inline', 'panel', 'fullscreen'];

interface Host {
  target: ViewTarget;
  /** The view instances the daemon minted for this host. */
  instances: Set<string>;
}

/** A well-formed view target from the shell, or null. */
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
  const structured =
    result.structured && typeof result.structured === 'object' && !Array.isArray(result.structured)
      ? (result.structured as Record<string, unknown>)
      : null;
  return {
    app: t.app,
    view: t.view,
    session: t.session,
    call: t.call,
    toolName: t.toolName,
    arguments: t.arguments as Record<string, unknown>,
    result: {
      content: result.content as ViewTarget['result']['content'],
      ...(structured && { structured }),
      isError: result.isError,
    },
  };
}

const sameTarget = (a: ViewTarget, b: ViewTarget): boolean =>
  a.app === b.app && a.view === b.view && a.session === b.session && a.call === b.call;

export class ViewHosts {
  /** Every attached view-host guest, by webContents id; bound once the
   *  shell names the view it frames. */
  private readonly guests = new Map<number, Host | null>();

  constructor(
    private readonly win: BrowserWindow,
    private readonly daemon: Daemon,
  ) {
    this.registerIpc();
  }

  /** A view-host guest the shell's window attached: it never navigates
   *  and opens no window. */
  attach(contents: WebContents): void {
    this.guests.set(contents.id, null);
    contents.on('will-navigate', (event) => event.preventDefault());
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.once('destroyed', () => this.guests.delete(contents.id));
    // Half of the headless verification hook: view-host pages print to
    // the terminal like the shell renderer does. A packaged build never
    // reads it.
    if (!app.isPackaged && process.env.HEARTHSCALE_SHOT) {
      contents.on('console-message', (event) => {
        console.log(`[view:${event.level}] ${event.message}`);
      });
      contents.on('did-fail-load', (_e, code, description, url) => {
        console.log(`[view] load failed ${code} ${description} ${url}`);
      });
    }
  }

  private hostOf(sender: WebContents): Host {
    const host = this.guests.get(sender.id);
    if (!host) throw new Error('no view host');
    return host;
  }

  private client() {
    const client = this.daemon.windowClient(this.win.webContents);
    if (!client) throw new Error('the platform is not running');
    return client;
  }

  private registerIpc(): void {
    // From the shell: the one view a host guest frames, and where.
    ipcMain.on('hs:view:bind', (event, id: unknown, raw: unknown, mode: unknown) => {
      if (event.sender !== this.win.webContents || typeof id !== 'number') return;
      const target = targetOf(raw);
      const state = this.daemon.current();
      const contents = webContents.fromId(id);
      if (
        !contents ||
        !this.guests.has(id) ||
        !target ||
        !VIEW_MODES.includes(mode as ViewMode) ||
        state.kind !== 'running'
      ) {
        return;
      }
      this.guests.set(id, { target, instances: new Set() });
      contents.send('hs:view:setup', { target, mode, origin: state.url, proxyUrl: PROXY_URL });
    });

    // From a host page: the view's requests.
    ipcMain.handle('hs:view:resource', (event, appId: unknown, view: unknown) => {
      const host = this.hostOf(event.sender);
      if (appId !== host.target.app || view !== host.target.view) {
        throw new Error('a host frames the one view it was bound to');
      }
      return this.client().views.resource(host.target.app, host.target.view);
    });
    ipcMain.handle('hs:view:instance', async (event, raw: unknown) => {
      const host = this.hostOf(event.sender);
      const target = targetOf(raw);
      if (!target || !sameTarget(target, host.target)) {
        throw new Error('a host frames the one view it was bound to');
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
        if (typeof instance !== 'string' || !host.instances.has(instance)) {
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
      if (typeof instance !== 'string' || !host.instances.has(instance)) {
        throw new Error('this host holds no such view');
      }
      if (typeof id !== 'string') throw new Error('an asset read names an asset');
      return this.client().views.asset(instance, id);
    });
    ipcMain.handle('hs:view:open-link', async (event, url: unknown) => {
      this.hostOf(event.sender);
      if (typeof url !== 'string' || !/^https:\/\//i.test(url)) {
        throw new Error('only an https: link opens');
      }
      await shell.openExternal(url);
    });
  }
}
