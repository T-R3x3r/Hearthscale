/**
 * The web pages of apps: a `web` surface, and the page of a view surface's
 * tab. Each app's pages run on the app's own partition,
 * `persist:web-<app>`, with no preload of the app's: the shell's own page
 * preload, in the page's isolated world, for its passwords
 * (`web-credentials.ts`) and for the local storage a `web` surface
 * declares for its entry's origin, and in the pages of the person's
 * browser the ad blocker's preload (`ad-blocking.ts`). The pages send the
 * user agent of a plain desktop Chrome. A request filter on the
 * partition lets a page reach only the hosts its app declares in
 * `environment.network`, its top document included, so a navigation
 * anywhere else is refused before it leaves the machine. A page is granted
 * only the device capabilities its app declares. The filter reads the
 * app's record again at each top-level navigation, so an app that is
 * disabled, removed or changed is held to what it is now. A page's
 * downloads go to the folder the person picked for the app's downloads,
 * which `download-folders.json` of the client's shared folder keeps, else
 * to the system's downloads folder, or where the person picks while the
 * app asks or the picked folder is gone; the window hears each one move.
 */
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import {
  app as electronApp,
  session,
  shell,
  type BrowserWindow,
  type DownloadItem,
  type OnBeforeRequestListenerDetails,
  type Session,
  type WebContents,
} from 'electron';
import {
  networkCovers,
  TAB_ICON_CHARS,
  type AppRecord,
  type ViewPermission,
  type WebDevice,
  type WebDownload,
} from '@hearthscale/contract';
import type { Daemon } from './daemon.ts';
import { readSettings, writeSettings } from './setting-file.ts';
import type { AdBlocking } from './ad-blocking.ts';

const PARTITION = /^persist:web-([a-z0-9][a-z0-9-]*)$/;

/** The schemes a page reaches the network by, with their own ports. */
const PORTS: Record<string, number> = { 'http:': 80, 'https:': 443, 'ws:': 80, 'wss:': 443 };

/** What a page asks Chromium for, as the manifest names it. */
function asked(permission: string, media: readonly string[]): ViewPermission[] | null {
  if (permission === 'geolocation') return ['geolocation'];
  if (permission === 'clipboard-sanitized-write') return ['clipboard-write'];
  if (permission !== 'media') return null;
  const wanted = media.flatMap((m) =>
    m === 'video' ? ['camera' as const] : m === 'audio' ? ['microphone' as const] : [],
  );
  return wanted.length === media.length && wanted.length > 0 ? wanted : null;
}

/** The user agent a desktop Chrome of the same version sends: Electron's
 *  own without the app's name and Electron's version, and with the version
 *  Chrome reduces to its major. */
function plainChrome(agent: string): string {
  return agent
    .replace(/(\(KHTML, like Gecko\)) (?!Chrome\/)\S+ /, '$1 ')
    .replace(/ Electron\/\S+/, '')
    .replace(/Chrome\/(\d+)\.[\d.]+/, 'Chrome/$1.0.0.0');
}

/** A path in a folder for a file of this name that holds no file yet:
 *  the name itself, else the name with a count before its extension. */
function freePath(folder: string, name: string): string {
  const ext = extname(name);
  const stem = name.slice(0, name.length - ext.length);
  let path = join(folder, name);
  for (let n = 1; existsSync(path); n += 1) path = join(folder, `${stem} (${n})${ext}`);
  return path;
}

/** A download of an app's pages as the window hears it: the app, the
 *  page that started it by its contents id, and the download. */
export interface WebDownloadNote {
  app: string;
  contents: number | null;
  download: WebDownload;
}

/** A download of an app's page: the item while it runs, and the file once
 *  it is saved. */
interface HeldDownload {
  app: string;
  item: DownloadItem | null;
  path: string | null;
}

export class WebSurfaces {
  /** The app each served partition's pages belong to. */
  private readonly served = new Map<Session, string>();
  /** Each app's record as last read. */
  private readonly known = new Map<string, AppRecord | null>();
  /** The apps whose downloads ask where to save them. */
  private readonly asking = new Set<string>();
  /** The folder the person picked for each app's downloads. */
  private folders = new Map<string, string>();
  /** The downloads of this window's pages, by their ids. */
  private readonly downloads = new Map<string, HeldDownload>();

  constructor(
    private readonly options: {
      daemon: Daemon;
      window: BrowserWindow;
      adBlocking: AdBlocking;
      sharedDir: string;
    },
  ) {}

  private get foldersFile(): string {
    return join(this.options.sharedDir, 'download-folders.json');
  }

