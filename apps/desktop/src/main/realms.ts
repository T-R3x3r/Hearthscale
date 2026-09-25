/**
 * The realms: an app's own page runs in a shell-owned `WebContentsView`
 * on the app's storage partition, loading the platform's realm document
 * with the realm preload as its only bridge, under the Chromium sandbox.
 * The shell renderer says where each realm's slot lies and whether a card
 * covers it; this host places the view, clips it to the slot, and hides
 * it under a card, which also takes its input away. A guest's calls
 * reach the daemon on a realm token minted for it and never see it. The
 * views the shell hosts over a realm follow its placement.
 */
import { join } from 'node:path';
import type { RealmAppearance, RealmSlot } from '@hearthscale/contract';
import { BrowserWindow, WebContentsView, app, dialog, ipcMain, shell } from 'electron';
import type { Daemon } from './daemon.ts';

/** Where the shell renderer places one realm. */
export interface RealmPlacement {
  key: string;
  app: string;
  slot: RealmSlot;
  /** Device-independent pixels inside the window's content area; null
   *  while the slot is off screen. */
  bounds: { x: number; y: number; width: number; height: number } | null;
  /** False while a card stands over the slot. */
  visible: boolean;
}

interface Guest {
  key: string;
  app: string;
  view: WebContentsView;
  slot: RealmSlot | null;
  ready: boolean;
  /** Where the shell last placed the slot. */
  placement: Pick<RealmPlacement, 'bounds' | 'visible'> | null;
}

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
  private readonly guests = new Map<string, Guest>();
  private readonly byContents = new Map<number, Guest>();
  private catalogue = new Map<string, { name: string; version: string }>();

  constructor(
    private readonly win: BrowserWindow,
    private readonly daemon: Daemon,
    private readonly options: {
      appearance: () => RealmAppearance;
      /** The realm under this key moved, resized, showed or hid. */
      placed: (key: string) => void;
      /** The realm under this key is gone. */
      dropped: (key: string) => void;
    },
  ) {
    this.registerIpc();
  }

  /** The apps' names and versions, for the realm's own facts. */
  setCatalogue(entries: { id: string; name: string; version: string }[]): void {
    this.catalogue = new Map(entries.map((e) => [e.id, { name: e.name, version: e.version }]));
  }

  applyAppearance(): void {
    const appearance = this.options.appearance();
    for (const guest of this.guests.values()) {
      guest.view.webContents.send('hs:realm:appearance', appearance);
    }
  }

  /** The app a guest's webContents renders, or null for any other. */
  appOf(webContentsId: number): string | null {
    return this.byContents.get(webContentsId)?.app ?? null;
  }

  /** The guest a message came from, or null for any other sender. */
  guestOf(sender: Electron.WebContents): { key: string; app: string } | null {
    const guest = this.byContents.get(sender.id);
    return guest ? { key: guest.key, app: guest.app } : null;
  }

  /** Where the realm under a key lies, or null for none placed yet. */
  placementOf(key: string): Pick<RealmPlacement, 'bounds' | 'visible'> | null {
    return this.guests.get(key)?.placement ?? null;
  }

  /** The page of the realm under a key, or null for none. */
  contentsOf(key: string): Electron.WebContents | null {
    const guest = this.guests.get(key);
    return guest && !guest.view.webContents.isDestroyed() ? guest.view.webContents : null;
  }

  private place(placement: RealmPlacement): void {
    let guest = this.guests.get(placement.key);
    if (!guest) {
      const state = this.daemon.current();
      if (state.kind !== 'running') return;
      const view = new WebContentsView({
        webPreferences: {
          preload: join(import.meta.dirname, '../preload/realm.cjs'),
          partition: `persist:app-${placement.app}`,
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
        },
      });
      guest = {
        key: placement.key,
        app: placement.app,
        view,
        slot: null,
        ready: false,
        placement: null,
      };
      this.guests.set(placement.key, guest);
      this.byContents.set(view.webContents.id, guest);
      const contents = view.webContents;
      contents.on('will-navigate', (event) => event.preventDefault());
      contents.setWindowOpenHandler(() => ({ action: 'deny' }));
      contents.on('destroyed', () => this.byContents.delete(contents.id));
      // Half of the headless verification hook: realm pages print to the
      // terminal like the shell renderer does. A packaged build never reads it.
      if (!app.isPackaged && process.env.HEARTHSCALE_SHOT) {
        contents.on('console-message', (event) => {
          console.log(`[realm:${placement.app}:${event.level}] ${event.message}`);
        });
        contents.on('did-fail-load', (_e, code, description, url) => {
          console.log(`[realm:${placement.app}] load failed ${code} ${description} ${url}`);
        });
      }
      this.win.contentView.addChildView(view);
      // A slot that unmounted before the token came back has dropped the
      // guest; a closed guest loads nothing.
      void this.daemon
        .addGuest(contents, placement.app, this.win.webContents)
        .then(() => {
          if (!contents.isDestroyed())
            return contents.loadURL(`${state.url}/realm/${placement.app}`);
          return undefined;
        })
        .catch((e: unknown) => {
          console.log(`[realm:${placement.app}] ${e instanceof Error ? e.message : String(e)}`);
        });
    }
    const slotChanged =
      !guest.slot ||
      guest.slot.kind !== placement.slot.kind ||
      guest.slot.id !== placement.slot.id ||
      guest.slot.key !== placement.slot.key;
    guest.slot = placement.slot;
    if (slotChanged && guest.ready && !guest.view.webContents.isDestroyed()) {
      guest.view.webContents.send('hs:realm:slot', placement.slot);
    }
    const shown = placement.bounds !== null && placement.visible;
    guest.view.setVisible(shown);
    if (placement.bounds) {
      guest.view.setBounds({
        x: Math.round(placement.bounds.x),
        y: Math.round(placement.bounds.y),
        width: Math.max(0, Math.round(placement.bounds.width)),
        height: Math.max(0, Math.round(placement.bounds.height)),
      });
    }
    guest.placement = { bounds: placement.bounds, visible: placement.visible };
    this.options.placed(guest.key);
  }

  private drop(key: string): void {
    const guest = this.guests.get(key);
    if (!guest) return;
    this.guests.delete(key);
    this.byContents.delete(guest.view.webContents.id);
    this.options.dropped(key);
    this.win.contentView.removeChildView(guest.view);
    this.daemon.dropGuest(guest.view.webContents);
    guest.view.webContents.close();
  }

  /** Every realm goes: the app was disabled, updated or removed, or the
   *  daemon restarted. The shell places them again when it draws them. */
  dropAll(): void {
    for (const key of [...this.guests.keys()]) this.drop(key);
  }

  dropApp(id: string): void {
    for (const guest of [...this.guests.values()]) if (guest.app === id) this.drop(guest.key);
  }

  private registerIpc(): void {
    // From the shell renderer: where each realm lies.
    ipcMain.on('hs:realm:place', (event, placement: RealmPlacement) => {
      if (event.sender !== this.win.webContents) return;
      if (
        typeof placement?.key !== 'string' ||
        typeof placement.app !== 'string' ||
        !/^[a-z0-9][a-z0-9-]*$/.test(placement.app)
      ) {
        return;
      }
      this.place(placement);
    });
    ipcMain.on('hs:realm:drop', (event, key: string) => {
      if (event.sender !== this.win.webContents) return;
      if (typeof key === 'string') this.drop(key);
    });

    // From a guest: its own facts, the shell's picker, the shell's
    // navigation and its panels.
    ipcMain.on('hs:realm:info', (event) => {
      const guest = this.guestOf(event.sender);
      const meta = guest ? this.catalogue.get(guest.app) : null;
      event.returnValue = guest
        ? {
            app: { id: guest.app, name: meta?.name ?? guest.app, version: meta?.version ?? '' },
            appearance: this.options.appearance(),
          }
        : null;
    });
    ipcMain.on('hs:realm:ready', (event) => {
      const guest = this.byContents.get(event.sender.id);
      if (!guest) return;
      guest.ready = true;
      if (guest.slot) event.sender.send('hs:realm:slot', guest.slot);
    });
    // The picker is the person's act on this window; the grant is added on
    // the window's own attachment, and the mount follows from it.
    ipcMain.handle('hs:realm:pick-root', async (event, purpose: unknown, mode: unknown) => {
      const guest = this.guestOf(event.sender);
      if (!guest) throw new Error('no realm');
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
        principal: { kind: 'app', id: guest.app },
        right,
        subject: path,
        label: `${this.catalogue.get(guest.app)?.name ?? guest.app} may ${right === 'fs.write' ? 'read and write' : 'read'} ${path}`,
      });
      const environment = await client.apps.environment(guest.app);
      return environment.mounts.find((m) => m.path === path) ?? null;
    });
    ipcMain.handle('hs:realm:open', async (event, target: { url?: string; session?: string }) => {
      const guest = this.guestOf(event.sender);
      if (!guest) throw new Error('no realm');
      if (typeof target?.url === 'string' && /^https:\/\//i.test(target.url)) {
        await shell.openExternal(target.url);
        return;
      }
      if (typeof target?.session === 'string' && /^[0-9a-f-]{36}$/i.test(target.session)) {
        this.win.webContents.send('hs:realm-open-session', target.session);
      }
    });
    ipcMain.handle('hs:realm:panel', (event, action: unknown, raw: unknown) => {
      const guest = this.guestOf(event.sender);
      const request = panelRequest(raw);
      if (!guest || !request || (action !== 'open' && action !== 'close')) {
        throw new Error('a panel request names a panel id');
      }
      this.win.webContents.send('hs:realm-panel', { app: guest.app, action, ...request });
    });
  }
}
