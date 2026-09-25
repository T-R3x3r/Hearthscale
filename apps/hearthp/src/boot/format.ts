/**
 * The data root's format, `<data>/format.json`: `{ api }`. An empty folder
 * is initialised; a folder with files and no matching format is refused
 * with the path and the reason, because the daemon migrates nothing.
 */
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PLATFORM_API } from '@hearthscale/contract';

/** Initialises an empty data root or checks an existing one; throws with
 *  the reason when the folder holds another format. */
export async function ensureFormat(dataRoot: string): Promise<void> {
  const file = join(dataRoot, 'format.json');
  const entries = await readdir(dataRoot);
  if (entries.length === 0) {
    await writeFile(file, `${JSON.stringify({ api: PLATFORM_API }, null, 2)}\n`);
    return;
  }
  let format: { api?: unknown } | null = null;
  try {
    format = JSON.parse(await readFile(file, 'utf8')) as { api?: unknown };
  } catch {
    throw new Error(
      `${dataRoot} holds files but no readable format.json; it is not a Hearthscale data root of this version. Delete it or pick another folder.`,
    );
  }
  if (format?.api !== PLATFORM_API) {
    throw new Error(
      `${dataRoot} is a data root of api ${String(format?.api)}, and this daemon serves api ${PLATFORM_API}. Nothing is migrated: delete it or pick another folder.`,
    );
  }
}
