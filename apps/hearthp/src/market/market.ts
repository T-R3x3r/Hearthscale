/**
 * The catalogue: the seed the build ships, the conditional GET that
 * replaces it wholesale, and `<data>/market.json`, which holds the copy
 * in force. A machine with no network browses the seed, and the periodic
 * fetch runs only while something here came from the catalogue. An
 * install enables what it installed: the store page showed every consent
 * fact before the press, and the installer refuses an entry whose facts
 * disagree with the manifest. A package's `recommends` are installed
 * beside it when the person ticked them on the install confirm, and a
 * connector already installed is reused and attached. A fetched
 * catalogue that lists another version of something installed from it
 * installs that version the same way. A theme is the client's to
 * install and is refused here.
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, open, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { unzipSync } from 'fflate';
import {
  archiveFilter,
  consentFacts,
  isPlugin,
  parseConnectorManifest,
  parseManifest,
  type ConnectorConfig,
  type MarketConnectorEntry,
  type MarketEntry,
  type MarketListing,
  type MarketPackageEntry,
  type MarketRefresh,
  type PlatformEvent,
  type PrincipalRef,
} from '@hearthscale/contract';
import type { ConnectorSupervisor } from '../connectors/connectors.ts';
import { isLoopbackUrl, safeFetch } from '../connectors/oauth.ts';
import { atomicWrite } from '../tools/write.ts';

/** The published catalogue this build reads; `HEARTHSCALE_MARKET_URL`
 *  points a scratch daemon at another. */
const REGISTRY_URL = process.env.HEARTHSCALE_MARKET_URL ?? 'https://hearthscale.com/api/market';
/** A catalogue served from this machine may list artifacts served from
 *  this machine; the published catalogue lists https artifacts only. */
const LOCAL_REGISTRY = isLoopbackUrl(REGISTRY_URL);
const artifactAllowed = (url: string) =>
  url.startsWith('https:') || (LOCAL_REGISTRY && isLoopbackUrl(url));
/** How long a fetched catalogue stands before it reads as stale, and how
 *  often the repeat fetches. */
const REFRESH_MS = 6 * 60 * 60 * 1000;
/** How long a swap waits before its one retry: on Windows a just-stopped
 *  host's handles are released a moment after the process is gone. */
const SWAP_RETRY_MS = 500;

interface MarketCache {
  entries: MarketEntry[];
  /** The `ETag` the entries came with; null while the seed stands. */
  etag: string | null;
  fetchedAt: string | null;
  /** The ids this machine took from the catalogue. */
  installed: string[];
}

export interface MarketOptions {
  dataRoot: string;
  /** The shipped seed catalogue. */
  seedFile: string;
  /** The manifest major this host runs. */
  api: number;
  /** Whether `hearthscale dev` holds the id: a linked folder is the
   *  developer's own and no install writes over one. */
  devLinked(id: string): boolean;
  /** The version of the app folder an id names, or null while none. */
  installedVersion(id: string): string | null;
  /** Reads the folder an install put in place, and enables the app when
   *  `enable` is set and nothing on it needs a review. */
  adopt(id: string, by: PrincipalRef, enable: boolean): Promise<void>;
  /** Ends the app's turns and its host before its folder is replaced. */
  stopForUpdate(id: string): Promise<void>;
  connectors: ConnectorSupervisor;
  log(message: string): void;
  emit(event: PlatformEvent): void;
}

export class Market {
  private readonly file: string;
  private cache: MarketCache = { entries: [], etag: null, fetchedAt: null, installed: [] };
  private timer: ReturnType<typeof setInterval> | null = null;
  /** The last write of the cache, finished or not. */
  private saving: Promise<void> = Promise.resolve();
  /** The ids being installed right now; a second call for one of them is
   *  refused rather than raced. */
  private readonly installing = new Set<string>();

  constructor(private readonly options: MarketOptions) {
    this.file = join(options.dataRoot, 'market.json');
  }

