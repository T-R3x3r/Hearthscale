/**
 * Installing a theme from the Marketplace, on this machine alone: the
 * entry's asset is downloaded, weighed and hashed against the catalogue,
 * unpacked under the archive rules into a staging folder beside the
 * themes, checked as the theme the entry names — the manifest, the known
 * files, every sheet through the lint — and renamed into
 * `<shared>/themes/<id>`, where the themes watcher lists it. A copy already
 * there is renamed aside first and deleted only once the new one stands.
 * Nothing here touches what is worn.
 */
import { createHash } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { unzipSync } from 'fflate';
import {
  ARCHIVE_LIMITS,
  THEME_FOLDERS,
  THEME_SHEETS,
  escapingPath,
  lintThemeSheet,
  parseThemeManifest,
} from '@hearthscale/contract';

/** What the store hands over: the catalogue's theme entry, in the fields
 *  the install reads. */
export interface ThemeInstall {
  id: string;
  version: string;
  url: string;
  sha256: string;
  bytes: number;
}

export async function installTheme(themesDir: string, entry: ThemeInstall): Promise<void> {
  if (!entry.url.startsWith('https:')) throw new Error(`${entry.url} is not an https address`);
  const response = await fetch(entry.url);
  if (!response.ok) throw new Error(`the download answered ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length !== entry.bytes) {
    throw new Error(
      `the download is ${bytes.length} bytes, not the ${entry.bytes} the catalogue lists`,
    );
  }
  const digest = createHash('sha256').update(bytes).digest('hex');
  if (digest !== entry.sha256)
    throw new Error('the download does not hash to what the catalogue lists');

  const names = new Set<string>();
  let total = 0;
  const files = unzipSync(bytes, {
    filter: ({ name, originalSize }) => {
      total += originalSize;
      if (total > ARCHIVE_LIMITS.bytes) throw new Error('the archive unpacks to too much');
      if (names.size >= ARCHIVE_LIMITS.entries)
        throw new Error('the archive holds too many entries');
      if (names.has(name)) throw new Error(`the archive names "${name}" twice`);
      names.add(name);
      if (escapingPath(name)) throw new Error(`the archive holds the path "${name}"`);
      return true;
    },
  });
  for (const name of Object.keys(files)) if (name.endsWith('/')) delete files[name];

  const manifestBytes = files['manifest.json'];
  if (!manifestBytes) throw new Error('the archive holds no manifest.json');
  const manifest = parseThemeManifest(JSON.parse(Buffer.from(manifestBytes).toString('utf8')));
  if (manifest.id !== entry.id || manifest.version !== entry.version) {
    throw new Error(
      `the archive is ${manifest.id} ${manifest.version}, not ${entry.id} ${entry.version}`,
    );
  }
  const allowed = new Set<string>(['manifest.json', ...THEME_SHEETS]);
  for (const name of Object.keys(files)) {
    const folder = name.split('/')[0] ?? '';
    if (!allowed.has(name) && !(THEME_FOLDERS as readonly string[]).includes(folder)) {
      throw new Error(`"${name}" is not a file a theme holds`);
    }
  }
  const problems = THEME_SHEETS.flatMap((sheet) =>
    files[sheet] ? lintThemeSheet(sheet, Buffer.from(files[sheet]).toString('utf8')) : [],
  );
  if (problems.length > 0)
    throw new Error(`the theme does not pass the lint: ${problems.join('; ')}`);

  const staging = join(themesDir, '.staging');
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
    await rm(staging, { recursive: true, force: true });
  }
}
