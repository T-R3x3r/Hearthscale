/**
 * Free-space accounting for the data root. A full disk is a state, not a
 * crash: below the floor new turns are refused while reads keep working,
 * and a broken probe never refuses.
 */
import { statfs } from 'node:fs/promises';

/** The floor under which new turns are refused. */
export const STORAGE_FLOOR_BYTES = 500 * 1024 * 1024;

/** Bytes available to this user on the data root's volume; a probe error
 *  reads as plenty, because refusing turns over a broken probe would be a
 *  second failure on top of the first. */
export async function freeBytes(path: string): Promise<number> {
  try {
    const s = await statfs(path);
    return s.bavail * s.bsize;
  } catch {
    return Number.MAX_SAFE_INTEGER;
  }
}
