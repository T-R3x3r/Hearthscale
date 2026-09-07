/**
 * The catalogue (`docs/launch/07-plugins-connectors-marketplace.md` D1, D2):
 * the seed the build ships, the conditional GET that replaces it wholesale,
 * and `<data>/market.json`, which holds the copy in force, its `ETag`, when
 * it was fetched and the ids this machine took from it.
 *
 * A listing is not an install, so a machine with no network browses the seed.
 * The periodic fetch runs only while something here came from the catalogue,
 * so a machine that installs nothing never contacts the host at all.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { MarketEntry } from '@hearthscale/contract';

/** The published catalogue this build reads. */
const REGISTRY_URL = 'https://t-r3x3r.github.io/hearthscale-scratch-registry/registry.json';

/** How long a fetched catalogue stands before it reads as stale, and how
 *  often the repeat fetches. */
const REFRESH_MS = 6 * 60 * 60 * 1000;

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
  /** The shipped folder whose `registry.json` is the seed catalogue. */
  bundledDir: string;
  log: (message: string) => void;
}

/** What `GET /market` answers. */
export interface MarketListing {
  entries: MarketEntry[];
  fetchedAt: string | null;
  stale: boolean;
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
    this.options.log(
      `${this.cache.installed.length} installed from the catalogue; fetching now and every ` +
        `${REFRESH_MS / 3_600_000} hours`,
    );
    this.timer = setInterval(() => void this.refreshLogged(), REFRESH_MS);
    void this.refreshLogged();
  }

  list(): MarketListing {
    return {
      entries: this.cache.entries,
      fetchedAt: this.cache.fetchedAt,
      stale: this.stale(),
    };
  }

  /** One conditional GET. A 200 replaces the entries; a 304 leaves them
   *  and records that the registry confirmed them. */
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
    return { status: 200, fetchedAt };
  }

  close(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
    this.options.log('the periodic catalogue fetch is off');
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
