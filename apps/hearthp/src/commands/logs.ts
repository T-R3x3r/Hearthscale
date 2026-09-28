/**
 * `hearthscale logs [app]`: follows the daemon's local log, optionally the
 * lines of one app or one connector by its id, across midnight UTC. It
 * reads the files and needs no running daemon.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { LocalLog } from '../boot/log.ts';

export async function logs(dataRoot: string, id: string | undefined): Promise<never> {
  const root = join(dataRoot, 'logs');
  let file = LocalLog.file(root, new Date());
  let offset = 0;
  /** Prints the whole lines written since the last read. */
  const read = async (): Promise<void> => {
    const bytes = await readFile(file).catch(() => null);
    const end = bytes ? bytes.lastIndexOf(0x0a) + 1 : 0;
    if (!bytes || end <= offset) return;
    const text = bytes.subarray(offset, end).toString('utf8');
    offset = end;
    for (const line of text.split('\n')) {
      if (line && (!id || line.includes(`[app:${id}]`) || line.includes(`[connector:${id}]`)))
        console.log(line);
    }
  };
  // The day's file is named on every read, so the tail moves to the new
  // day's file with its first line.
  const drain = async (): Promise<void> => {
    await read();
    const today = LocalLog.file(root, new Date());
    if (today === file) return;
    file = today;
    offset = 0;
    await read();
  };
  await drain();
  setInterval(() => void drain(), 1000);
  return new Promise<never>(() => {});
}
