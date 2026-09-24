/**
 * The daemon's local log under `<data>/logs`, one line per event, grouped
 * by month and day. Prompts, tool arguments and file paths never enter it;
 * `hearthscale logs` follows it. There is no telemetry and no crash
 * reporter.
 */
import { appendFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

export type LogLevel = 'info' | 'warn' | 'error';

export class LocalLog {
  constructor(private readonly root: string) {}

  /** The file the given moment's line belongs in. */
  static file(root: string, now: Date): string {
    const iso = now.toISOString();
    return join(root, iso.slice(0, 7), `${iso.slice(0, 10)}.log`);
  }

  /** Appends one line; a write that fails is dropped, because the log is
   *  never a reason to stop the daemon. */
  async write(source: string, level: LogLevel, message: string): Promise<void> {
    const now = new Date();
    const file = LocalLog.file(this.root, now);
    const line = `${now.toISOString()} ${level.toUpperCase().padEnd(5)} [${source}] ${message}\n`;
    try {
      await mkdir(join(file, '..'), { recursive: true });
      await appendFile(file, line);
    } catch {
      // A full or unwritable disk loses the line, never the daemon.
    }
  }
}
