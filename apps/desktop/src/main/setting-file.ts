/**
 * A file of the client's own that holds one on-or-off setting. A file
 * that holds no such setting stops the start with words that name it, and
 * a write goes through a temporary file and a rename, so a write cut short
 * leaves the file as it was.
 */
import { randomBytes } from 'node:crypto';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

/** The setting `key` the file holds; null when there is no file. */
export async function readSetting(file: string, key: string): Promise<boolean | null> {
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw e;
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (e) {
    throw new Error(`${file} is not JSON: ${e instanceof Error ? e.message : String(e)}`);
  }
  const held = value && typeof value === 'object' ? (value as Record<string, unknown>)[key] : null;
  if (typeof held !== 'boolean') throw new Error(`${file} holds no ${key} setting.`);
  return held;
}

export async function writeSetting(file: string, key: string, on: boolean): Promise<void> {
  const temp = join(dirname(file), `.${basename(file)}.${randomBytes(4).toString('hex')}.tmp`);
  await writeFile(temp, `${JSON.stringify({ [key]: on }, null, 2)}\n`);
  await rename(temp, file).catch(async (e: unknown) => {
    await rm(temp, { force: true });
    throw e;
  });
}