  /** Loads the cache, or the seed when there is none, then, only while
   *  this machine took something from the catalogue, fetches once and
   *  every six hours after. The start never waits on the registry. */
  async init(): Promise<void> {
    this.cache = (await this.read()) ?? {
      entries: await this.seed(),
      etag: null,
      fetchedAt: null,
      installed: [],
    };
    if (this.cache.installed.length === 0) return;
    this.startRepeat();
    void this.refreshLogged();
  }

  entry(id: string): MarketEntry | undefined {
    return this.cache.entries.find((e) => e.id === id);
  }

  list(): MarketListing {
    return {
      entries: this.cache.entries,
      fetchedAt: this.cache.fetchedAt,
      stale: this.stale(),
      installed: this.cache.installed,
    };
  }

  /** The ids a package's listing recommends. */
  recommendsOf(entry: MarketPackageEntry): string[] {
    return entry.facts
      .filter((f) => f.startsWith('recommends:'))
      .map((f) => f.slice('recommends:'.length));
  }

  /**
   * Installs one entry the person pressed Install on: a package with the
   * recommended ids they ticked, or a connector. A recommended id that
   * is installed already is reused, and a recommended connector, ticked
   * or already installed, is attached to the app. `enable` is off for an
   * install accepted from an agent's suggestion, whose facts the person
   * has not seen: the package lands and waits on its enable card.
   */
  async install(
    id: string,
    by: PrincipalRef,
    recommends: string[] = [],
    enable = true,
  ): Promise<void> {
    const entry = this.entry(id);
    if (!entry) throw new Error(`${id} is not in the catalogue`);
    if (entry.kind === 'theme') throw new Error(`${id} is a theme, which the client installs`);
    if (entry.kind === 'connector') {
      await this.installConnector(entry, by);
      return;
    }
    await this.installArtifact(entry, by, enable);
    for (const extra of this.recommendsOf(entry)) {
      const wanted = this.entry(extra);
      if (!wanted || wanted.kind === 'theme') continue;
      const ticked = recommends.includes(extra);
      if (wanted.kind === 'connector') {
        if (!this.options.connectors.has(extra)) {
          if (!ticked) continue;
          await this.installConnector(wanted, by);
        }
        await this.options.connectors.setAttached(id, extra, true, by);
      } else if (ticked && this.options.installedVersion(extra) === null) {
        await this.installArtifact(wanted, by, enable);
      }
    }
  }

  /** A connector entry: an http address becomes a configuration; an
   *  artifact is fetched, verified and unpacked into the connector's
   *  folder, whose `connector.json` becomes the configuration. */
  private async installConnector(entry: MarketConnectorEntry, by: PrincipalRef): Promise<void> {
    if (this.installing.has(entry.id)) throw new Error('market.busy');
    this.installing.add(entry.id);
    try {
      await this.placeConnector(entry, by);
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      this.options.emit({ type: 'market.install', id: entry.id, phase: 'failed', error });
      this.options.log(`installing the connector ${entry.id} failed: ${error}`);
      throw e;
    } finally {
      this.installing.delete(entry.id);
    }
    await this.markInstalled(entry.id);
    this.options.log(`installed the connector ${entry.id} from the catalogue`);
    this.options.emit({ type: 'market.install', id: entry.id, phase: 'installed' });
  }

