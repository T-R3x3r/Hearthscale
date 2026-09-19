import { randomUUID } from 'node:crypto';
import { and, desc, eq, inArray, isNotNull } from 'drizzle-orm';
import { account, marketEntry, marketScan, user, type ScanFinding } from '@hearthscale/db';
import type { MarketEntry } from '@hearthscale/contract';
import { hasMail } from '../config.js';
import { getDb } from '../db/client.js';
import { sendMail } from '../mail.js';
import {
  latestRelease,
  packageFolders,
  publicMember,
  releaseByTag,
  repoName,
  repository,
  userById,
  type GitHubRelease,
  type GitHubRepo,
} from './github.js';
import { scanAsset } from './scan.js';
import { dispatchVerify, readVerifications } from './verify.js';

/**
 * The registry (`docs/launch/13-marketplace.md` D3, D5): a publisher's
 * repository becomes one entry per package it releases, every release of
 * it becomes a version of each, or a finding, and a five-minute
 * conditional poll is what notices a release. A repository holds one
 * package at its root or several in folders; a release carries one zip
 * per package, and a zip whose id no row holds yet becomes a new row of
 * the same publisher. A scan that fails withholds that version and leaves
 * the listed one standing; a publisher learns of it on the dashboard and,
 * where the api sends mail, by mail.
 */

const POLL_MS = 5 * 60 * 1000;

export type EntryRow = typeof marketEntry.$inferSelect;

type Asset = GitHubRelease['assets'][number];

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
export async function owns(login: string, repo: GitHubRepo): Promise<boolean> {
  if (repo.owner.type === 'User') return repo.owner.login.toLowerCase() === login.toLowerCase();
  return publicMember(repo.owner.login, login);
}

/** The zips a release carries, each with the id its name leads with. */
function zipsOf(release: GitHubRelease): { asset: Asset; id: string }[] {
  return release.assets
    .filter((a) => a.name.endsWith('.zip'))
    .map((asset) => ({ asset, id: asset.name.replace(/-\d.*$/, '').replace(/\.zip$/, '') }));
}

export type Submission =
  | { ok: true; ids: string[]; listed: string[]; findings: Record<string, ScanFinding[]> }
  | { ok: false; error: string; findings?: Record<string, ScanFinding[]> };

