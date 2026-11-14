import { randomUUID } from 'node:crypto';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import {
  account,
  marketEntry,
  marketRelease,
  marketScan,
  user,
  type ScanFinding,
} from '@hearthscale/db';
import { MANIFEST_API, UNLISTED_PACKAGE_IDS } from '@hearthscale/contract';
import { hasMail } from '../config.js';
import { getDb } from '../db/client.js';
import { sendMail } from '../mail.js';
import {
  latestRelease,
  packageFolders,
  publicMember,
  releaseByTag,
  releasesPage,
  repoName,
  repository,
  userById,
  type GitHubRelease,
  type GitHubRepo,
} from './github.js';
import { scanApart, type PublishedEntry } from './scan.js';
import { dispatchVerify, readVerifications } from './verify.js';

/**
 * The registry: a repository becomes one entry per package it releases, a
 * five-minute conditional poll notices a release, and a scan that fails
 * withholds that version and leaves the listed one standing. A release
 * that passes keeps the one it replaces as an earlier release, which the
 * catalogue offers a Hearthscale older than the new release's lowest
 * version. An hourly count reads every release of each repository and
 * keeps, per entry, how many times GitHub served its zips.
 */

const POLL_MS = 5 * 60 * 1000;
const COUNT_MS = 60 * 60 * 1000;
/** GitHub's largest page of releases. */
const RELEASES_PAGE = 100;

export type MarketRow = typeof marketEntry.$inferSelect;

/** A row with its publisher: every row but a removed one, as the check
 *  `market_entry_owner_kept` holds. */
export type EntryRow = MarketRow & { ownerUserId: string };

type Asset = GitHubRelease['assets'][number];

type Outcome = 'unchanged' | 'scanned' | 'none';

/** One read or scan of a repository at a time: a call waits for the one
 *  in flight for the same repository, so two polls, or a poll and a
 *  button, never scan one release twice. */
const inFlight = new Map<string, Promise<unknown>>();
function oneAtATime<T>(repo: string, run: () => Promise<T>): Promise<T> {
  const job = (inFlight.get(repo) ?? Promise.resolve()).then(run, run).finally(() => {
    if (inFlight.get(repo) === job) inFlight.delete(repo);
  });
  inFlight.set(repo, job);
  return job;
}

/** The GitHub login behind an account, from the id GitHub gave it at
 *  sign-in. */
export async function publisherLogin(userId: string): Promise<string | null> {
  const db = getDb();
  if (!db) return null;
  const [row] = await db
    .select({ accountId: account.accountId })
    .from(account)
    .where(and(eq(account.userId, userId), eq(account.providerId, 'github')))
    .limit(1);
  if (!row) return null;
  const answer = await userById(row.accountId);
  return answer.body?.login ?? null;
}

/** Whether a login owns a repository: it is the owner, or a public member
 *  of the organization that is. */
async function owns(login: string, repo: GitHubRepo): Promise<boolean> {
  if (repo.owner.type === 'User') return repo.owner.login.toLowerCase() === login.toLowerCase();
  return publicMember(repo.owner.login, login);
}

/** The zips a release carries, each with the id its name leads with:
 *  `<id>-<tag>.zip`. */
function zipsOf(release: GitHubRelease): { asset: Asset; id: string }[] {
  const suffix = `-${release.tag_name}.zip`;
  return release.assets
    .filter((a) => a.name.endsWith(suffix))
    .map((asset) => ({ asset, id: asset.name.slice(0, -suffix.length) }));
}

type Submission =
  | { ok: true; ids: string[]; findings: Record<string, ScanFinding[]> }
  | { ok: false; error: string; findings?: Record<string, ScanFinding[]> };