  private async placeConnector(entry: MarketConnectorEntry, by: PrincipalRef): Promise<void> {
    {
      if ('http' in entry) {
        await this.options.connectors.upsert(
          {
            id: entry.id,
            name: entry.name,
            transport: {
              kind: 'http',
              url: entry.http.url,
              ...(entry.http.headers && { headers: entry.http.headers }),
            },
            enabled: true,
            ...(entry.http.scope && { scope: entry.http.scope }),
            ...(entry.http.clientId && { clientId: entry.http.clientId }),
          },
          by,
        );
      } else {
        const folder = this.options.connectors.folderOf(entry.id);
        await this.stageAndSwap(
          entry.id,
          entry.artifact,
          folder,
          async (unpacked) => {
            const manifest = parseConnectorManifest(
              JSON.parse(await readFile(join(unpacked, 'connector.json'), 'utf8')),
            );
            if (manifest.id !== entry.id)
              throw new Error(`market.mismatch: the folder is not ${entry.id}`);
            if (manifest.version !== entry.artifact.version) {
              throw new Error(
                `market.mismatch: the folder is version ${manifest.version}, not the ${entry.artifact.version} the catalogue lists`,
              );
            }
            if (manifest.entry !== entry.artifact.entry) {
              throw new Error('market.mismatch: the folder names another entry than the listing');
            }
          },
          () => this.options.connectors.release(entry.id),
        );
        const manifest = parseConnectorManifest(
          JSON.parse(await readFile(join(folder, 'connector.json'), 'utf8')),
        );
        const config: ConnectorConfig = {
          id: entry.id,
          name: manifest.name,
          transport: { kind: 'stdio', entry: manifest.entry },
          enabled: true,
          ...(manifest.endpoints && { endpoints: manifest.endpoints }),
          ...(manifest.env && {
            envSecrets: Object.fromEntries(
              manifest.env.map((n) => [n, `connector:${entry.id}/${n}`]),
            ),
          }),
        };
        await this.options.connectors.upsert(config, by);
      }
    }
  }

  /** An app or plugin entry: fetched, weighed, hashed and unpacked in
   *  staging, moved into `<data>/apps/<id>` only when whole and matching,
   *  and adopted. */
  private async installArtifact(
    entry: MarketPackageEntry,
    by: PrincipalRef,
    enable: boolean,
  ): Promise<void> {
    const id = entry.id;
    if (this.options.devLinked(id)) throw new Error(`${id} is a dev-link on this machine`);
    if (this.installing.has(id)) throw new Error('market.busy');
    if (entry.api !== this.options.api) {
      throw new Error(
        entry.api > this.options.api
          ? `api.mismatch: ${entry.name} needs a newer Hearthscale`
          : `api.mismatch: ${entry.name} was built for an older Hearthscale`,
      );
    }
    this.installing.add(id);
    try {
      await this.stageAndSwap(
        id,
        entry,
        join(this.options.dataRoot, 'apps', id),
        async (unpacked) => {
          const manifest = parseManifest(
            JSON.parse(await readFile(join(unpacked, 'app.json'), 'utf8')),
          );
          if (manifest.id !== id) throw new Error(`market.mismatch: the package is not ${id}`);
          if (manifest.version !== entry.version) {
            throw new Error(
              `market.mismatch: the package is version ${manifest.version}, not the ${entry.version} the catalogue lists`,
            );
          }
          if (manifest.api !== entry.api) {
            throw new Error(`market.mismatch: the package is built for api ${manifest.api}`);
          }
          const facts = await consentFacts(manifest, await packageFiles(unpacked));
          if (facts.join('\n') !== entry.facts.join('\n')) {
            throw new Error(
              'market.mismatch: the package’s consent facts are not the ones the listing published',
            );
          }
          const kind = isPlugin(manifest) ? 'plugin' : 'app';
          if (kind !== entry.kind) {
            throw new Error(`market.mismatch: the package is a ${kind}, listed as a ${entry.kind}`);
          }
        },
        () => this.options.stopForUpdate(id),
      );
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      this.options.emit({ type: 'market.install', id, phase: 'failed', error });
      this.options.log(`installing ${id} failed: ${error}`);
      throw e;
    } finally {
      this.installing.delete(id);
    }
    await this.markInstalled(id);
    this.options.log(`installed ${id} ${entry.version} from the catalogue`);
    await this.options.adopt(id, by, enable);
    this.options.emit({ type: 'market.install', id, phase: 'installed' });
  }

