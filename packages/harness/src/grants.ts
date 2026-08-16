/**
 * Durable "don't ask again" folders, persisted as one JSON file. Per the
 * permission posture these cover local file writes only — outbound actions
 * never gain a durable allow.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';

export class FolderGrants {
  private folders: string[] = [];

  constructor(private readonly file: string) {}

  async load(): Promise<void> {
    try {
      this.folders = JSON.parse(await readFile(this.file, 'utf8')) as string[];
    } catch {
      this.folders = [];
    }
  }

  list(): string[] {
    return [...this.folders];
  }

  /** True when the path lies inside a granted folder. Comparison is exact
   *  on case; a mismatch just asks again, it never widens a grant. */
  allows(path: string): boolean {
    const p = resolve(path);
    return this.folders.some((f) => p === f || p.startsWith(f + sep));
  }

  async add(folder: string): Promise<void> {
    const f = resolve(folder);
    if (this.folders.includes(f)) return;
    this.folders.push(f);
    await this.save();
  }

  async remove(folder: string): Promise<void> {
    const f = resolve(folder);
    this.folders = this.folders.filter((g) => g !== f);
    await this.save();
  }

  private save(): Promise<void> {
    return writeFile(this.file, JSON.stringify(this.folders, null, 2));
  }
}