/** A repository, submitted once. */
export async function submit(userId: string, repoInput: string): Promise<Submission> {
  const db = getDb()!;
  const name = repoName(repoInput);
  if (!name) return { ok: false, error: 'That is not a GitHub repository address' };
  const login = await publisherLogin(userId);
  if (!login) return { ok: false, error: 'Connect GitHub to your account first' };
  const found = await repository(name);
  if (found.status !== 200 || !found.body) {
    return { ok: false, error: `GitHub answers ${found.status} for ${name}` };
  }
  const repo = found.body;
  if (repo.private) {
    return {
      ok: false,
      error: 'The release repository must be public; keep the source private instead',
    };
  }
  if (!(await owns(login, repo))) {
    return {
      ok: false,
      error: `${login} does not own ${repo.full_name}, and is not a public member of ${repo.owner.login}`,
    };
  }
  return oneAtATime(repo.full_name, async () => {
    const [taken] = await db
      .select({ id: marketEntry.id })
      .from(marketEntry)
      .where(eq(marketEntry.repo, repo.full_name))
      .limit(1);
    if (taken) return { ok: false, error: `${repo.full_name} is already listed` };
    const release = await latestRelease(repo.full_name);
    if (release.status !== 200 || !release.body) {
      return { ok: false, error: `${repo.full_name} has no release yet` };
    }
    const zips = zipsOf(release.body);
    if (zips.length === 0) return { ok: false, error: 'The release carries no zip' };
    const folders = await packageFolders(
      repo.full_name,
      release.body.tag_name,
      zips.map((z) => z.id),
    );
    const findings: Record<string, ScanFinding[]> = {};
    const ids: string[] = [];
    for (const { asset, id: named } of zips) {
      const listed = await listPackage(
        userId,
        repo,
        release.body,
        release.etag,
        asset,
        folders.get(named) ?? '',
      );
      findings[named] = listed.findings;
      if (listed.id) ids.push(listed.id);
    }
    if (ids.length === 0) return { ok: false, error: 'No zip on the release scans', findings };
    return { ok: true, ids, findings };
  });
}

/** Scans one zip no row holds yet and, where its manifest names an id no
 *  row claims, inserts the row and records the scan; the id of the row
 *  made, or null. */
async function listPackage(
  ownerUserId: string,
  repo: GitHubRepo,
  release: GitHubRelease,
  etag: string | null,
  asset: Asset,
  folder: string,
): Promise<{ id: string | null; findings: ScanFinding[] }> {
  const db = getDb()!;
  const firstPublished = new Date().toISOString();
  const scan = await scanApart({ repo, release, asset, folder, firstPublished });
  if (!scan.named) return { id: null, findings: scan.findings };
  if ((UNLISTED_PACKAGE_IDS as readonly string[]).includes(scan.named.id)) {
    scan.findings.push({
      section: 'manifest',
      level: 'error',
      message: `the id "${scan.named.id}" is reserved`,
    });
    return { id: null, findings: scan.findings };
  }
  const [claimed] = await db
    .select({ repo: marketEntry.repo })
    .from(marketEntry)
    .where(eq(marketEntry.id, scan.named.id))
    .limit(1);
  if (claimed) {
    scan.findings.push({
      section: 'manifest',
      level: 'error',
      message: `the id "${scan.named.id}" is already claimed by ${claimed.repo}`,
    });
    return { id: null, findings: scan.findings };
  }
  await db.insert(marketEntry).values({
    id: scan.named.id,
    kind: scan.named.kind,
    ownerUserId,
    repo: repo.full_name,
    state: scan.passed ? 'listed' : 'withheld',
    entry: scan.entry,
    releaseEtag: etag,
    createdAt: new Date(firstPublished),
    updatedAt: new Date(firstPublished),
  });
  await recordScan(scan.named.id, release.tag_name, scan.findings, scan.passed);
  if (!scan.passed) await tell(ownerUserId, scan.named.id, release.tag_name, scan.findings);
  return { id: scan.named.id, findings: scan.findings };
}

/** Writes one scan's findings. */
async function recordScan(
  id: string,
  version: string,
  findings: ScanFinding[],
  passed: boolean,
): Promise<void> {
  await getDb()!
    .insert(marketScan)
    .values({ id: randomUUID(), entryId: id, version, findings, passed });
}

/** The latest scan of an entry. */
async function latestScan(id: string) {
  const [row] = await getDb()!
    .select()
    .from(marketScan)
    .where(eq(marketScan.entryId, id))
    .orderBy(desc(marketScan.createdAt))
    .limit(1);
  return row ?? null;
}

