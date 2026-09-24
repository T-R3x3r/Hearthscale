/**
 * The global sequence with a durable home: `<data>/seq` holds the highest
 * value that may have been allocated, fsynced once per block of 1,000, and
 * boot starts after the last allocated block. Gaps are harmless to a
 * cursor; reuse is not: `seq` never decreases across a restart.
 */
import { closeSync, existsSync, fsyncSync, openSync, readFileSync, writeSync } from 'node:fs';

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
      this.ceiling = this.next + BLOCK - 1;
      const fd = openSync(this.file, 'w');
      writeSync(fd, String(this.ceiling));
      fsyncSync(fd);
      closeSync(fd);
    }
    return this.next++;
  }
}
