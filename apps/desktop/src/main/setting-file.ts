/**
 * The files of the client's own settings, each one JSON object. A file
 * that holds no such object, or not the setting asked for, stops the start
 * with words that name it, and a write goes through a temporary file and a
 * rename, so a write cut short leaves the file as it was.
 */
import { randomBytes } from 'node:crypto';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

/** The settings a file holds; null when there is no file. */
export async function readSettings(file: string): Promise<Record<string, unknown> | null> {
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
  } catch {
    throw new Error(`${file} is not valid JSON.`);
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${file} holds no settings.`);
  }
  return value as Record<string, unknown>;
}

export async function writeSettings(file: string, settings: object): Promise<void> {
  await writeWhole(file, `${JSON.stringify(settings, null, 2)}\n`);
}

/** Writes the file through a temporary file and a rename. */
export async function writeWhole(file: string, text: string): Promise<void> {
  const temp = join(dirname(file), `.${basename(file)}.${randomBytes(4).toString('hex')}.tmp`);
  await writeFile(temp, text);
  await rename(temp, file).catch(async (e: unknown) => {
    await rm(temp, { force: true });
    throw e;
  });
}

/** The on-or-off setting `key` the file holds; null when there is no file. */
export async function readSetting(file: string, key: string): Promise<boolean | null> {
  const settings = await readSettings(file);
  if (settings === null) return null;
  const held = settings[key];
  if (typeof held !== 'boolean') throw new Error(`${file} holds no ${key} setting.`);
  return held;
}

export async function writeSetting(file: string, key: string, on: boolean): Promise<void> {
  await writeSettings(file, { [key]: on });
}
