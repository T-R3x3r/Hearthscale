/**
 * Durable grants, persisted as one JSON file. A grant is scoped to the
 * principal that holds it; a mismatch just asks again, it never widens.
 */
import { readFile, writeFile } from 'node:fs/promises';
import type { Grant, GrantCapability, Principal } from '@hearthscale/contract';
import { isInside } from './paths.ts';

function principalKey(p: Principal): string {
  return p.kind === 'core' ? 'core' : `${p.kind}:${p.id}`;
}

export class GrantStore {
  private grants: Grant[] = [];

  constructor(private readonly file: string) {}

  async load(): Promise<void> {
    try {
      this.grants = JSON.parse(await readFile(this.file, 'utf8')) as Grant[];
    } catch {
      this.grants = [];
    }
  }

  list(): Grant[] {
    return [...this.grants];
  }

  /** True when the principal holds a grant of this capability whose
   *  subject is the path or a folder above it. `fs.write` covers reads of
   *  the same subject too: create, edit and delete imply read. */
  covers(principal: Principal, capability: GrantCapability, path: string): boolean {
    const key = principalKey(principal);
    return this.grants.some(
      (g) =>
        principalKey(g.principal) === key &&
        (g.capability === capability ||
          (capability === 'fs.read' && g.capability === 'fs.write')) &&
        isInside(path, g.subject),
    );
  }

  /** Adds unless an identical grant exists; returns whether it was new. */
  async add(grant: Grant): Promise<boolean> {
    const exists = this.grants.some(
      (g) =>
        principalKey(g.principal) === principalKey(grant.principal) &&
        g.capability === grant.capability &&
        g.subject === grant.subject,
    );
    if (exists) return false;
    this.grants.push(grant);
    await this.save();
    return true;
  }

  /** Removes the exact grant; returns whether one was removed. */
  async revoke(
    principal: Principal,
    capability: GrantCapability,
    subject: string,
  ): Promise<boolean> {
    const before = this.grants.length;
    const key = principalKey(principal);
    this.grants = this.grants.filter(
      (g) =>
        !(
          principalKey(g.principal) === key &&
          g.capability === capability &&
          g.subject === subject
        ),
    );
    if (this.grants.length === before) return false;
    await this.save();
    return true;
  }

  private save(): Promise<void> {
    return writeFile(this.file, JSON.stringify(this.grants, null, 2));
  }
}
