/**
 * Paired surfaces, persisted as one JSON file. Pairing is the only act
 * that creates authority; the desktop that supervises the daemon pairs
 * itself at first start.
 */
import { readFile, writeFile } from 'node:fs/promises';
import type { SurfaceRecord } from '@hearthscale/contract';

export class SurfaceStore {
  private surfaces: SurfaceRecord[] = [];

  constructor(private readonly file: string) {}

  async load(): Promise<void> {
    try {
      this.surfaces = JSON.parse(await readFile(this.file, 'utf8')) as SurfaceRecord[];
    } catch {
      this.surfaces = [];
    }
  }

  list(): SurfaceRecord[] {
    return [...this.surfaces];
  }

  has(id: string): boolean {
    return this.surfaces.some((s) => s.id === id);
  }

  async add(record: SurfaceRecord): Promise<void> {
    if (this.has(record.id)) return;
    this.surfaces.push(record);
    await writeFile(this.file, JSON.stringify(this.surfaces, null, 2));
  }
}