/** Mails the publisher what withheld a version, where the api sends mail. */
async function tell(userId: string, id: string, version: string, findings: ScanFinding[]) {
  if (!hasMail()) return;
  const [who] = await getDb()!
    .select({ email: user.email })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (!who) return;
  const errors = findings.filter((f) => f.level === 'error');
  const lines = errors.map(
    (f) => `- ${f.file ? `${f.file}${f.line ? `:${f.line}` : ''}: ` : ''}${f.message}`,
  );
  await sendMail(
    who.email,
    `${id} ${version} was not listed`,
    `The release ${version} of ${id} did not pass the scan, so the Marketplace keeps the version it lists.\n\n${lines.join('\n')}\n\nFix the repository and publish a new release; the next check lists it.`,
  ).catch((e: unknown) => {
    console.warn(
      `[market] the mail about ${id} ${version} was not sent: ${e instanceof Error ? e.message : e}`,
    );
  });
}

/** Scans one zip of a release for a row and records the outcome: a pass
 *  lists it, a failure withholds it and leaves what was listed. */
async function scanAndRecord(
  row: EntryRow,
  repo: GitHubRepo,
  release: GitHubRelease,
  asset: Asset,
  folder: string,
): Promise<void> {
  const db = getDb()!;
  const scan = await scanApart({
    repo,
    release,
    asset,
    folder,
    firstPublished: row.createdAt.toISOString(),
  });
  const sameId = scan.named === null || scan.named.id === row.id;
  if (scan.named && !sameId) {
    scan.findings.push({
      section: 'manifest',
      level: 'error',
      message: `the manifest names "${scan.named.id}", and this entry is "${row.id}"`,
      file: 'app.json',
    });
  }
  const passed = scan.passed && sameId;
  await recordScan(row.id, release.tag_name, scan.findings, passed);
  if (passed && scan.entry) {
    const entry = scan.entry;
    // The state, the featured mark and the release listed now are the
    // row's as it stands: the publisher or an admin may change them while
    // the scan runs. A release without a cover ends the mark, since only a
    // cover is drawn featured.
    const covered = entry.cover !== undefined;
    await db.transaction(async (tx) => {
      await tx.execute(sql`
        insert into ${marketRelease} (entry_id, version, entry)
        select ${marketEntry.id}, ${marketEntry.entry}->>'version', ${marketEntry.entry}
        from ${marketEntry}
        where ${marketEntry.id} = ${row.id} and ${marketEntry.entry}->>'version' <> ${entry.version}
        on conflict (entry_id, version) do update set entry = excluded.entry, replaced_at = now()`);
      await tx
        .delete(marketRelease)
        .where(and(eq(marketRelease.entryId, row.id), eq(marketRelease.version, entry.version)));
      await tx
        .update(marketEntry)
        .set({
          entry: covered
            ? sql`${JSON.stringify(entry)}::jsonb || case when ${marketEntry.featured} then '{"featured": true}'::jsonb else '{}'::jsonb end`
            : sql`${JSON.stringify(entry)}::jsonb`,
          ...(!covered && { featured: false }),
          kind: entry.kind,
          state: sql`case ${marketEntry.state} when 'withheld' then 'listed' else ${marketEntry.state} end`,
          updatedAt: new Date(),
        })
        .where(eq(marketEntry.id, row.id));
    });
    await dispatchVerify({ ...row, entry, verifyTag: null });
  } else {
    await tell(row.ownerUserId, row.id, release.tag_name, scan.findings);
  }
}

/** The version a row lists, or null. */
function listedVersion(row: MarketRow): string | null {
  return (row.entry as PublishedEntry | null)?.version ?? null;
}

/** Whether a row's listed version already is this release's, with the
 *  asset behind it that its last scan read: a file replaced since, by its
 *  size or by its upload time, is read again, so the catalogue's hash
 *  follows the bytes GitHub serves. */
function current(
  row: MarketRow,
  release: GitHubRelease,
  asset: Asset | undefined,
  last: Awaited<ReturnType<typeof latestScan>>,
): boolean {
  const listed = row.entry as PublishedEntry | null;
  if (!listed || listed.version !== release.tag_name) return false;
  return (
    asset === undefined ||
    (asset.size === listed.bytes &&
      last !== null &&
      Date.parse(asset.updated_at) <= last.createdAt.getTime())
  );
}

