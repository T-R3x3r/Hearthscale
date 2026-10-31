import { and, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import { marketEntry, marketScan, type ScanFinding } from '@hearthscale/db';
import { config } from '../config.js';
import { getDb } from '../db/client.js';
import { repository } from './github.js';
import type { MarketRow } from './registry.js';
import type { PublishedEntry } from './scan.js';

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
  if (!config.github.verifyRepo) throw new Error('GITHUB_VERIFY_REPO is not set');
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

/** The path of the outcome file a run leaves for one version: a folder
 *  for each package and a file for each tag. */
const outcomePath = (id: string, tag: string) =>
  `/contents/results/${encodeURIComponent(id)}/${encodeURIComponent(tag)}.json`;

/** Starts a run for the row's listed version, where a source is linked
 *  and no run is in flight for that version. An outcome an earlier run
 *  left for the version is deleted first, so the read that follows sees
 *  this run's. */
export async function dispatchVerify(row: MarketRow): Promise<void> {
  if (!canVerify() || !row.sourceRepo) return;
  const entry = row.entry as PublishedEntry | null;
  if (!entry || row.verifyTag === entry.version) return;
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

/** Whether the verify repository holds no outcome for a version: GitHub
 *  answers that it has no such file, rather than failing to answer. */
async function outcomeGone(id: string, tag: string): Promise<boolean> {
  return (await verifyApi(outcomePath(id, tag), { method: 'HEAD' })).status === 404;
}

/** The row's entry as it stands, with its verified mark taken off: a
 *  build that did not match, or a source no longer linked, leaves the
 *  release scanned only. */
export const unmarked = () => sql`${marketEntry.entry} #- '{source,verified}'`;

/** Reads the outcome of every run in flight: a match becomes the verified
 *  mark of the entry while it still lists that version, with the source
 *  named where it is public; any other outcome becomes a finding on the
 *  version's scan and takes that version's mark off. Every write changes
 *  the row as it stands, so a version listed since the read stays. */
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
    const listsTag = sql`${marketEntry.entry}->>'version' = ${tag}`;
    try {
      const outcome = await outcomeOf(row.id, tag);
      if (!outcome) continue;
      if (outcome.verified && (row.entry as PublishedEntry | null)?.version === tag) {
        const found = await repository(source);
        const isPublic = found.status === 200 && found.body?.private === false;
        const verified = { at: outcome.at, ...(isPublic && { repo: source }) };
        const marked = await db
          .update(marketEntry)
          .set({
            entry: sql`jsonb_set(${marketEntry.entry}, '{source,verified}', ${JSON.stringify(verified)}::jsonb)`,
            verifyTag: null,
          })
          .where(and(eq(marketEntry.id, row.id), listsTag))
          .returning({ id: marketEntry.id });
        if (marked.length > 0) continue;
      }
      const finding: ScanFinding = {
        section: 'source',
        level: outcome.verified ? 'pass' : 'warning',
        message: outcome.verified
          ? outcome.reason
          : `the build could not be verified from ${source}: ${outcome.reason}`,
      };
      await noteOnScan(row.id, tag, finding);
      await db
        .update(marketEntry)
        .set({
          entry: sql`case when ${listsTag} then ${unmarked()} else ${marketEntry.entry} end`,
          verifyTag: null,
        })
        .where(and(eq(marketEntry.id, row.id), eq(marketEntry.verifyTag, tag)));
    } catch (e) {
      console.error(`[market] reading the verification of ${row.id}:`, e);
    }
  }
  await startMissedRuns();
}

/** Starts a run for every listed version that has none: a source is
 *  linked, no run is in flight, and the version carries neither a mark
 *  nor an outcome on its scan, as after a dispatch that failed. A version
 *  that did not verify runs again once the verify repository no longer
 *  holds its outcome, which it clears for every such version when the
 *  verifier changes. */
async function startMissedRuns(): Promise<void> {
  const rows = await getDb()!
    .select()
    .from(marketEntry)
    .where(
      and(
        eq(marketEntry.state, 'listed'),
        isNotNull(marketEntry.sourceRepo),
        isNull(marketEntry.verifyTag),
      ),
    );
  for (const row of rows) {
    const entry = row.entry as PublishedEntry | null;
    if (!entry || entry.source.verified) continue;
    try {
      const scan = await scanOf(row.id, entry.version);
      const noted = scan?.findings.find((f) => f.section === 'source');
      if (noted && (noted.level === 'pass' || !(await outcomeGone(row.id, entry.version)))) {
        continue;
      }
      await dispatchVerify(row);
    } catch (e) {
      console.error(`[market] starting the verification of ${row.id}:`, e);
    }
  }
}

/** The latest scan of one version of an entry. */
async function scanOf(id: string, version: string) {
  const [scan] = await getDb()!
    .select()
    .from(marketScan)
    .where(and(eq(marketScan.entryId, id), eq(marketScan.version, version)))
    .orderBy(desc(marketScan.createdAt))
    .limit(1);
  return scan ?? null;
}

/** Appends a finding to the latest scan of a version. */
async function noteOnScan(id: string, version: string, finding: ScanFinding): Promise<void> {
  const db = getDb()!;
  const scan = await scanOf(id, version);
  if (!scan) return;
  await db
    .update(marketScan)
    .set({ findings: [...scan.findings.filter((f) => f.section !== 'source'), finding] })
    .where(eq(marketScan.id, scan.id));
}
