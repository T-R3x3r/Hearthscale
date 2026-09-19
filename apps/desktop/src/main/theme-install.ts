/**
 * Installing a theme from the Marketplace, on this machine alone: the
 * entry's asset is downloaded, weighed and hashed against the catalogue,
 * unpacked under the archive rules into a staging folder beside the
 * themes folder, checked as the theme the entry names — the manifest, the
 * known files, every sheet through the lint — and renamed into
 * `<shared>/themes/<id>`, where the themes watcher lists it. A copy already
 * there is renamed aside first and deleted only once the new one stands.
 * Nothing here touches what is worn.
 */
import { createHash } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { unzipSync } from 'fflate';
import { archiveFilter, checkThemeFiles, parseThemeManifest } from '@hearthscale/contract';

/** What the store hands over: the catalogue's theme entry, in the fields
 *  the install reads. */
export interface ThemeInstall {
  id: string;
  version: string;
  url: string;
  sha256: string;
  bytes: number;
}

/** The asset, read no further than the catalogue's byte count. */
async function download(entry: ThemeInstall): Promise<Uint8Array> {
  if (!entry.url.startsWith('https:')) throw new Error(`${entry.url} is not an https address`);
  const response = await fetch(entry.url);
  if (!response.ok || !response.body) throw new Error(`the download answered ${response.status}`);
  const parts: Uint8Array[] = [];
  let received = 0;
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.length;
    if (received > entry.bytes) {
      await reader.cancel().catch(() => {});
      throw new Error(`the download is bigger than the ${entry.bytes} bytes the catalogue lists`);
    }
    parts.push(value);
  }
  if (received !== entry.bytes) {
    throw new Error(
      `the download is ${received} bytes, not the ${entry.bytes} the catalogue lists`,
    );
  }
  const bytes = Buffer.concat(parts);
  if (createHash('sha256').update(bytes).digest('hex') !== entry.sha256) {
    throw new Error('the download does not hash to what the catalogue lists');
  }
  return new Uint8Array(bytes);
}

export async function installTheme(themesDir: string, entry: ThemeInstall): Promise<void> {
  const bytes = await download(entry);
  const files = unzipSync(bytes, { filter: archiveFilter() });
  for (const name of Object.keys(files)) if (name.endsWith('/')) delete files[name];
  const text = (name: string) => Buffer.from(files[name]!).toString('utf8');

  if (!files['manifest.json']) throw new Error('the archive holds no manifest.json');
  const manifest = parseThemeManifest(JSON.parse(text('manifest.json')));
  if (manifest.id !== entry.id || manifest.version !== entry.version) {
    throw new Error(
      `the archive is ${manifest.id} ${manifest.version}, not ${entry.id} ${entry.version}`,
    );
  }
  const problems = checkThemeFiles(Object.keys(files), text);
  if (problems.length > 0) throw new Error(`the theme does not pass: ${problems.join('; ')}`);

  const staging = join(dirname(themesDir), '.theme-staging');
  const unpacked = join(staging, `${entry.id}-${entry.version}`);
  const aside = join(staging, `${entry.id}.old`);
  const target = join(themesDir, entry.id);
  await rm(unpacked, { recursive: true, force: true });
  await mkdir(unpacked, { recursive: true });
  try {
    for (const [name, content] of Object.entries(files)) {
      const path = join(unpacked, name);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, content);
    }
    if (existsSync(target)) await rename(target, aside);
    try {
      await rename(unpacked, target);
    } catch (e) {
      if (existsSync(aside)) await rename(aside, target);
      throw e;
    }
  } finally {
    await rm(unpacked, { recursive: true, force: true });
    await rm(aside, { recursive: true, force: true });
  }
}
