import { eq } from 'drizzle-orm';
import { marketEntry, marketScan, type ScanFinding } from '@hearthscale/db';
import type { MarketEntry } from '@hearthscale/contract';
import { config } from '../config.js';
import { getDb } from '../db/client.js';
import { repository } from './github.js';

/**
 * Build verification (`docs/launch/13-marketplace.md` D7): a publisher
 * links a source repository, public or private, on which they installed
 * the Hearthscale GitHub App. For every listed version from then on the
 * api starts a run in the verify repository, where GitHub's own runner
 * checks the tag out, builds the package the way `hearthscale pack` does
 * and compares every file with the release's asset. The run leaves its
 * outcome as a file in that repository, which the api reads on its poll:
 * a match writes the listing's verified mark, a mismatch a warning on
 * the scan, and neither withholds anything.
 */

type EntryRow = typeof marketEntry.$inferSelect;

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

/** Starts a run for the row's listed version, where a source is linked
 *  and no run is in flight for that version. */
export async function dispatchVerify(row: EntryRow): Promise<void> {
  if (!canVerify() || !row.sourceRepo) return;
  const entry = row.entry as MarketEntry | null;
  if (!entry || !('version' in entry) || row.verifyTag === entry.version) return;
  const [owner, name] = row.sourceRepo.split('/');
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

/** The outcome file a run left for a row's version, or null while there
 *  is none yet. */
async function outcomeOf(row: EntryRow): Promise<Outcome | null> {
  const response = await verifyApi(`/contents/results/${row.id}-${row.verifyTag}.json`, {
    headers: { accept: 'application/vnd.github.raw+json' },
  });
  if (response.status !== 200) return null;
  return (await response.json()) as Outcome;
}

/** Reads the outcome of every run in flight: a match becomes the entry's
 *  verified mark, with the source named where it is public; a mismatch
 *  becomes a warning on the version's scan. */
export async function readVerifications(): Promise<void> {
  const db = getDb();
  if (!db || !canVerify()) return;
  const rows = await db.select().from(marketEntry);
  for (const row of rows) {
    if (!row.verifyTag || !row.sourceRepo) continue;
    try {
      const outcome = await outcomeOf(row);
      if (!outcome) continue;
      const entry = row.entry as MarketEntry | null;
      if (outcome.verified && entry && 'source' in entry && 'version' in entry) {
        if (entry.version === row.verifyTag) {
          const found = await repository(row.sourceRepo);
          const isPublic = found.status === 200 && found.body?.private === false;
          const verified = { at: outcome.at, ...(isPublic && { repo: row.sourceRepo }) };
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
          : `the build could not be verified from ${row.sourceRepo}: ${outcome.reason}`,
      };
      await noteOnScan(row.id, row.verifyTag, finding);
      await db.update(marketEntry).set({ verifyTag: null }).where(eq(marketEntry.id, row.id));
    } catch (e) {
      console.error(`[market] reading the verification of ${row.id}:`, e);
    }
  }
}

/** Appends a finding to the latest scan of a version. */
async function noteOnScan(id: string, version: string, finding: ScanFinding): Promise<void> {
  const db = getDb()!;
  const scans = await db.select().from(marketScan).where(eq(marketScan.entryId, id));
  const scan = scans
    .filter((s) => s.version === version)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
  if (!scan) return;
  await db
    .update(marketScan)
    .set({ findings: [...scan.findings.filter((f) => f.section !== 'source'), finding] })
    .where(eq(marketScan.id, scan.id));
}
