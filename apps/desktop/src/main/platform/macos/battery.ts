/**
 * The battery's charge as macOS's `pmset -g batt` states it, read again
 * once the last reading is older than `FRESH_MS`: none on a Mac with no
 * battery.
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** How long one reading holds. */
const FRESH_MS = 30_000;

let last: { at: number; charge: number | null } | null = null;

export async function battery(): Promise<number | null> {
  if (last && Date.now() - last.at < FRESH_MS) return last.charge;
  const { stdout } = await run('pmset', ['-g', 'batt'], { timeout: 5000 }).catch(() => ({
    stdout: '',
  }));
  const percent = /InternalBattery[^\n]*?\t(\d+)%/.exec(stdout)?.[1];
  last = { at: Date.now(), charge: percent === undefined ? null : Number(percent) / 100 };
  return last.charge;
}
