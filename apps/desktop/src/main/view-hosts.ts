/**
 * The views hosted over realms: each one a `<webview>` guest the shell
 * draws over the box a realm's chat keeps for a view, on a partition of
 * its own, loading the design system's view-host page on an origin of its
 * own with the view-host preload as its only bridge, under the Chromium
 * sandbox. The shell binds each guest to the one view it frames; the
 * page's calls reach the daemon on the window's attachment and never see a
 * token. A file any hosted view hands over is saved here, where the person
 * picks.
 */
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ViewMessage, ViewTarget } from '@hearthscale/ui';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  shell,
  webContents,
  type WebContents,
} from 'electron';
import { viewProxyUrl } from '../shared/view-host.ts';
import type { Daemon } from './daemon.ts';
import { fileName } from './files.ts';
import { pickRoot } from './realms.ts';

const SESSION_ID = /^[0-9a-f-]{36}$/i;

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

  /** A view-host guest the shell's window attached, unbound until the
   *  shell names its view. */
  attach(contents: WebContents): void {
    this.guests.set(contents.id, null);
    contents.once('destroyed', () => this.guests.delete(contents.id));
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
    ipcMain.on('hs:view:bind', (event, id: unknown, raw: unknown) => {
      if (event.sender !== this.win.webContents || typeof id !== 'number') return;
      const target = targetOf(raw);
      const state = this.daemon.current();
      const contents = webContents.fromId(id);
      if (!contents || !this.guests.has(id) || !target || state.kind !== 'running') {
        return;
      }
      this.guests.set(id, { target, instances: new Set() });
      contents.send('hs:view:setup', {
        target,
        origin: state.url,
        proxyUrl: viewProxyUrl(target.app, target.view),
      });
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
    ipcMain.handle('hs:view:read', (event, instance: unknown, uri: unknown, meta: unknown) => {
      if (typeof uri !== 'string') throw new Error('a read names a resource');
      return this.client().views.read(
        this.instanceOf(event.sender, instance),
        uri,
        typeof meta === 'object' && meta !== null && !Array.isArray(meta)
          ? (meta as Record<string, unknown>)
          : undefined,
      );
    });
    ipcMain.handle('hs:view:write', (event, instance: unknown, write: unknown) => {
      const raw = (write ?? {}) as Partial<{
        uri: unknown;
        ifMatch: unknown;
        text: unknown;
        blob: unknown;
      }>;
      if (typeof raw.uri !== 'string') throw new Error('a write names a file');
      const version = typeof raw.ifMatch === 'string' ? { ifMatch: raw.ifMatch } : {};
      const bytes =
        typeof raw.text === 'string'
          ? { text: raw.text }
          : typeof raw.blob === 'string'
            ? { blob: raw.blob }
            : null;
      if (!bytes) throw new Error('a write holds its text or its blob');
      return this.client().views.write(this.instanceOf(event.sender, instance), {
        uri: raw.uri,
        ...version,
        ...bytes,
      });
    });
    for (const verb of ['subscribe', 'unsubscribe'] as const) {
      ipcMain.handle(`hs:view:${verb}`, (event, instance: unknown, uri: unknown) => {
        if (typeof uri !== 'string') throw new Error('a watch names a file');
        return this.client().views[verb](this.instanceOf(event.sender, instance), uri);
      });
    }
    ipcMain.handle('hs:view:context', (event, instance: unknown, update: unknown) => {
      const raw = (update ?? {}) as {
        content?: unknown;
        structuredContent?: unknown;
        activation?: unknown;
      };
      if (!Array.isArray(raw.content)) throw new Error('an update holds its content blocks');
      return this.client().views.context(this.instanceOf(event.sender, instance), {
        content: raw.content as object[],
        ...(raw.structuredContent !== null &&
          typeof raw.structuredContent === 'object' && {
            structuredContent: raw.structuredContent as Record<string, unknown>,
          }),
        activation: raw.activation === true,
      });
    });
    ipcMain.handle('hs:view:message', (event, instance: unknown, message: unknown) => {
      const raw = (message ?? {}) as Partial<ViewMessage>;
      if (!Array.isArray(raw.content)) throw new Error('a message holds its content blocks');
      return this.client().views.message(this.instanceOf(event.sender, instance), {
        content: raw.content,
        ...(raw.target === 'new' && { target: 'new' as const }),
        ...(raw.send === false && { send: false }),
        activation: raw.activation === true,
      });
    });
    // A conversation a view's message started opens in the shell, as a
    // notification's click opens one.
    ipcMain.handle('hs:view:show', (event, session: unknown) => {
      this.hostOf(event.sender);
      if (typeof session !== 'string' || !SESSION_ID.test(session)) return;
      this.win.webContents.send('hs:open-session', session);
    });
    // The save dialog is the person's consent; the bytes are the ones the
    // view handed over, for the shell's own frames and for a view host.
    ipcMain.handle('hs:view:download', async (event, file: unknown) => {
      if (event.sender !== this.win.webContents) this.hostOf(event.sender);
      const raw = (file ?? {}) as Partial<{ name: unknown; text: unknown; blob: unknown }>;
      const bytes =
        typeof raw.text === 'string'
          ? Buffer.from(raw.text, 'utf8')
          : typeof raw.blob === 'string'
            ? Buffer.from(raw.blob, 'base64')
            : null;
      if (!bytes || typeof raw.name !== 'string')
        throw new Error('a file holds its name and bytes');
      const picked = await dialog.showSaveDialog(this.win, {
        defaultPath: join(app.getPath('downloads'), fileName(raw.name) || 'download'),
      });
      if (picked.canceled || !picked.filePath) return false;
      await writeFile(picked.filePath, bytes);
      return true;
    });
    // The system's picker for a view the window frames, after the person's
    // click inside it.
    ipcMain.handle(
      'hs:view:pick-root',
      async (event, appId: unknown, purpose: unknown, shape: unknown, mode: unknown) => {
        if (event.sender !== this.win.webContents || typeof appId !== 'string') {
          throw new Error('the window opens the picker for the views it frames');
        }
        const client = this.client();
        const { manifest } = await client.apps.get(appId);
        return pickRoot(this.win, client, { id: appId, name: manifest.name }, purpose, shape, mode);
      },
    );
    ipcMain.handle('hs:view:open-link', async (event, url: unknown) => {
      this.hostOf(event.sender);
      if (typeof url !== 'string' || !/^https:\/\//i.test(url)) {
        throw new Error('only an https: link opens');
      }
      await shell.openExternal(url);
    });
  }

  /** The instance a host names, which it must have minted. */
  private instanceOf(sender: WebContents, instance: unknown): string {
    const host = this.hostOf(sender);
    if (typeof instance !== 'string' || !host.instances.has(instance)) {
      throw new Error('this host holds no such view');
    }
    return instance;
  }
}
