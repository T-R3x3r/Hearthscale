/**
 * The catalogue (`docs/launch/07-plugins-connectors-marketplace.md` D1, D2):
 * the seed the build ships, the conditional GET that replaces it wholesale,
 * and `<data>/market.json`, which holds the copy in force, its `ETag`, when
 * it was fetched and the ids this machine took from it.
 *
 * A listing is not an install, so a machine with no network browses the seed.
 * The periodic fetch runs only while something here came from the catalogue,
 * so a machine that installs nothing never contacts the host at all.
 *
 * An install enables what it installed, since the store page showed every
 * consent fact before the press and the installer refused an entry whose
 * facts disagree with the manifest. A fetched catalogue that lists a
 * different version of something installed from it installs that version
 * the same way; where its facts widened, the supervisor parks the app for
 * review as it does for any changed manifest.
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, open, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { unzipSync } from 'fflate';
import {
  consentedFacts,
  isPlugin,
  parseAppManifest,
  type ConnectorConfig,
  type MarketEntry,
  type PlatformEvent,
} from '@hearthscale/contract';
import { safeFetch } from './oauth.ts';

/** The published catalogue this build reads; `HEARTHSCALE_MARKET_URL`
 *  points a scratch daemon at another. */
const REGISTRY_URL = process.env.HEARTHSCALE_MARKET_URL ?? 'https://hearthscale.com/api/market';

/** How long a fetched catalogue stands before it reads as stale, and how
 *  often the repeat fetches. */
const REFRESH_MS = 6 * 60 * 60 * 1000;

/** What one artifact may unpack to and how many entries it may hold.
 *  `unzipSync` decompresses wholly in memory and a matching hash says
 *  nothing about what the bytes expand to, so the caps ride the filter
 *  and abandon the pass before the allocation grows. */
const MAX_UNPACKED_BYTES = 64 * 1024 * 1024;
const MAX_ARCHIVE_ENTRIES = 2000;

/** How long a swap waits before its one retry: on Windows a just-stopped
 *  host's handles are released a moment after the process is gone. */
const SWAP_RETRY_MS = 500;

/** The rows that carry an artifact. */
type ArtifactEntry = Extract<MarketEntry, { kind: 'app' | 'plugin' }>;

/** `<data>/market.json`. */
interface MarketCache {
  entries: MarketEntry[];
  /** The `ETag` the entries came with; null while the seed stands. */
  etag: string | null;
  /** When the registry last answered; null while the seed stands. */
  fetchedAt: string | null;
  /** The ids this machine took from the catalogue. */
  installed: string[];
}

export interface MarketOptions {
  dataRoot: string;
  /** The shipped folder whose `registry.json` is the seed catalogue and
   *  whose app folders `installBundledApps` owns. */
  bundledDir: string;
  /** The manifest major this host runs. */
  api: number;
  /** Whether `hearthscale dev` holds the id: a linked folder is the
   *  developer's own and no install writes over one. */
  devLinked: (id: string) => boolean;
  log: (message: string) => void;
  emit: (event: PlatformEvent) => void;
  /** Installing a `connector` entry is the connector registry's own
   *  `upsert` of the entry's template. */
  upsertConnector: (config: ConnectorConfig) => Promise<void>;
  /** The version of the app folder an id names, or null while there is
   *  none. */
  installedVersion: (id: string) => string | null;
  /** Reads the folder an install put in place and enables the app when
   *  nothing on it needs a review. */
  adopt: (id: string) => Promise<void>;
}

/** What `GET /market` answers. */
export interface MarketListing {
  entries: MarketEntry[];
  fetchedAt: string | null;
  stale: boolean;
  /** The ids this machine took from the catalogue. */
  installed: string[];
}

/** What `POST /market/refresh` answers: `status` is what the conditional
 *  GET returned — 200 replaced the entries, 304 confirmed the ones in hand. */
export interface MarketRefresh {
  status: 200 | 304;
  fetchedAt: string;
}

export class Market {
  private readonly file: string;
  private cache: MarketCache = { entries: [], etag: null, fetchedAt: null, installed: [] };
  private timer: ReturnType<typeof setInterval> | null = null;
  /** The ids being installed right now; a second call for one of them is
   *  refused rather than raced. */
  private readonly installing = new Set<string>();
  /** The install path with the turn-stopping an update needs, handed over
   *  by the server once it holds the running turns. */
  private update: ((id: string) => Promise<void>) | null = null;

