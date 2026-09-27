/**
 * Durable grants, `<data>/grants.json`: one JSON file written atomically.
 * A grant is held by one principal and compared by principal, right,
 * subject and session; a mismatch asks again, it never widens. A file
 * that does not parse stops the boot with its path, because loading it as
 * empty would silently drop every allowance.
 */
import { existsSync } from 'node:fs';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import {
  RIGHTS,
  principalWords,
  type Grant,
  type PrincipalRef,
  type Right,
} from '@hearthscale/contract';
import { isInside, isInsideAny, linkTarget } from '../tools/paths.ts';

const FILE_RIGHTS = new Set<Right>(['fs.read', 'fs.write']);

export interface GrantStoreOptions {
  file: string;
  /** Folders a file grant may never cover: the data root and the
   *  deny-read set. */
  denyRead: string[];
  dataRoot: string;
}

const sameKey = (a: Grant, b: Grant): boolean =>
  principalWords(a.principal) === principalWords(b.principal) &&
  a.right === b.right &&
  a.subject === b.subject &&
  (a.session ?? null) === (b.session ?? null);

export class GrantStore {
  private grants: Grant[] = [];

  constructor(private readonly options: GrantStoreOptions) {}

  async load(): Promise<void> {
    const { file } = this.options;
    if (!existsSync(file)) {
      this.grants = [];
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(await readFile(file, 'utf8'));
    } catch (e) {
      throw new Error(`${file} does not parse: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (!Array.isArray(parsed)) throw new Error(`${file} does not hold a list of grants`);
    for (const grant of parsed as Grant[]) {
      if (!RIGHTS.includes(grant.right) || typeof grant.subject !== 'string' || !grant.principal) {
        throw new Error(`${file} holds a grant that is not one: ${JSON.stringify(grant)}`);
      }
    }
    this.grants = parsed as Grant[];
  }

  list(): Grant[] {
    return [...this.grants];
  }

  /** The grants a principal holds, and those a session's tree holds when
   *  the session's authority root is named. */
  forPrincipal(principal: PrincipalRef, authoritySession?: string): Grant[] {
    const key = principalWords(principal);
    return this.grants.filter(
      (g) =>
        principalWords(g.principal) === key &&
        (g.session === undefined || g.session === authoritySession),
    );
  }

  /** True when the principal holds a grant of this right whose subject
   *  covers the one asked for: a folder above a path for the file rights,
   *  the same subject otherwise. `fs.write` covers `fs.read`. */
  covers(
    principal: PrincipalRef,
    right: Right,
    subject: string,
    authoritySession?: string,
  ): boolean {
    return this.forPrincipal(principal, authoritySession).some(
      (g) =>
        (g.right === right || (right === 'fs.read' && g.right === 'fs.write')) &&
        (FILE_RIGHTS.has(right) ? isInside(subject, g.subject) : g.subject === subject),
    );
  }

  /** The reason a file grant on this subject is refused, or null: the
   *  data root, a deny-read path, and a path that leaves itself through
   *  a link or junction are never granted. */
  async fileRefusal(subject: string): Promise<string | null> {
    if (isInside(this.options.dataRoot, subject)) {
      return `${subject} contains the Hearthscale data root`;
    }
    if (isInsideAny(subject, this.options.denyRead)) {
      return `${subject} is inside a folder that holds credentials or a browser profile`;
    }
    const target = await linkTarget(subject);
    if (target) return `${subject} resolves through a link to ${target}`;
    return null;
  }

  /** Adds unless an identical grant exists; answers whether it was new. */
  async add(grant: Grant): Promise<boolean> {
    if (this.grants.some((g) => sameKey(g, grant))) return false;
    this.grants.push(grant);
    await this.save();
    return true;
  }

  /** Removes the grant with this key; answers the grant it removed. */
  async revoke(
    grant: Pick<Grant, 'principal' | 'right' | 'subject' | 'session'>,
  ): Promise<Grant | null> {
    const at = this.grants.findIndex((g) => sameKey(g, grant as Grant));
    if (at === -1) return null;
    const [removed] = this.grants.splice(at, 1);
    await this.save();
    return removed!;
  }

  /** Drops every grant a session's tree held, when that session goes;
   *  answers the grants it dropped. */
  async dropSession(session: string): Promise<Grant[]> {
    const dropped = this.grants.filter((g) => g.session === session);
    if (dropped.length === 0) return [];
    this.grants = this.grants.filter((g) => g.session !== session);
    await this.save();
    return dropped;
  }

  private async save(): Promise<void> {
    const { file } = this.options;
    const temp = join(dirname(file), `.${Date.now()}.grants.tmp`);
    await writeFile(temp, `${JSON.stringify(this.grants, null, 2)}\n`);
    await rename(temp, file);
  }
}