  /** Reads the folders the person picked for apps' downloads. */
  async start(): Promise<void> {
    const held = (await readSettings(this.foldersFile)) ?? {};
    for (const [app, folder] of Object.entries(held)) {
      if (typeof folder !== 'string')
        throw new Error(`${this.foldersFile} holds no folder of ${app}.`);
      this.folders.set(app, folder);
    }
  }

  /** The app whose pages a partition holds; null for any other partition. */
  appOf(partition: string): string | null {
    return PARTITION.exec(partition)?.[1] ?? null;
  }

  /** Whether a session is the partition of an app's web pages. */
  holds(held: Session): boolean {
    return this.served.has(held);
  }

  /** The app whose web pages a session holds; null for any other. */
  appFor(held: Session): string | null {
    return this.served.get(held) ?? null;
  }

  /** Holds the requests and permissions of one app's pages to its
   *  manifest; the first page of the partition sets this up. */
  serve(partition: string, app: string): void {
    const held = session.fromPartition(partition);
    if (this.served.has(held)) return;
    this.served.set(held, app);
    held.setUserAgent(plainChrome(held.getUserAgent()));
    // The one request listener of the partition: the app's network first,
    // then, in the person's browser, the ad blocker.
    held.webRequest.onBeforeRequest((details, callback) => {
      void this.admits(app, details).then(
        (ok) => {
          if (!ok) callback({ cancel: true });
          else if (this.options.adBlocking.blocks(app)) {
            this.options.adBlocking.onBeforeRequest(details, callback);
          } else callback({});
        },
        () => callback({ cancel: true }),
      );
    });
    held.setPermissionRequestHandler((_contents, permission, callback, details) => {
      const media = 'mediaTypes' in details ? (details.mediaTypes ?? []) : [];
      callback(this.grants(app, asked(permission, media)));
    });
    held.setPermissionCheckHandler((_contents, permission, _origin, details) =>
      this.grants(app, asked(permission, details.mediaType ? [details.mediaType] : [])),
    );
    held.on('will-download', (_event, item, contents) => this.download(app, item, contents));
    held.registerPreloadScript({
      type: 'frame',
      filePath: join(import.meta.dirname, '../preload/web-page.cjs'),
    });
    this.options.adBlocking.attach(app, held);
  }

  /** Draws a page as a device's screen draws it, at `fit` of its size,
   *  or as its own element again with null. */
  device(contents: WebContents, device: (WebDevice & { fit: number }) | null): void {
    if (!device) {
      contents.disableDeviceEmulation();
      return;
    }
    const size = { width: Math.round(device.width), height: Math.round(device.height) };
    contents.enableDeviceEmulation({
      screenPosition: device.mobile ? 'mobile' : 'desktop',
      screenSize: size,
      viewSize: size,
      viewPosition: { x: 0, y: 0 },
      deviceScaleFactor: device.scale,
      scale: device.fit,
    });
  }

  /** Clears what an app's pages keep on their partition. */
  async clear(app: string, what: { cookies: boolean; cache: boolean }): Promise<void> {
    const held = session.fromPartition(`persist:web-${app}`);
    if (what.cookies) await held.clearStorageData();
    if (what.cache) await held.clearCache();
  }

