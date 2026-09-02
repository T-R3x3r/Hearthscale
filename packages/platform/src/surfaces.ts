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

  /** The surface a dialing iroh peer key belongs to, or null. */
  byPeerKey(peerKey: string): SurfaceRecord | null {
    return this.surfaces.find((s) => s.peerKey === peerKey) ?? null;
  }

  async add(record: SurfaceRecord): Promise<void> {
    if (this.has(record.id)) return;
    this.surfaces.push(record);
    await this.save();
  }

  async remove(id: string): Promise<boolean> {
    const before = this.surfaces.length;
    this.surfaces = this.surfaces.filter((s) => s.id !== id);
    if (this.surfaces.length === before) return false;
    await this.save();
    return true;
  }

  /** Records the addresses a surface last reached the daemon from. */
  async noteAddresses(peerKey: string, addresses: string[]): Promise<void> {
    const surface = this.byPeerKey(peerKey);
    if (!surface) return;
    surface.lastAddresses = addresses;
    await this.save();
  }

  private async save(): Promise<void> {
    await writeFile(this.file, JSON.stringify(this.surfaces, null, 2));
  }
}
