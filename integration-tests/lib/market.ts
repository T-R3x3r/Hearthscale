/**
 * A Marketplace catalogue on loopback for the tests: the conditional GET
 * the daemon reads (`HEARTHSCALE_MARKET_URL`) with an ETag, and the
 * artifacts it lists, served from the same server. Packages are built with
 * the CLI's own `pack`, whose printed facts become the listing's facts.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { platformProgram, repo } from './repo.ts';
import {
  MANIFEST_API,
  type MarketEntry,
  type MarketPackageEntry,
} from '../../packages/contract/src/index.ts';

export interface Artifact {
  bytes: Uint8Array;
  /** Wait this long before the first byte. */
  delayMs?: number;
}

export class CatalogueServer {
  private entries: MarketEntry[] = [];
  private version = 1;
  private server: Server | null = null;
  private port = 0;
  /** Every catalogue request, with the ETag it named. */
  readonly requests: { ifNoneMatch: string | null; status: number }[] = [];
  /** Every artifact request, by name. */
  readonly downloads: string[] = [];
  readonly artifacts = new Map<string, Artifact>();
  /** A status the catalogue answers in place of its entries. */
  failWith: number | null = null;
  /** A body the catalogue answers in place of `{ entries }`. */
  body: unknown = undefined;

  get url(): string {
    return `http://127.0.0.1:${this.port}/api/market`;
  }

  get etag(): string {
    return `"catalogue-${this.version}"`;
  }

  artifactUrl(name: string): string {
    return `http://127.0.0.1:${this.port}/artifacts/${name}`;
  }

  /** Replaces the listing; the ETag moves with it. */
  list(entries: MarketEntry[]): void {
    this.entries = entries;
    this.version += 1;
  }

  get listed(): MarketEntry[] {
    return this.entries;
  }

  /** Listens on `port`, or on a free one; a restart takes the port it had. */
  async start(port = this.port): Promise<this> {
    this.server = createServer((req, res) => {
      const path = new URL(req.url ?? '/', 'http://x').pathname;
      if (path === '/api/market') {
        const ifNoneMatch = (req.headers['if-none-match'] as string | undefined) ?? null;
        const status =
          this.failWith ?? (ifNoneMatch === this.etag && this.body === undefined ? 304 : 200);
        this.requests.push({ ifNoneMatch, status });
        res.statusCode = status;
        if (status === 304) return res.end();
        res.setHeader('content-type', 'application/json');
        if (status !== 200) return res.end(JSON.stringify({ error: 'down' }));
        res.setHeader('etag', this.etag);
        return res.end(JSON.stringify(this.body ?? { entries: this.entries }));
      }
      const name = path.startsWith('/artifacts/') ? path.slice('/artifacts/'.length) : '';
      const artifact = this.artifacts.get(name);
      this.downloads.push(name);
      if (!artifact) {
        res.statusCode = 404;
        return res.end();
      }
      const send = () => {
        res.setHeader('content-type', 'application/zip');
        res.end(Buffer.from(artifact.bytes));
      };
      if (artifact.delayMs) setTimeout(send, artifact.delayMs);
      else send();
    });
    await new Promise<void>((resolve) => this.server!.listen(port, '127.0.0.1', resolve));
    this.port = (this.server.address() as AddressInfo).port;
    return this;
  }

  async close(): Promise<void> {
    const server = this.server;
    this.server = null;
    if (!server?.listening) return;
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

export interface Packed {
  zip: string;
  bytes: Uint8Array;
  sha256: string;
  size: number;
  tag: string;
  /** The consent facts `pack` printed; none for a theme. */
  facts: string[];
  output: string;
}

/** Runs `hearthscale pack <dir>` and reads what it printed and wrote. */
export async function pack(dir: string): Promise<Packed> {
  const output = await new Promise<string>((resolve, reject) => {
    const child = spawn(platformProgram(), ['pack', dir], {
      cwd: repo,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let text = '';
    child.stdout.on('data', (c: Buffer) => (text += c.toString('utf8')));
    child.stderr.on('data', (c: Buffer) => (text += c.toString('utf8')));
    child.on('error', reject);
    child.on('exit', (code) =>
      code === 0 ? resolve(text) : reject(new Error(`pack exited with ${code}:\n${text}`)),
    );
  });
  const zip = /packed \d+ files into (.+\.zip)/.exec(output)?.[1]?.trim();
  const tag = /release tag: (.+)/.exec(output)?.[1]?.trim();
  if (!zip || !tag) throw new Error(`pack printed no zip or tag:\n${output}`);
  const lines = output.split(/\r?\n/);
  const at = lines.findIndex((l) => l.startsWith('facts the listing publishes:'));
  const facts =
    at === -1
      ? []
      : lines
          .slice(at + 1)
          .filter((l) => l.startsWith('  '))
          .map((l) => l.trim());
  const bytes = new Uint8Array(await readFile(zip));
  return {
    zip,
    bytes,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    size: bytes.byteLength,
    tag,
    facts,
    output,
  };
}

const LISTED_AT = '2026-09-01T00:00:00.000Z';

/** A listing of a packed folder with an `app.json`, an app unless
 *  `extra` names another kind. */
export function packageEntry(
  manifest: {
    id: string;
    name: string;
    version: string;
    description: string;
    tools?: { name: string; title: string }[];
    asks?: { kind: string; title: string }[];
  },
  packed: Packed,
  url: string,
  extra: Partial<MarketPackageEntry> = {},
): MarketPackageEntry {
  return {
    kind: 'app',
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    description: manifest.description,
    payment: 'free',
    author: 'Integration tests',
    homepage: `https://example.invalid/${manifest.id}`,
    license: 'MIT',
    url,
    sha256: packed.sha256,
    bytes: packed.size,
    icon: 'data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%2F%3E',
    screenshots: [],
    readme: `https://example.invalid/${manifest.id}/README.md`,
    source: { repo: `tests/${manifest.id}`, publisher: 'tests', firstPublished: LISTED_AT },
    publishedAt: LISTED_AT,
    updatedAt: LISTED_AT,
    downloads: 0,
    api: MANIFEST_API,
    categories: ['utilities'],
    facts: packed.facts,
    titles: {
      tools: Object.fromEntries((manifest.tools ?? []).map((t) => [t.name, t.title])),
      asks: Object.fromEntries((manifest.asks ?? []).map((a) => [a.kind, a.title])),
    },
    ...extra,
  };
}
