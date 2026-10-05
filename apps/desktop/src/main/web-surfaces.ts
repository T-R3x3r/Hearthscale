/**
 * The web pages of apps: a `web` surface, and the page of a view surface's
 * tab. Each app's pages run on the app's own partition,
 * `persist:web-<app>`, with no preload. A request filter on the
 * partition lets a page reach only the hosts its app declares in
 * `environment.network`, its top document included, so a navigation
 * anywhere else is refused before it leaves the machine. A page is granted
 * only the device capabilities its app declares. The filter reads the
 * app's record again at each top-level navigation, so an app that is
 * disabled, removed or changed is held to what it is now.
 */
import {
  session,
  type BrowserWindow,
  type OnBeforeRequestListenerDetails,
  type Session,
} from 'electron';
import { networkCovers, type AppRecord, type ViewPermission } from '@hearthscale/contract';
import type { Daemon } from './daemon.ts';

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

export class WebSurfaces {
  /** The app each served partition's pages belong to. */
  private readonly served = new Map<Session, string>();
  /** Each app's record as last read. */
  private readonly known = new Map<string, AppRecord | null>();

  constructor(private readonly options: { daemon: Daemon; window: BrowserWindow }) {}

  /** The app whose pages a partition holds; null for any other partition. */
  appOf(partition: string): string | null {
    return PARTITION.exec(partition)?.[1] ?? null;
  }

  /** Whether a session is the partition of an app's web pages. */
  holds(held: Session): boolean {
    return this.served.has(held);
  }

  /** Holds the requests and permissions of one app's pages to its
   *  manifest; the first page of the partition sets this up. */
  serve(partition: string, app: string): void {
    const held = session.fromPartition(partition);
    if (this.served.has(held)) return;
    this.served.set(held, app);
    held.webRequest.onBeforeRequest((details, callback) => {
      void this.admits(app, details).then(
        (ok) => callback({ cancel: !ok }),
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
  }

  /** Whether the app declares every capability a page asks for. */
  private grants(app: string, wanted: ViewPermission[] | null): boolean {
    const declared = this.known.get(app)?.manifest.permissions ?? [];
    return wanted !== null && wanted.every((p) => declared.includes(p));
  }

  /** The app's record, read again when `fresh`. */
  private async record(app: string, fresh: boolean): Promise<AppRecord | null> {
    if (!fresh && this.known.has(app)) return this.known.get(app)!;
    const client = this.options.daemon.windowClient(this.options.window.webContents);
    const record = client ? await client.apps.get(app).catch(() => null) : null;
    this.known.set(app, record);
    return record;
  }

  /** Whether a page's request may go: to a host its app declares, while
   *  the app is enabled and declares a surface whose tab shows a page: a
   *  web surface, or a view surface in the rail or a tab. */
  private async admits(app: string, details: OnBeforeRequestListenerDetails): Promise<boolean> {
    const url = new URL(details.url);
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