  /** Installs every catalogue version that differs from the folder this
   *  machine took, one after another; a failure is a log line and the
   *  next one still runs. */
  private async applyUpdates(): Promise<void> {
    for (const id of this.cache.installed) {
      const entry = this.entry(id);
      if (!entry || (entry.kind !== 'app' && entry.kind !== 'plugin')) continue;
      const installed = this.options.installedVersion(id);
      if (installed === null || installed === entry.version || this.installing.has(id)) continue;
      this.options.log(`${id} ${installed} is installed and the catalogue lists ${entry.version}`);
      try {
        await this.installArtifact(entry, { kind: 'core' }, true);
      } catch (e) {
        this.options.log(`updating ${id} failed: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }

  /** The whole of one artifact install, from the first byte to the folder
   *  in its place. Every path it writes is under `<data>/market-staging`,
   *  outside the watched tree, and it leaves none behind. */
  private async stageAndSwap(
    id: string,
    artifact: { url: string; sha256: string; bytes: number; version: string },
    target: string,
    check: (unpacked: string) => Promise<void>,
    stopFirst: () => Promise<void>,
  ): Promise<void> {
    if (!artifactAllowed(artifact.url)) {
      throw new Error(`market.artifact: ${artifact.url} is not an https URL`);
    }
    const staging = join(this.options.dataRoot, 'market-staging');
    const part = join(staging, `${id}.part`);
    const unpacked = join(staging, `${id}-${artifact.version}`);
    const aside = join(staging, `${id}.old`);
    await mkdir(staging, { recursive: true });
    try {
      this.options.emit({ type: 'market.install', id, phase: 'downloading' });
      const got = await this.download(artifact, part);
      this.options.emit({ type: 'market.install', id, phase: 'verifying' });
      if (got.received !== artifact.bytes) {
        throw new Error(
          `market.artifact: ${id} is ${got.received} bytes, not the ${artifact.bytes} the catalogue lists`,
        );
      }
      if (got.digest !== artifact.sha256) {
        throw new Error(`market.artifact: ${id} does not hash to what the catalogue lists`);
      }
      this.options.emit({ type: 'market.install', id, phase: 'unpacking' });
      await this.unpack(id, part, unpacked);
      await check(unpacked);
      await this.swap(unpacked, target, aside, stopFirst);
    } finally {
      await rm(part, { force: true });
      await rm(unpacked, { recursive: true, force: true });
      await rm(aside, { recursive: true, force: true });
    }
  }

  /** Streams the artifact into `<id>.part`, hashing as it goes. A body
   *  that runs past the weight the catalogue lists is abandoned. */
  private async download(
    artifact: { url: string; bytes: number },
    part: string,
  ): Promise<{ received: number; digest: string }> {
    const response = await safeFetch(
      artifact.url,
      LOCAL_REGISTRY && isLoopbackUrl(artifact.url),
      {},
    );
    if (!response.ok || !response.body) {
      throw new Error(`market.artifact: ${artifact.url} answered ${response.status}`);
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
        if (received > artifact.bytes) {
          throw new Error(
            `market.artifact: the download is bigger than the ${artifact.bytes} bytes the catalogue lists`,
          );
        }
        hash.update(value);
        await handle.write(value);
      }
    } catch (e) {
      throw storageError(e);
    } finally {
      await reader.cancel().catch(() => {});
      await handle.close();
    }
    return { received, digest: hash.digest('hex') };
  }

  /** One `unzipSync` pass, capped from inside the filter. An entry naming
   *  a parent or an absolute path abandons the pass. */
  private async unpack(id: string, part: string, unpacked: string): Promise<void> {
    let files: Record<string, Uint8Array>;
    try {
      files = unzipSync(new Uint8Array(await readFile(part)), { filter: archiveFilter() });
    } catch (e) {
      throw new Error(`market.artifact: ${id}: ${e instanceof Error ? e.message : e}`);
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

  /** The last step: the old folder is deleted only once the new one
   *  stands in its place. */
  private async swap(
    unpacked: string,
    target: string,
    aside: string,
    stopFirst: () => Promise<void>,
  ): Promise<void> {
    const restore = async () => {
      if (existsSync(aside)) await rename(aside, target);
    };
    await mkdir(dirname(target), { recursive: true });
    if (existsSync(target)) {
      await stopFirst();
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

  /** Whether the catalogue's entry for an installed connector differs
   *  from the configuration on disk: the catalogue never rewrites what is
   *  configured, so a difference is a line on the connector's page. */
  connectorChanged(config: ConnectorConfig): boolean {
    if (!this.cache.installed.includes(config.id)) return false;
    const entry = this.entry(config.id);
    if (entry?.kind !== 'connector') return false;
    if ('http' in entry) {
      return (
        config.transport.kind !== 'http' ||
        entry.http.url !== config.transport.url ||
        JSON.stringify(entry.http.headers ?? {}) !==
          JSON.stringify(config.transport.headers ?? {}) ||
        entry.http.scope !== config.scope ||
        entry.http.clientId !== config.clientId
      );
    }
    return config.transport.kind !== 'stdio' || entry.artifact.entry !== config.transport.entry;
  }

  private async markInstalled(id: string): Promise<void> {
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

  /** One conditional GET. A 200 replaces the entries and starts the
   *  updates it calls for; a 304 leaves them. */
  async refresh(): Promise<MarketRefresh> {
    const response = await fetch(REGISTRY_URL, {
      headers: this.cache.etag ? { 'If-None-Match': this.cache.etag } : {},
    });
    const fetchedAt = new Date().toISOString();
    if (response.status === 304) {
      this.cache.fetchedAt = fetchedAt;
      await this.save();
      return { status: 304, fetchedAt };
    }
    if (!response.ok) throw new Error(`the catalogue answered ${response.status}`);
    const body = (await response.json()) as { entries?: MarketEntry[] };
    if (!Array.isArray(body.entries)) throw new Error('the catalogue carries no entries');
    this.cache.entries = body.entries;
    this.cache.etag = response.headers.get('etag');
    this.cache.fetchedAt = fetchedAt;
    await this.save();
    this.options.log(`the catalogue holds ${body.entries.length} entries`);
    this.options.emit({ type: 'market.changed' });
    void this.applyUpdates();
    return { status: 200, fetchedAt };
  }

  close(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
  }

  private startRepeat(): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.refreshLogged(), REFRESH_MS);
    this.timer.unref();
  }

  private stale(): boolean {
    const at = this.cache.fetchedAt;
    return at === null || Date.now() - Date.parse(at) > REFRESH_MS;
  }

  /** An unreachable registry is a log line, never a start-up failure. */
  private async refreshLogged(): Promise<void> {
    try {
      await this.refresh();
    } catch (e) {
      const cause = e instanceof Error && e.cause instanceof Error ? `: ${e.cause.message}` : '';
      this.options.log(
        `the catalogue could not be fetched: ${e instanceof Error ? e.message : e}${cause}`,
      );
    }
  }

  private async seed(): Promise<MarketEntry[]> {
    const text = await readFile(this.options.seedFile, 'utf8');
    return (JSON.parse(text) as { entries: MarketEntry[] }).entries;
  }

  private async read(): Promise<MarketCache | null> {
    try {
      return JSON.parse(await readFile(this.file, 'utf8')) as MarketCache;
    } catch {
      return null;
    }
  }

  /** Each write of the cache waits for the one before it: two renames onto
   *  one file at once fail on Windows. */
  private save(): Promise<void> {
    const written = this.saving.then(() =>
      atomicWrite(this.file, JSON.stringify(this.cache, null, 2)),
    );
    this.saving = written.catch(() => undefined);
    return written;
  }
}

/** The files of an unpacked package, as the consent facts need them. */
async function packageFiles(dir: string) {
  const { folderFiles } = await import('../apps/catalogue.ts');
  return folderFiles(dir);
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
