import { randomUUID } from 'node:crypto';
import { and, desc, eq, inArray, isNotNull } from 'drizzle-orm';
import { account, marketEntry, marketScan, user, type ScanFinding } from '@hearthscale/db';
import type { MarketEntry } from '@hearthscale/contract';
import { hasMail } from '../config.js';
import { getDb } from '../db/client.js';
import { sendMail } from '../mail.js';
import {
  latestRelease,
  publicMember,
  releaseByTag,
  repoName,
  repository,
  userById,
  type GitHubRelease,
  type GitHubRepo,
} from './github.js';
import { scanRelease } from './scan.js';

/**
 * The registry (`docs/launch/13-marketplace.md` D3, D5): a publisher's
 * repository becomes an entry, every release of it becomes a version, or a
 * finding, and a five-minute conditional poll is what notices a release.
 * A scan that fails withholds that version and leaves the listed one
 * standing; a publisher learns of it on the dashboard and, where the api
 * sends mail, by mail.
 */

const POLL_MS = 5 * 60 * 1000;

export type EntryRow = typeof marketEntry.$inferSelect;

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

export type Submission =
  | { ok: true; id: string; listed: boolean; findings: ScanFinding[] }
  | { ok: false; error: string; findings?: ScanFinding[] };

/** A repository, submitted once: the ownership check, the latest release,
 *  the scan, the id claim, and the row. */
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
  if (taken) return { ok: false, error: `${repo.full_name} is already listed as ${taken.id}` };

  const release = await latestRelease(repo.full_name);
  if (release.status !== 200 || !release.body) {
    return { ok: false, error: `${repo.full_name} has no release yet` };
  }
  const firstPublished = new Date().toISOString();
  const scan = await scanRelease({ repo, release: release.body, firstPublished });
  if (!scan.id) return { ok: false, error: 'The release does not scan', findings: scan.findings };

  const [claimed] = await db
    .select({ repo: marketEntry.repo, kind: marketEntry.kind })
    .from(marketEntry)
    .where(eq(marketEntry.id, scan.id))
    .limit(1);
  if (claimed) {
    return {
      ok: false,
      error: claimed.repo
        ? `The id "${scan.id}" is already claimed by ${claimed.repo}`
        : `The id "${scan.id}" is a ${claimed.kind} Hearthscale lists itself`,
    };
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
  if (!scan.passed) await tell(userId, scan.id, release.body.tag_name, scan.findings);
  return { ok: true, id: scan.id, listed: scan.passed, findings: scan.findings };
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

/** Scans one release of a row and records the outcome: a pass lists it, a
 *  failure withholds it and leaves what was listed. */
async function scanAndRecord(row: EntryRow, release: GitHubRelease, repo: GitHubRepo) {
  const db = getDb()!;
  const listed = row.entry as MarketEntry | null;
  const verified =
    listed && 'source' in listed && 'verified' in listed.source
      ? listed.source.verified
      : undefined;
  const scan = await scanRelease({
    repo,
    release,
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
  } else if (row.ownerUserId) {
    await tell(row.ownerUserId, row.id, release.tag_name, scan.findings);
  }
}

/** One conditional read of a row's latest release; a new tag is scanned. */
export async function checkRelease(row: EntryRow): Promise<'unchanged' | 'scanned' | 'none'> {
  const db = getDb()!;
  if (!row.repo) return 'none';
  const answer = await latestRelease(row.repo, row.releaseEtag);
  if (answer.status === 304) return 'unchanged';
  if (answer.status !== 200 || !answer.body) return 'none';
  await db.update(marketEntry).set({ releaseEtag: answer.etag }).where(eq(marketEntry.id, row.id));
  const release = answer.body;
  if (release.draft || release.prerelease) return 'unchanged';
  const listed = row.entry as MarketEntry | null;
  const version = listed && 'version' in listed ? listed.version : null;
  if (version === release.tag_name) {
    // The listed tag with another asset behind it: a replaced file is read
    // again, so the catalogue's hash follows the bytes GitHub serves.
    const zip = release.assets.find((a) => a.name.endsWith('.zip'));
    if (!zip || (listed && 'bytes' in listed && zip.size === listed.bytes)) return 'unchanged';
  } else {
    const last = await latestScan(row.id);
    if (last?.version === release.tag_name) return 'unchanged';
  }
  const found = await repository(row.repo);
  if (found.status !== 200 || !found.body) return 'none';
  await scanAndRecord(row, release, found.body);
  return 'scanned';
}

/** Scans the release the row's latest scan read, again. */
export async function rescan(row: EntryRow): Promise<boolean> {
  if (!row.repo) return false;
  const last = await latestScan(row.id);
  const answer = last ? await releaseByTag(row.repo, last.version) : await latestRelease(row.repo);
  if (answer.status !== 200 || !answer.body) return false;
  const found = await repository(row.repo);
  if (found.status !== 200 || !found.body) return false;
  await scanAndRecord(row, answer.body, found.body);
  return true;
}

/** Every listed and withheld row with a repository, checked in turn. */
export async function pollAll(): Promise<void> {
  const db = getDb();
  if (!db) return;
  const rows = await db
    .select()
    .from(marketEntry)
    .where(and(isNotNull(marketEntry.repo), inArray(marketEntry.state, ['listed', 'withheld'])));
  for (const row of rows) {
    try {
      await checkRelease(row);
    } catch (e) {
      console.error(`[market] checking ${row.id}:`, e instanceof Error ? e.message : e);
    }
  }
}

/** The five-minute poll. */
export function startWatch(): void {
  setInterval(() => void pollAll(), POLL_MS).unref();
}
