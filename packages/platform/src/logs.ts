/**
 * The daemon's local log under the data root, by month and day. Prompts,
 * tool arguments and file paths never enter it unless a caller already
 * redacted them; `hearthscale logs` tails it. There is no telemetry and
 * no crash reporter.
 */
import { appendFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

export class LocalLog {
  constructor(private readonly root: string) {}

  async write(source: string, level: string, message: string): Promise<void> {
    const now = new Date();
    const month = now.toISOString().slice(0, 7);
    const day = now.toISOString().slice(0, 10);
    const dir = join(this.root, month);
    await mkdir(dir, { recursive: true });
    const line = `${now.toISOString()} ${level.toUpperCase().padEnd(5)} [${source}] ${message}\n`;
    await appendFile(join(dir, `${day}.log`), line).catch(() => {});
  }
}