  constructor(private readonly options: MarketOptions) {
    this.file = join(options.dataRoot, 'market.json');
  }

  /** Loads the cache, or the seed when there is none, then — only while
   *  this machine took something from the catalogue — fetches once and
   *  every six hours after. The start sequence never waits on the
   *  registry: an unreachable host must not hold up the daemon. */
  async init(): Promise<void> {
    this.cache = (await this.read()) ?? {
      entries: await this.seed(),
      etag: null,
      fetchedAt: null,
      installed: [],
    };
    if (this.cache.installed.length === 0) {
      this.options.log('nothing here came from the catalogue; the periodic fetch stays off');
      return;
    }
    this.options.log(`${this.cache.installed.length} installed from the catalogue; fetching now`);
    this.startRepeat();
    void this.refreshLogged();
  }

  /** One entry of the catalogue in force. */
  entry(id: string): MarketEntry | undefined {
    return this.cache.entries.find((e) => e.id === id);
  }

  /**
   * Installs a `connector` entry: the entry's template becomes the
   * configuration, written enabled because the Install click is the
   * consent, and the id joins `installed`. The connector is unauthorised —
   * `needs_auth` — until the user signs in. A re-install of a changed entry
   * runs this same path, and `upsert` drops a token issued for another
   * scope.
   */
  async installConnector(id: string): Promise<void> {
    const entry = this.entry(id);
    if (entry?.kind !== 'connector') throw new Error(`${id} is not a connector entry`);
    if (this.installing.has(id)) throw new Error('market.busy');
    this.installing.add(id);
    try {
      await this.options.upsertConnector({ ...entry.config, id, enabled: true });
    } finally {
      this.installing.delete(id);
    }
    await this.markInstalled(id);
    this.options.log(`installed the connector ${id} from the catalogue`);
  }

  /**
   * Installs an `app` or `plugin` entry: the artifact the entry names is
   * fetched, weighed, hashed and unpacked in staging, and only a whole
   * folder that matches the listing is moved into `<data>/apps/<id>`,
   * where the supervisor's watch finds it and the enable card asks for
   * consent. Where a folder is already there, `stopForUpdate` ends the
   * app's turns and its host and the old copy is renamed aside, so a swap
   * that fails leaves the copy that was working.
   */
  async installArtifact(id: string, stopForUpdate: () => Promise<void>): Promise<void> {
    const entry = this.entry(id);
    if (!entry || entry.kind === 'connector') throw new Error(`${id} is not an artifact entry`);
    if (entry.kind === 'theme') throw new Error(`${id} is a theme, which the client installs`);
    if (await this.reserved(id)) throw new Error(`${id} is already installed by Hearthscale`);
    if (this.installing.has(id)) throw new Error('market.busy');
    if (!entry.url.startsWith('https:')) {
      throw new Error(`market.artifact: ${entry.url} is not an https URL`);
    }
    if (entry.api !== this.options.api) {
      throw new Error(
        entry.api > this.options.api
          ? `api.mismatch: ${entry.name} needs a newer Hearthscale — update Hearthscale`
          : `api.mismatch: ${entry.name} was built for an older Hearthscale — update the app`,
      );
    }
    this.installing.add(id);
    try {
      await this.stageAndSwap(entry, stopForUpdate);
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      this.options.emit({ type: 'market/install', id, phase: 'failed', error });
      this.options.log(`installing ${id} failed: ${error}`);
      throw e;
    } finally {
      this.installing.delete(id);
    }
    await this.markInstalled(id);
    this.options.log(`installed ${id} ${entry.version} from the catalogue`);
    await this.options.adopt(id);
    this.options.emit({ type: 'market/install', id, phase: 'installed' });
  }

  /** Hands over the install path an update runs through. */
  attachUpdater(update: (id: string) => Promise<void>): void {
    this.update = update;
  }

