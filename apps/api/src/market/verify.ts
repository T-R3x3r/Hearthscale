import { and, desc, eq, isNotNull } from 'drizzle-orm';
import { marketEntry, marketScan, type ScanFinding } from '@hearthscale/db';
import type { MarketEntry } from '@hearthscale/contract';
import { config } from '../config.js';
import { getDb } from '../db/client.js';
import { repository } from './github.js';
import type { EntryRow } from './registry.js';

/**
 * Build verification: a publisher links a source repository, public or
 * private, on which they installed the Hearthscale GitHub App. For every
 * listed version from then on the api starts a run in the verify repository,
 * where GitHub's own runner checks the tag out, builds the package the way
 * `hearthscale pack` does and compares every file with the release's asset.
 * The run leaves its outcome as a file in that repository, which the api
 * reads on its poll: a match writes the listing's verified mark, a mismatch
 * a warning on the scan and no mark, and neither withholds the release.
 */

/** Whether the verify repository is reachable from this api. */
export const canVerify = (): boolean => config.github.verifyToken !== '';

/** The page on which a publisher installs the App on a repository. */
export const appInstallUrl = (): string =>
  `https://github.com/apps/${config.github.appSlug}/installations/new`;

async function verifyApi(path: string, init?: RequestInit): Promise<Response> {
  return fetch(`https://api.github.com/repos/${config.github.verifyRepo}${path}`, {
    ...init,
    headers: {
      accept: 'application/vnd.github+json',
      'user-agent': 'hearthscale-registry',
      'x-github-api-version': '2022-11-28',
      authorization: `Bearer ${config.github.verifyToken}`,
      ...(init?.headers ?? {}),
    },
  });
}

/** The path of the outcome file a run leaves for one version. */
const outcomePath = (id: string, tag: string) => `/contents/results/${id}-${tag}.json`;

/** Starts a run for the row's listed version, where a source is linked
 *  and no run is in flight for that version. An outcome an earlier run
 *  left for the version is deleted first, so the read that follows sees
 *  this run's. */
export async function dispatchVerify(row: EntryRow): Promise<void> {
  if (!canVerify() || !row.sourceRepo) return;
  const entry = row.entry as MarketEntry | null;
  if (!entry || !('version' in entry) || row.verifyTag === entry.version) return;
  const [owner, name] = row.sourceRepo.split('/');
  const earlier = await verifyApi(outcomePath(row.id, entry.version));
  if (earlier.status === 200) {
    const { sha } = (await earlier.json()) as { sha: string };
    await verifyApi(outcomePath(row.id, entry.version), {
      method: 'DELETE',
      body: JSON.stringify({ message: `clear ${row.id} ${entry.version}`, sha }),
    });
  }
  const response = await verifyApi('/dispatches', {
    method: 'POST',
    body: JSON.stringify({
      event_type: 'verify',
      client_payload: {
        id: row.id,
        tag: entry.version,
        source: row.sourceRepo,
        owner,
        name,
        asset: entry.url,
      },
    }),
  });
  if (response.status !== 204) {
    console.error(`[market] verify dispatch for ${row.id}: ${response.status}`);
    return;
  }
  await getDb()!
    .update(marketEntry)
    .set({ verifyTag: entry.version })
    .where(eq(marketEntry.id, row.id));
}

interface Outcome {
  verified: boolean;
  reason: string;
  at: string;
}

/** The outcome file a run left for a version, or null while there is
 *  none yet. */
async function outcomeOf(id: string, tag: string): Promise<Outcome | null> {
  const response = await verifyApi(outcomePath(id, tag), {
    headers: { accept: 'application/vnd.github.raw+json' },
  });
  if (response.status !== 200) return null;
  return (await response.json()) as Outcome;
}

/** The entry with its verified mark taken off: a build that did not
 *  match, or a source no longer linked, leaves the release scanned only. */
export function unverified(entry: MarketEntry | null): MarketEntry | null {
  if (!entry || !('source' in entry) || !('verified' in entry.source)) return entry;
  const { verified: _verified, ...source } = entry.source;
  return { ...entry, source } as MarketEntry;
}

/** Reads the outcome of every run in flight: a match becomes the entry's
 *  verified mark, with the source named where it is public; a mismatch
 *  becomes a warning on the version's scan and takes any mark off. The
 *  entry is written only where a mark comes off: any other write could
 *  put back a version replaced since the read. */
export async function readVerifications(): Promise<void> {
  const db = getDb();
  if (!db || !canVerify()) return;
  const rows = await db
    .select()
    .from(marketEntry)
    .where(and(isNotNull(marketEntry.verifyTag), isNotNull(marketEntry.sourceRepo)));
  for (const row of rows) {
    const tag = row.verifyTag!;
    const source = row.sourceRepo!;
    try {
      const outcome = await outcomeOf(row.id, tag);
      if (!outcome) continue;
      const entry = row.entry as MarketEntry | null;
      if (outcome.verified && entry && 'source' in entry && 'version' in entry) {
        if (entry.version === tag) {
          const found = await repository(source);
          const isPublic = found.status === 200 && found.body?.private === false;
          const verified = { at: outcome.at, ...(isPublic && { repo: source }) };
          await db
            .update(marketEntry)
            .set({ entry: { ...entry, source: { ...entry.source, verified } }, verifyTag: null })
            .where(eq(marketEntry.id, row.id));
          continue;
        }
      }
      const finding: ScanFinding = {
        section: 'source',
        level: outcome.verified ? 'pass' : 'warning',
        message: outcome.verified
          ? outcome.reason
          : `the build could not be verified from ${source}: ${outcome.reason}`,
      };
      await noteOnScan(row.id, tag, finding);
      const cleared = unverified(entry);
      await db
        .update(marketEntry)
        .set({ ...(cleared !== entry && { entry: cleared }), verifyTag: null })
        .where(eq(marketEntry.id, row.id));
    } catch (e) {
      console.error(`[market] reading the verification of ${row.id}:`, e);
    }
  }
}

/** Appends a finding to the latest scan of a version. */
async function noteOnScan(id: string, version: string, finding: ScanFinding): Promise<void> {
  const db = getDb()!;
  const [scan] = await db
    .select()
    .from(marketScan)
    .where(and(eq(marketScan.entryId, id), eq(marketScan.version, version)))
    .orderBy(desc(marketScan.createdAt))
    .limit(1);
  if (!scan) return;
  await db
    .update(marketScan)
    .set({ findings: [...scan.findings.filter((f) => f.section !== 'source'), finding] })
    .where(eq(marketScan.id, scan.id));
}
