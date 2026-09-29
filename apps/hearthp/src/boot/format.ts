/**
 * The data root's format, `<data>/format.json`: `{ api }`. An empty folder
 * is initialised; a folder with files and no matching format is refused
 * with the path and the reason, because the daemon migrates nothing.
 */
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/** The layout of the files in a data root, held under the key `api`. It
 *  is its own number, apart from the session API's major, and changes
 *  only when this daemon can no longer read a data root of the number
 *  before. */
const DATA_FORMAT = 3;

/** Initialises an empty data root or checks an existing one; throws with
 *  the reason when the folder holds another format. */
export async function ensureFormat(dataRoot: string): Promise<void> {
  const file = join(dataRoot, 'format.json');
  const entries = await readdir(dataRoot);
  if (entries.length === 0) {
    await writeFile(file, `${JSON.stringify({ api: DATA_FORMAT }, null, 2)}\n`);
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
  if (format?.api !== DATA_FORMAT) {
    throw new Error(
      `${dataRoot} is a data root of format ${String(format?.api)}, and this daemon reads format ${DATA_FORMAT}. Nothing is migrated: delete it or pick another folder.`,
    );
  }
}