/**
 * One conditional read of a repository's latest release for every row it
 * holds; a new tag, or a replaced asset, is scanned per zip, and a zip
 * whose id has no row becomes a new row of the same publisher. The
 * release's `ETag` is kept once every scan ran, so a scan that throws is
 * read again on the next check.
 */
function checkRepository(rows: EntryRow[]): Promise<Outcome> {
  const first = rows[0];
  if (!first) return Promise.resolve('none');
  const name = first.repo;
  return oneAtATime(name, async () => {
    const db = getDb()!;
    const answer = await latestRelease(name, first.releaseEtag);
    if (answer.status === 304) return 'unchanged';
    if (answer.status !== 200 || !answer.body) return 'none';
    const release = answer.body;
    const keep = async (): Promise<Outcome> => {
      await db
        .update(marketEntry)
        .set({ releaseEtag: answer.etag })
        .where(eq(marketEntry.repo, name));
      return 'unchanged';
    };
    const zips = zipsOf(release);
    const scannedBefore = await Promise.all(rows.map((row) => latestScan(row.id)));
    const stale = rows.filter(
      (row, i) =>
        !current(row, release, zips.find((z) => z.id === row.id)?.asset, scannedBefore[i] ?? null),
    );
    const fresh = zips.filter((z) => !rows.some((row) => row.id === z.id));
    if (stale.length === 0 && fresh.length === 0) return keep();
    // A tag scanned once is read again only while it is the listed one,
    // which `current` refused for its asset; a tag that failed stays
    // withheld until the next release.
    const due = stale.filter((row) => {
      const last = scannedBefore[rows.indexOf(row)];
      if (!last || last.version !== release.tag_name) return true;
      return listedVersion(row) === release.tag_name;
    });
    if (due.length === 0 && fresh.length === 0) return keep();
    const found = await repository(name);
    if (found.status !== 200 || !found.body) return 'none';
    const repo = found.body;
    const folders = await packageFolders(name, release.tag_name, [
      ...due.map((row) => row.id),
      ...fresh.map((zip) => zip.id),
    ]);
    for (const row of due) {
      const zip = zips.find((z) => z.id === row.id);
      if (!zip) continue;
      await scanAndRecord(row, repo, release, zip.asset, folders.get(row.id) ?? '');
    }
    for (const { asset, id: named } of fresh) {
      await listPackage(
        first.ownerUserId,
        repo,
        release,
        answer.etag,
        asset,
        folders.get(named) ?? '',
      );
    }
    await keep();
    return 'scanned';
  });
}

/** Every listed and withheld row, of one repository where one is named. */
async function rowsOf(repoName?: string): Promise<EntryRow[]> {
  const rows = await getDb()!
    .select()
    .from(marketEntry)
    .where(
      and(
        repoName === undefined ? undefined : eq(marketEntry.repo, repoName),
        inArray(marketEntry.state, ['listed', 'withheld']),
      ),
    );
  return rows as EntryRow[];
}

/** The dashboard's read of one row's repository, now. */
export async function checkRelease(row: EntryRow): Promise<Outcome> {
  const rows = await rowsOf(row.repo);
  return checkRepository(rows.length > 0 ? rows : [row]);
}

/** Scans the release the row's latest scan read, again. */
export function rescan(row: EntryRow): Promise<boolean> {
  const name = row.repo;
  return oneAtATime(name, async () => {
    const last = await latestScan(row.id);
    const answer = last ? await releaseByTag(name, last.version) : await latestRelease(name);
    if (answer.status !== 200 || !answer.body) return false;
    const zip = zipsOf(answer.body).find((z) => z.id === row.id);
    if (!zip) return false;
    const found = await repository(name);
    if (found.status !== 200 || !found.body) return false;
    const folders = await packageFolders(name, answer.body.tag_name, [row.id]);
    await scanAndRecord(row, found.body, answer.body, zip.asset, folders.get(row.id) ?? '');
    return true;
  });
}

/** Every repository with a listed or withheld row, checked in turn, then
 *  the outcome of every verify run in flight. */