/** A repository, submitted once: the ownership check, the latest release,
 *  one scan per zip, the id claims, and the rows. */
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
  const folders = await packageFolders(repo.full_name, release.body.tag_name);
  const firstPublished = new Date().toISOString();
  const findings: Record<string, ScanFinding[]> = {};
  const ids: string[] = [];
  const listed: string[] = [];
  for (const { asset, id: named } of zips) {
    const scan = await scanAsset({
      repo,
      release: release.body,
      asset,
      folder: folders.get(named) ?? '',
      firstPublished,
    });
    findings[named] = scan.findings;
    if (!scan.id) continue;
    const [claimed] = await db
      .select({ repo: marketEntry.repo, kind: marketEntry.kind })
      .from(marketEntry)
      .where(eq(marketEntry.id, scan.id))
      .limit(1);
    if (claimed) {
      findings[named].push({
        section: 'manifest',
        level: 'error',
        message: claimed.repo
          ? `the id "${scan.id}" is already claimed by ${claimed.repo}`
          : `the id "${scan.id}" is a ${claimed.kind} Hearthscale lists itself`,
      });
      continue;
    }
    const kind =
      scan.entry?.kind ?? (scan.findings.some((f) => f.section === 'theme') ? 'theme' : 'app');
    await db.insert(marketEntry).values({
      id: scan.id,
      kind,
      ownerUserId: userId,
      repo: repo.full_name,
      state: scan.passed ? 'listed' : 'withheld',
      entry: scan.entry,
      releaseEtag: release.etag,
      createdAt: new Date(firstPublished),
      updatedAt: new Date(firstPublished),
    });
    await recordScan(scan.id, release.body.tag_name, scan.findings, scan.passed);
    ids.push(scan.id);
    if (scan.passed) listed.push(scan.id);
    else await tell(userId, scan.id, release.body.tag_name, scan.findings);
  }
  if (ids.length === 0) return { ok: false, error: 'No zip on the release scans', findings };
  return { ok: true, ids, listed, findings };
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
export async function latestScan(id: string) {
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
  ).catch(() => {});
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
  const listed = row.entry as MarketEntry | null;
  const verified =
    listed && 'source' in listed && 'verified' in listed.source
      ? listed.source.verified
      : undefined;
  const scan = await scanAsset({
    repo,
    release,
    asset,
    folder,
    firstPublished: row.createdAt.toISOString(),
    verified,
  });
  const sameId = scan.id === null || scan.id === row.id;
  if (!sameId) {
    scan.findings.push({
      section: 'manifest',
      level: 'error',
      message: `the manifest names "${scan.id}", and this entry is "${row.id}"`,
      file: 'app.json',
    });
  }
  const passed = scan.passed && sameId;
  await recordScan(row.id, release.tag_name, scan.findings, passed);
  if (passed && scan.entry) {
    const entry = row.featured ? { ...scan.entry, featured: true as const } : scan.entry;
    await db
      .update(marketEntry)
      .set({ entry, state: row.state === 'withheld' ? 'listed' : row.state, updatedAt: new Date() })
      .where(eq(marketEntry.id, row.id));
    await dispatchVerify({ ...row, entry, verifyTag: null });
  } else if (row.ownerUserId) {
    await tell(row.ownerUserId, row.id, release.tag_name, scan.findings);
  }
}

/** Whether a row's listed version already is this release's, with the
 *  same asset behind it: a replaced file is read again, so the catalogue's
 *  hash follows the bytes GitHub serves. */
function current(row: EntryRow, release: GitHubRelease, asset: Asset | undefined): boolean {
  const listed = row.entry as MarketEntry | null;
  if (!listed || !('version' in listed)) return false;
  if (listed.version !== release.tag_name) return false;
  return asset === undefined || asset.size === listed.bytes;
}

/**
 * One conditional read of a repository's latest release for every row it
 * holds; a new tag, or a replaced asset, is scanned per zip, and a zip
 * whose id has no row becomes a new row of the same publisher.
 */
