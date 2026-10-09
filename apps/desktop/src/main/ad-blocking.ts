/**
 * Ad blocking in the person's browser: the EasyList filter list in a
 * blocking engine of `@ghostery/adblocker-electron`, for the web partition
 * of the app that is the person's browser and no other. The partition's
 * own request filter (`web-surfaces.ts`) hands the engine each request it
 * admits, because Electron keeps one request listener per event; the
 * engine's page preload and header listener hide ad elements as the
 * library itself attaches them. The engine is kept on disk as it
 * serializes itself, and a start after the list's own `Expires` time has
 * passed builds it again from the list. The person turns it on or off;
 * `ad-blocking.json` of the client's shared folder keeps the choice.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { ipcMain, session, type Session } from 'electron';
import { ElectronBlocker, fetchLists } from '@ghostery/adblocker-electron';
import { readSetting, writeSetting } from './setting-file.ts';

/** The filter list the engine is built from. */
const LIST = 'https://easylist.to/easylist/easylist.txt';

/** The page preload of the library, which asks for the page's element
 *  hiding rules. */
const PRELOAD = createRequire(import.meta.url).resolve('@ghostery/adblocker-electron-preload');

/** How long a list says it stays current, from its `! Expires:` line. */
function expiresOf(list: string): number | null {
  const found = /^! Expires: (\d+) (day|hour)s?/m.exec(list);
  if (!found) return null;
  return Number(found[1]) * (found[2] === 'day' ? 86_400_000 : 3_600_000);
}

export class AdBlocking {
  private engine: ElectronBlocker | null = null;
  private on = true;
  /** Each served partition of an app's web pages, and the id of the
   *  engine's preload registered in it while it blocks there. */
  private readonly served = new Map<string, { session: Session; preload: string | null }>();

  constructor(
    private readonly options: {
      /** Where the built engine is kept. */
      cacheDir: string;
      sharedDir: string;
      /** Whether an app is the person's browser now. */
      isBrowser: (app: string) => boolean;
    },
  ) {}

  private get switchFile(): string {
    return join(this.options.sharedDir, 'ad-blocking.json');
  }

  private get engineFile(): string {
    return join(this.options.cacheDir, 'engine.bin');
  }

  private get stampFile(): string {
    return join(this.options.cacheDir, 'engine.json');
  }

  /** Reads the switch, takes up the kept engine and builds a new one when
   *  the kept one is missing or its list has expired. */
  async start(): Promise<void> {
    this.on = (await readSetting(this.switchFile, 'on')) ?? true;
    ipcMain.handle('@ghostery/adblocker/inject-cosmetic-filters', (event, url, msg) =>
      this.engine?.onInjectCosmeticFilters(event, url, msg),
    );
    ipcMain.handle('@ghostery/adblocker/is-mutation-observer-enabled', (event) =>
      this.engine ? this.engine.onIsMutationObserverEnabled(event) : false,
    );
    const kept = await this.kept();
    if (kept) {
      this.engine = kept.engine;
      for (const [app] of this.served) this.apply(app);
    }
    if (!kept || Date.now() > kept.until) {
      this.build().catch((e: unknown) => {
        console.error(`ad blocking: ${e instanceof Error ? e.message : String(e)}`);
      });
    }
  }

  /** The engine kept on disk and until when its list is current; null
   *  when none is kept, or when the kept one does not read, as one an
   *  earlier version of the library wrote. */
  private async kept(): Promise<{ engine: ElectronBlocker; until: number } | null> {
    try {
      const stamp = JSON.parse(await readFile(this.stampFile, 'utf8')) as { until: number };
      const engine = ElectronBlocker.deserialize(await readFile(this.engineFile));
      return { engine, until: stamp.until };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') {
        console.error(
          `ad blocking: the kept engine does not read, so it is built again: ${e instanceof Error ? e.message : String(e)}`,
        );
      }
      return null;
    }
  }

  /** Builds the engine from the list and keeps it. The list comes through
   *  Chromium's network stack: Node's fetch, reading a body this large on
   *  a busy machine, can fail an assertion of its own on the socket's end,
   *  an exception no caller can catch. It comes on a session of its own,
   *  outside the window's, whose request filter admits no request of no
   *  frame. */
  private async build(): Promise<void> {
    const fetcher = session.fromPartition('ad-blocking-list');
    const [list] = await fetchLists((url) => fetcher.fetch(url), [LIST]);
    if (list === undefined) throw new Error(`${LIST} answered nothing`);
    const engine = ElectronBlocker.parse(list, {
      loadNetworkFilters: true,
      loadCosmeticFilters: true,
    });
    const lifetime = expiresOf(list);
    if (lifetime === null) throw new Error(`${LIST} names no Expires time`);
    await mkdir(this.options.cacheDir, { recursive: true });
    await writeFile(this.engineFile, engine.serialize());
    await writeFile(this.stampFile, `${JSON.stringify({ until: Date.now() + lifetime })}\n`);
    this.engine = engine;
    for (const [app] of this.served) this.apply(app);
  }

  /** Whether the engine blocks in an app's pages. */
  blocks(app: string): boolean {
    return this.on && this.engine !== null && this.options.isBrowser(app);
  }

  /** The engine's answer to a request the partition's filter admitted. */
  onBeforeRequest(
    details: Electron.OnBeforeRequestListenerDetails,
    callback: (response: Electron.CallbackResponse) => void,
  ): void {
    if (this.engine) this.engine.onBeforeRequest(details, callback);
    else callback({});
  }

  /** The first page of an app's partition. */
  attach(app: string, session: Session): void {
    if (this.served.has(app)) return;
    this.served.set(app, { session, preload: null });
    this.apply(app);
  }

  /** The person's browser changed, or the switch did. */
  applyAll(): void {
    for (const [app] of this.served) this.apply(app);
  }

  /** Whether ad blocking is on, for the person's browser; null for an
   *  app that is not the person's browser. */
  state(app: string): boolean | null {
    return this.options.isBrowser(app) ? this.on : null;
  }

  async set(on: boolean): Promise<void> {
    this.on = on;
    await writeSetting(this.switchFile, 'on', on);
    this.applyAll();
  }

  /** Attaches the engine's preload and header listener to a partition
   *  where it blocks, and takes them away where it does not. */
  private apply(app: string): void {
    const held = this.served.get(app);
    if (!held) return;
    const blocking = this.blocks(app);
    if (blocking && held.preload === null) {
      held.preload = held.session.registerPreloadScript({ type: 'frame', filePath: PRELOAD });
      held.session.webRequest.onHeadersReceived({ urls: ['<all_urls>'] }, (details, callback) =>
        this.engine ? this.engine.onHeadersReceived(details, callback) : callback({}),
      );
    } else if (!blocking && held.preload !== null) {
      held.session.unregisterPreloadScript(held.preload);
      held.session.webRequest.onHeadersReceived(null);
      held.preload = null;
    }
  }
}