async function pollAll(): Promise<void> {
  if (!getDb()) return;
  await readVerifications().catch((e: unknown) => console.error('[market] verifications:', e));
  const rows = await rowsOf();
  const byRepo = new Map<string, EntryRow[]>();
  for (const row of rows) byRepo.set(row.repo, [...(byRepo.get(row.repo) ?? []), row]);
  for (const [name, group] of byRepo) {
    try {
      await checkRepository(group);
    } catch (e) {
      console.error(`[market] checking ${name}:`, e instanceof Error ? e.message : e);
    }
  }
}

/** Removes every entry of a publisher whose account is deleted and takes
 *  the account off it; the rows stay, so nobody else takes their ids or
 *  repositories. */
export async function removePublisher(userId: string): Promise<void> {
  await getDb()!
    .update(marketEntry)
    .set({ state: 'removed', ownerUserId: null, updatedAt: new Date() })
    .where(eq(marketEntry.ownerUserId, userId));
}

/** Withholds a package with an `app.json` built for an older manifest
 *  major, with a notice, and answers whether it did: the installer
 *  compares facts byte for byte, and facts of another major never match. */
export async function withheldForOlderMajor(row: MarketRow): Promise<boolean> {
  const entry = row.entry as PublishedEntry | null;
  if (!entry || entry.kind === 'theme' || entry.api === MANIFEST_API) return false;
  await getDb()!
    .update(marketEntry)
    .set({ state: 'withheld', updatedAt: new Date() })
    .where(eq(marketEntry.id, row.id));
  await recordScan(
    row.id,
    entry.version,
    [
      {
        section: 'manifest',
        level: 'error',
        message: `built for api ${entry.api}; Hearthscale now runs api ${MANIFEST_API}, so a new release is needed`,
      },
    ],
    false,
  );
  return true;
}

/** Withholds every listed package built for an older manifest major.
 *  Runs once per start. */
async function withholdOlderMajor(): Promise<void> {
  const db = getDb();
  if (!db) return;
  const rows = await db
    .select()
    .from(marketEntry)
    .where(
      and(
        inArray(marketEntry.kind, ['app', 'headless', 'connector']),
        eq(marketEntry.state, 'listed'),
      ),
    );
  for (const row of rows) await withheldForOlderMajor(row);
}

/** How many times GitHub served each entry's zips in a repository, over
 *  every release, by entry id; null when a page does not answer. */
async function downloadsOf(repo: string): Promise<Map<string, number> | null> {
  const counts = new Map<string, number>();
  for (let page = 1; ; page++) {
    const answer = await releasesPage(repo, page);
    if (answer.status !== 200 || !answer.body) return null;
    for (const release of answer.body) {
      for (const { asset, id } of zipsOf(release)) {
        counts.set(id, (counts.get(id) ?? 0) + asset.download_count);
      }
    }
    if (answer.body.length < RELEASES_PAGE) return counts;
  }
}

/** Counts the downloads of every listed and withheld row, a repository at
 *  a time; a repository that does not answer keeps its last count. */
async function countAll(): Promise<void> {
  const db = getDb();
  if (!db) return;
  const rows = await rowsOf();
  for (const name of new Set(rows.map((row) => row.repo))) {
    try {
      const counts = await downloadsOf(name);
      if (!counts) continue;
      for (const row of rows.filter((r) => r.repo === name)) {
        await db
          .update(marketEntry)
          .set({ downloads: counts.get(row.id) ?? 0 })
          .where(eq(marketEntry.id, row.id));
      }
    } catch (e) {
      console.error(`[market] counting ${name}:`, e instanceof Error ? e.message : e);
    }
  }
}

/** Runs a task every `ms`, and answers a run now; a run that finds the
 *  last one still going is skipped. */
function repeat(ms: number, label: string, task: () => Promise<void>): () => void {
  let running: Promise<void> | null = null;
  const run = () => {
    if (running) return;
    running = task()
      .catch((e: unknown) =>
        console.error(`[market] ${label}:`, e instanceof Error ? e.message : e),
      )
      .finally(() => {
        running = null;
      });
  };
  setInterval(run, ms).unref();
  return run;
}

/** The five-minute poll, and the hourly count, which also runs at start. */
export function startWatch(): void {
  void withholdOlderMajor().catch((e: unknown) =>
    console.error('[market] withholding older listings:', e instanceof Error ? e.message : e),
  );
  repeat(POLL_MS, 'poll', pollAll);
  repeat(COUNT_MS, 'count', countAll)();
}