  /** A page's icon as a `data:` picture a tab may show: the page's own
   *  `data:` picture, or the picture at its address, read on the
   *  partition of the app's pages under its network rule; null for
   *  anything else, or for a picture too large for a tab. */
  async icon(app: string, url: string): Promise<string | null> {
    if (/^data:image\//i.test(url)) return url.length <= TAB_ICON_CHARS ? url : null;
    if (!/^https?:\/\//i.test(url)) return null;
    const held = session.fromPartition(`persist:web-${app}`);
    if (!this.served.has(held)) return null;
    const answer = await held.fetch(url).catch(() => null);
    const type = answer?.headers.get('content-type')?.split(';')[0]?.trim() ?? '';
    if (!answer?.ok || !type.startsWith('image/')) return null;
    const icon = `data:${type};base64,${Buffer.from(await answer.arrayBuffer()).toString('base64')}`;
    return icon.length <= TAB_ICON_CHARS ? icon : null;
  }

  /** Whether an app's downloads ask where to save them. */
  setAsking(app: string, ask: boolean): void {
    if (ask) this.asking.add(app);
    else this.asking.delete(app);
  }

  /** The folder the person picked for an app's downloads; null for the
   *  system's downloads folder. */
  folder(app: string): string | null {
    return this.folders.get(app) ?? null;
  }

  /** Keeps the folder an app's downloads go to, or the system's downloads
   *  folder again with null. */
  async setFolder(app: string, folder: string | null): Promise<void> {
    const next = new Map(this.folders);
    if (folder === null) next.delete(app);
    else next.set(app, folder);
    await writeSettings(this.foldersFile, Object.fromEntries(next));
    this.folders = next;
  }

  /** Opens a finished download, shows it in its folder, or cancels it;
   *  only a download of `app`'s pages. */
  act(app: string, id: string, action: 'open' | 'show' | 'cancel'): void {
    const held = this.downloads.get(id);
    if (!held || held.app !== app) return;
    if (action === 'cancel') held.item?.cancel();
    else if (held.path !== null) {
      if (action === 'open') void shell.openPath(held.path);
      else shell.showItemInFolder(held.path);
    }
  }

  /** A download of an app's page: into the app's downloads folder under
   *  a name no file there holds, or where the person picks when the app
   *  asks or the folder is gone; the window hears it start, move and
   *  end. */
  private download(app: string, item: DownloadItem, contents: WebContents | undefined): void {
    const id = randomUUID();
    const held: HeldDownload = { app, item, path: null };
    this.downloads.set(id, held);
    const folder = this.folders.get(app) ?? electronApp.getPath('downloads');
    if (this.asking.has(app) || !existsSync(folder)) {
      item.setSaveDialogOptions({ defaultPath: join(folder, item.getFilename()) });
    } else {
      item.setSavePath(freePath(folder, item.getFilename()));
    }
    const tell = (state: WebDownload['state']) => {
      const { window } = this.options;
      if (window.isDestroyed()) return;
      const note: WebDownloadNote = {
        app,
        contents: contents && !contents.isDestroyed() ? contents.id : null,
        download: {
          id,
          url: item.getURL(),
          name: item.getSavePath() ? basename(item.getSavePath()) : item.getFilename(),
          state,
          received: item.getReceivedBytes(),
          total: item.getTotalBytes(),
        },
      };
      window.webContents.send('hs:web-download', note);
    };
    item.on('updated', (_event, state) =>
      tell(state === 'interrupted' ? 'interrupted' : 'progressing'),
    );
    item.once('done', (_event, state) => {
      tell(state);
      held.item = null;
      if (state === 'completed') held.path = item.getSavePath();
    });
    tell('progressing');
  }

  /** The local storage the app's `web` surfaces declare for an origin,
   *  as the app's record last read holds it; the record is read again at
   *  each top-level navigation, before the page's document loads. */
  storage(app: string, origin: string): Record<string, string> {
    const held: Record<string, string> = {};
    for (const surface of this.known.get(app)?.manifest.surfaces ?? []) {
      if (surface.kind === 'web' && surface.storage && new URL(surface.entry).origin === origin) {
        Object.assign(held, surface.storage);
      }
    }
    return held;
  }

  /** Whether the app declares every capability a page asks for. */
  private grants(app: string, wanted: ViewPermission[] | null): boolean {
    const declared = this.known.get(app)?.manifest.permissions ?? [];
    return wanted !== null && wanted.every((p) => declared.includes(p));
  }

  /** The app's record, read again when `fresh`. */
  private async record(app: string, fresh: boolean): Promise<AppRecord | null> {
    if (!fresh && this.known.has(app)) return this.known.get(app)!;
    const client = this.options.daemon.windowClient();
    const record = client ? await client.apps.get(app).catch(() => null) : null;
    this.known.set(app, record);
    return record;
  }

  /** Whether a page's request may go: to a host its app declares, while
   *  the app is enabled and declares a surface whose tab shows a page: a
   *  web surface, or a view surface in the rail or a tab. */
  private async admits(app: string, details: OnBeforeRequestListenerDetails): Promise<boolean> {
    const url = new URL(details.url);
    // A page's own data stays on the machine.
    if (url.protocol === 'data:' || url.protocol === 'blob:' || details.url === 'about:blank') {
      return true;
    }
    const port = PORTS[url.protocol];
    if (port === undefined) return false;
    const record = await this.record(app, details.resourceType === 'mainFrame');
    return (
      record !== null &&
      record.state === 'enabled' &&
      (record.manifest.surfaces ?? []).some(
        (s) => s.kind === 'web' || s.placements.some((p) => p !== 'inline'),
      ) &&
      networkCovers(
        record.manifest.environment?.network ?? [],
        url.hostname,
        Number(url.port) || port,
      )
    );
  }
}