  /** Installs every catalogue version that differs from the folder this
   *  machine took, one after another; a failure is a log line and the
   *  next one still runs. */
  private async applyUpdates(): Promise<void> {
    if (!this.update) return;
    for (const id of this.cache.installed) {
      const entry = this.entry(id);
      if (!entry || (entry.kind !== 'app' && entry.kind !== 'plugin')) continue;
      const installed = this.options.installedVersion(id);
      if (installed === null || installed === entry.version || this.installing.has(id)) continue;
      this.options.log(`${id} ${installed} is installed and the catalogue lists ${entry.version}`);
      try {
        await this.update(id);
      } catch (e) {
        this.options.log(`updating ${id} failed: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }

  /** The whole of one artifact install, from the first byte to the folder
   *  under `<data>/apps`. Every path it writes is under
   *  `<data>/market-staging`, which is outside the watched tree, and it
   *  leaves none of them behind. */
  private async stageAndSwap(
    entry: ArtifactEntry,
    stopForUpdate: () => Promise<void>,
  ): Promise<void> {
    const staging = join(this.options.dataRoot, 'market-staging');
    const part = join(staging, `${entry.id}.part`);
    const unpacked = join(staging, `${entry.id}-${entry.version}`);
    const aside = join(staging, `${entry.id}.old`);
    const target = join(this.options.dataRoot, 'apps', entry.id);
    await mkdir(staging, { recursive: true });
    try {
      this.options.emit({ type: 'market/install', id: entry.id, phase: 'downloading' });
      const got = await this.download(entry, part);
      this.options.emit({ type: 'market/install', id: entry.id, phase: 'verifying' });
      if (got.received !== entry.bytes) {
        throw new Error(
          `market.artifact: ${entry.id} is ${got.received} bytes, not the ${entry.bytes} the catalogue lists`,
        );
      }
      if (got.digest !== entry.sha256) {
        throw new Error(
          `market.artifact: ${entry.id} hashes to ${got.digest}, not the ${entry.sha256} the catalogue lists`,
        );
      }
      this.options.emit({ type: 'market/install', id: entry.id, phase: 'unpacking' });
      await this.unpack(entry, part, unpacked);
      await this.readManifest(entry, unpacked);
      await this.swap(unpacked, target, aside, stopForUpdate);
    } finally {
      await rm(part, { force: true });
      await rm(unpacked, { recursive: true, force: true });
      await rm(aside, { recursive: true, force: true });
    }
  }

  /** Streams the artifact into `<id>.part`, hashing as it goes. A body
   *  that runs past the weight the catalogue lists is abandoned mid-flight
   *  rather than written out. */
  private async download(
    entry: ArtifactEntry,
    part: string,
  ): Promise<{ received: number; digest: string }> {
    const response = await safeFetch(entry.url, false, {});
    if (!response.ok || !response.body) {
      throw new Error(`market.artifact: ${entry.url} answered ${response.status}`);
    }
    const hash = createHash('sha256');
    let received = 0;
    const handle = await open(part, 'w');
    const reader = response.body.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.byteLength;
        if (received > entry.bytes) {
          throw new Error(
            `market.artifact: ${entry.id} is bigger than the ${entry.bytes} bytes the catalogue lists`,
          );
        }
        hash.update(value);
        await handle.write(value);
      }
    } catch (e) {
      throw storageError(e);
    } finally {
      // Cancelling closes the connection, so a body that ran past the
      // weight the catalogue lists is never drained to its end.
      await reader.cancel().catch(() => {});
      await handle.close();
    }
    return { received, digest: hash.digest('hex') };
  }

  /** One `unzipSync` pass, capped from inside the filter, written out as
   *  regular files. An entry naming a parent or an absolute path is what
   *  abandons the pass, so nothing outside the staging folder is ever a
   *  candidate to write. */
  private async unpack(entry: ArtifactEntry, part: string, unpacked: string): Promise<void> {
    const names = new Set<string>();
    let total = 0;
    const files = unzipSync(new Uint8Array(await readFile(part)), {
      filter: ({ name, originalSize }) => {
        total += originalSize;
        if (total > MAX_UNPACKED_BYTES) {
          throw new Error(
            `market.artifact: ${entry.id} unpacks to more than ${MAX_UNPACKED_BYTES / 1024 / 1024} MB`,
          );
        }
        if (names.size >= MAX_ARCHIVE_ENTRIES) {
          throw new Error(
            `market.artifact: ${entry.id} holds more than ${MAX_ARCHIVE_ENTRIES} entries`,
          );
        }
        if (names.has(name)) throw new Error(`market.artifact: ${entry.id} names "${name}" twice`);
        names.add(name);
        if (isEscaping(name)) {
          throw new Error(`market.artifact: ${entry.id} holds the path "${name}"`);
        }
        return true;
      },
    });
    if (!files['app.json']) {
      throw new Error(`market.artifact: ${entry.id} carries no app.json at the archive root`);
    }
    try {
      for (const [name, bytes] of Object.entries(files)) {
        if (name.endsWith('/')) continue;
        const path = join(unpacked, name);
        await mkdir(dirname(path), { recursive: true });
        await writeFile(path, bytes);
      }
    } catch (e) {
      throw storageError(e);
    }
  }

  /** The installer is the authority over the listing: a manifest that
   *  disagrees with the row a person read is refused, so a drifted
   *  catalogue costs an install and never a quiet under-disclosure. */
  private async readManifest(entry: ArtifactEntry, unpacked: string): Promise<void> {
    const manifest = parseAppManifest(
      JSON.parse(await readFile(join(unpacked, 'app.json'), 'utf8')),
    );
    if (manifest.id !== entry.id) {
      throw new Error(`market.mismatch: the package is not ${entry.id}`);
    }
    if (manifest.version !== entry.version) {
      throw new Error(
        `market.mismatch: the package is version ${manifest.version}, not the ${entry.version} the catalogue lists`,
      );
    }
    if (manifest.api !== entry.api) {
      throw new Error(
        `market.mismatch: the package is built for api ${manifest.api}, not the ${entry.api} the catalogue lists`,
      );
    }
    if (consentedFacts(manifest).join('\n') !== entry.facts.join('\n')) {
      throw new Error(
        'market.mismatch: the package’s consent facts are not the ones the listing published',
      );
    }
    const kind = isPlugin(manifest) ? 'plugin' : 'app';
    if (kind !== entry.kind) {
      throw new Error(`market.mismatch: the package is a ${kind}, listed as a ${entry.kind}`);
    }
  }

  /** The last step, and the only one that touches the apps tree. The old
   *  folder is deleted only once the new one stands in its place. */
  private async swap(
    unpacked: string,
    target: string,
    aside: string,
    stopForUpdate: () => Promise<void>,
  ): Promise<void> {
    const restore = async () => {
      if (existsSync(aside)) await rename(aside, target);
    };
    if (existsSync(target)) {
      await stopForUpdate();
      await rename(target, aside);
    }
    try {
      await rename(unpacked, target);
    } catch (e) {
      if (!isBusy(e)) {
        await restore();
        throw e;
      }
      await new Promise((r) => setTimeout(r, SWAP_RETRY_MS));
      try {
        await rename(unpacked, target);
      } catch (retry) {
        await restore();
        throw retry;
      }
    }
    await rm(aside, { recursive: true, force: true });
  }

  /** Whether the id is one Hearthscale itself holds: `installBundledApps`
   *  overwrites the shipped folders on every boot, and a dev-linked record
   *  is a folder the developer owns. */
  private async reserved(id: string): Promise<boolean> {
    if (this.options.devLinked(id)) return true;
    const shipped = await readdir(this.options.bundledDir, { withFileTypes: true });
    return shipped.some((f) => f.isDirectory() && f.name === id);
  }

  /**
   * Whether the catalogue's entry for an installed connector differs from
   * the configuration on disk. The catalogue is what is on offer and never
   * what is configured, so a difference is a line on the connector's page
   * with a re-install behind it. The transport carries both the url and the
   * headers, so comparing it whole asks the same question as comparing
   * them one at a time.
   */
  connectorChanged(config: ConnectorConfig): boolean {
    if (!this.cache.installed.includes(config.id)) return false;
    const entry = this.entry(config.id);
    if (entry?.kind !== 'connector') return false;
    return (
      JSON.stringify(entry.config.transport) !== JSON.stringify(config.transport) ||
      entry.config.scope !== config.scope ||
      entry.config.clientId !== config.clientId
    );
  }

  /** Records an id this machine took from the catalogue. */
  async markInstalled(id: string): Promise<void> {
    if (this.cache.installed.includes(id)) return;
    this.cache.installed.push(id);
    await this.save();
    this.startRepeat();
  }

  /** Forgets an id this machine took from the catalogue; the last one to
   *  go ends the periodic fetch. */
  async dropInstalled(id: string): Promise<void> {
    if (!this.cache.installed.includes(id)) return;
    this.cache.installed = this.cache.installed.filter((i) => i !== id);
    await this.save();
    if (this.cache.installed.length === 0) this.close();
  }

  list(): MarketListing {
    return {
      entries: this.cache.entries,
      fetchedAt: this.cache.fetchedAt,
      stale: this.stale(),
      installed: this.cache.installed,
    };
  }

  /** One conditional GET. A 200 replaces the entries and starts the
   *  updates it calls for; a 304 leaves them and records that the
   *  registry confirmed them. */
  async refresh(): Promise<MarketRefresh> {
    const response = await fetch(REGISTRY_URL, {
      headers: this.cache.etag ? { 'If-None-Match': this.cache.etag } : {},
    });
    const fetchedAt = new Date().toISOString();
    if (response.status === 304) {
      this.cache.fetchedAt = fetchedAt;
      await this.save();
      this.options.log(`the catalogue is unchanged (304), ${this.cache.entries.length} entries`);
      return { status: 304, fetchedAt };
    }
    if (!response.ok) throw new Error(`the catalogue answered ${response.status}`);
    const body = (await response.json()) as { entries?: MarketEntry[] };
    if (!Array.isArray(body.entries)) throw new Error('the catalogue carries no entries');
    this.cache.entries = body.entries;
    this.cache.etag = response.headers.get('etag');
    this.cache.fetchedAt = fetchedAt;
    await this.save();
    this.options.log(`the catalogue holds ${body.entries.length} entries (200)`);
    void this.applyUpdates();
    return { status: 200, fetchedAt };
  }

  close(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
    this.options.log('the periodic catalogue fetch is off');
  }

  /** The six-hourly fetch, which runs only while something on this machine
   *  came from the catalogue. */
  private startRepeat(): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.refreshLogged(), REFRESH_MS);
    this.options.log(`the catalogue is fetched every ${REFRESH_MS / 3_600_000} hours`);
  }

  private stale(): boolean {
    const at = this.cache.fetchedAt;
    return at === null || Date.now() - Date.parse(at) > REFRESH_MS;
  }

  /** The start-up and six-hourly path: an unreachable registry is a log
   *  line, never a start-up failure. */
  private async refreshLogged(): Promise<void> {
    try {
      await this.refresh();
    } catch (e) {
      // `fetch` reports a dead host as a bare "fetch failed" and puts the
      // reason on the cause.
      const cause = e instanceof Error && e.cause instanceof Error ? `: ${e.cause.message}` : '';
      this.options.log(
        `the catalogue could not be fetched: ${e instanceof Error ? e.message : e}${cause}`,
      );
    }
  }

  private async seed(): Promise<MarketEntry[]> {
    const text = await readFile(join(this.options.bundledDir, 'registry.json'), 'utf8');
    return (JSON.parse(text) as { entries: MarketEntry[] }).entries;
  }

  private async read(): Promise<MarketCache | null> {
    try {
      return JSON.parse(await readFile(this.file, 'utf8')) as MarketCache;
    } catch {
      return null;
    }
  }

  private async save(): Promise<void> {
    await writeFile(this.file, JSON.stringify(this.cache, null, 2));
  }
}

/** A full disk is one refusal, wherever the write was. */
function storageError(e: unknown): unknown {
  return (e as NodeJS.ErrnoException | null)?.code === 'ENOSPC' ? new Error('storage.full') : e;
}

/** Whether the target of a rename is still held open. */
function isBusy(e: unknown): boolean {
  const code = (e as NodeJS.ErrnoException | null)?.code;
  return code === 'EBUSY' || code === 'EPERM';
}

/** Whether an archive entry names anything but a path inside the archive.
 *  A drive letter and a leading separator are absolute on one platform
 *  each, and both are refused on both. */
function isEscaping(name: string): boolean {
  return (
    name.split(/[\\/]/).includes('..') ||
    name.startsWith('/') ||
    name.startsWith('\\') ||
    /^[a-zA-Z]:/.test(name)
  );
}
