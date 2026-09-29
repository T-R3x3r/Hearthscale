/**
 * The global sequence with a durable home: `<data>/seq` holds the highest
 * value that may have been allocated, fsynced once per block of 1,000, and
 * boot starts after the last allocated block. Gaps are harmless to a
 * cursor; reuse is not: `seq` never decreases across a restart.
 */
import { randomBytes } from 'node:crypto';
import {
  closeSync,
  existsSync,
  fsyncSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  writeSync,
} from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { syncFolder } from './jsonl.ts';

const BLOCK = 1000;

export class Sequence {
  private next: number;
  private ceiling: number;

  /** An existing file that holds no number is refused rather than read as
   *  zero, because a restart from zero would reuse every cursor. */
  constructor(private readonly file: string) {
    let reserved = 0;
    if (existsSync(file)) {
      const text = readFileSync(file, 'utf8').trim();
      reserved = Number(text);
      if (text === '' || !Number.isInteger(reserved) || reserved < 0) {
        throw new Error(`${file} holds "${text}", not a sequence number`);
      }
    }
    this.next = reserved + 1;
    this.ceiling = reserved;
  }

  /** The highest allocated value so far. */
  current(): number {
    return this.next - 1;
  }

  allocate(): number {
    if (this.next > this.ceiling) {
      const ceiling = this.next + BLOCK - 1;
      this.save(ceiling);
      this.ceiling = ceiling;
    }
    return this.next++;
  }

  /** Writes a ceiling to a file beside the sequence file and renames it
   *  over, so a write that fails or a crash leaves the old ceiling. */
  private save(ceiling: number): void {
    const folder = dirname(this.file);
    const temp = join(folder, `.${basename(this.file)}.${randomBytes(4).toString('hex')}.tmp`);
    try {
      const fd = openSync(temp, 'wx');
      try {
        writeSync(fd, String(ceiling));
        fsyncSync(fd);
      } finally {
        closeSync(fd);
      }
      renameSync(temp, this.file);
    } catch (e) {
      rmSync(temp, { force: true });
      throw e;
    }
    syncFolder(folder);
  }
}