export async function checkRepository(rows: EntryRow[]): Promise<'unchanged' | 'scanned' | 'none'> {
  const db = getDb()!;
  const first = rows[0];
  if (!first?.repo) return 'none';
  const repoName = first.repo;
  const answer = await latestRelease(repoName, first.releaseEtag);
  if (answer.status === 304) return 'unchanged';
  if (answer.status !== 200 || !answer.body) return 'none';
  await db
    .update(marketEntry)
    .set({ releaseEtag: answer.etag })
    .where(eq(marketEntry.repo, repoName));
  const release = answer.body;
  if (release.draft || release.prerelease) return 'unchanged';
  const zips = zipsOf(release);
  const stale = rows.filter((row) => {
    if (current(row, release, zips.find((z) => z.id === row.id)?.asset)) return false;
    return true;
  });
  const fresh = zips.filter((z) => !rows.some((row) => row.id === z.id));
  if (stale.length === 0 && fresh.length === 0) return 'unchanged';
  const scannedBefore = await Promise.all(stale.map((row) => latestScan(row.id)));
  const due = stale.filter((row, i) => {
    const last = scannedBefore[i];
    if (!last || last.version !== release.tag_name) return true;
    // The tag was scanned; only a replaced asset makes it due again.
    const listed = row.entry as MarketEntry | null;
    const asset = zips.find((z) => z.id === row.id)?.asset;
    return (
      listed !== null && 'bytes' in listed && asset !== undefined && asset.size !== listed.bytes
    );
  });
  if (due.length === 0 && fresh.length === 0) return 'unchanged';
  const found = await repository(repoName);
  if (found.status !== 200 || !found.body) return 'none';
  const repo = found.body;
  const folders = await packageFolders(repoName, release.tag_name);
  for (const row of due) {
    const zip = zips.find((z) => z.id === row.id);
    if (!zip) continue;
    await scanAndRecord(row, repo, release, zip.asset, folders.get(row.id) ?? '');
  }
  for (const { asset, id: named } of fresh) {
    const scan = await scanAsset({
      repo,
      release,
      asset,
      folder: folders.get(named) ?? '',
      firstPublished: new Date().toISOString(),
    });
    if (!scan.id) continue;
    const [claimed] = await db
      .select({ id: marketEntry.id })
      .from(marketEntry)
      .where(eq(marketEntry.id, scan.id))
      .limit(1);
    if (claimed) continue;
    const kind =
      scan.entry?.kind ?? (scan.findings.some((f) => f.section === 'theme') ? 'theme' : 'app');
    await db.insert(marketEntry).values({
      id: scan.id,
      kind,
      ownerUserId: first.ownerUserId,
      repo: repoName,
      state: scan.passed ? 'listed' : 'withheld',
      entry: scan.entry,
      releaseEtag: answer.etag,
    });
    await recordScan(scan.id, release.tag_name, scan.findings, scan.passed);
    if (!scan.passed && first.ownerUserId) {
      await tell(first.ownerUserId, scan.id, release.tag_name, scan.findings);
    }
  }
  return 'scanned';
}

/** Every listed and withheld row of one repository. */
async function rowsOf(repoName: string): Promise<EntryRow[]> {
  return getDb()!
    .select()
    .from(marketEntry)
    .where(and(eq(marketEntry.repo, repoName), inArray(marketEntry.state, ['listed', 'withheld'])));
}

/** The dashboard's read of one row's repository, now. */
export async function checkRelease(row: EntryRow): Promise<'unchanged' | 'scanned' | 'none'> {
  if (!row.repo) return 'none';
  const rows = await rowsOf(row.repo);
  return checkRepository(rows.length > 0 ? rows : [row]);
}

/** Scans the release the row's latest scan read, again. */
export async function rescan(row: EntryRow): Promise<boolean> {
  if (!row.repo) return false;
  const last = await latestScan(row.id);
  const answer = last ? await releaseByTag(row.repo, last.version) : await latestRelease(row.repo);
  if (answer.status !== 200 || !answer.body) return false;
  const zip = zipsOf(answer.body).find((z) => z.id === row.id);
  if (!zip) return false;
  const found = await repository(row.repo);
  if (found.status !== 200 || !found.body) return false;
  const folders = await packageFolders(row.repo, answer.body.tag_name);
  await scanAndRecord(row, found.body, answer.body, zip.asset, folders.get(row.id) ?? '');
  return true;
}

/** Every repository with a listed or withheld row, checked in turn, then
 *  the outcome of every verify run in flight. */
export async function pollAll(): Promise<void> {
  const db = getDb();
  if (!db) return;
  await readVerifications().catch((e: unknown) => console.error('[market] verifications:', e));
  const rows = await db
    .select()
    .from(marketEntry)
    .where(and(isNotNull(marketEntry.repo), inArray(marketEntry.state, ['listed', 'withheld'])));
  const byRepo = new Map<string, EntryRow[]>();
  for (const row of rows) byRepo.set(row.repo!, [...(byRepo.get(row.repo!) ?? []), row]);
  for (const [name, group] of byRepo) {
    try {
      await checkRepository(group);
    } catch (e) {
      console.error(`[market] checking ${name}:`, e instanceof Error ? e.message : e);
    }
  }
}

/** The five-minute poll. */
export function startWatch(): void {
  setInterval(() => void pollAll(), POLL_MS).unref();
}
