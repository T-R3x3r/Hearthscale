/**
 * `hearthscale pack [dir]`: the release artifacts of a repository. One
 * `<id>-<version>.zip` per package, holding the built folder's contents at
 * the archive root, which is the only shape the installer reads. A folder
 * with `app.json` packs as one app; one with `manifest.json` and no
 * `app.json` as one theme; one with `connector.json` and no `app.json` as
 * one connector; any other folder packs its direct children, `plugins/*`
 * and `connectors/*` that hold one of them, all under one version, because
 * one release carries one tag. The tag and the consent facts are printed
 * because they are what publishing asserts: the tag is the manifest's
 * version, and every fact becomes public on the browse card.
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { zipSync } from 'fflate';
import {
  THEME_FOLDERS,
  THEME_SHEETS,
  consentFacts,
  lintThemeSheet,
  packageFilesOf,
  packageProblems,
  parseConnectorManifest,
  parseManifest,
  parseThemeManifest,
  type Manifest,
} from '@hearthscale/contract';

/** Every file under a folder, keyed by its path inside it. */
async function filesUnder(dir: string): Promise<Record<string, Uint8Array>> {
  const files: Record<string, Uint8Array> = {};
  const walk = async (at: string, prefix: string): Promise<void> => {
    for (const entry of await readdir(at, { withFileTypes: true })) {
      const path = join(at, entry.name);
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) await walk(path, rel);
      else files[rel] = new Uint8Array(await readFile(path));
    }
  };
  await walk(dir, '');
  return files;
}

/** The folders and files a package carries beside its manifest as they
 *  are, when present. */
const CARRIED = ['prompt', 'skills', 'assets', 'views', 'icon.svg', 'icon.png', 'ui.css'];

/** Bundles `backend.ts` and `ui.tsx` when present, otherwise mirrors the
 *  plain files. The build lands outside the project folder, always, and
 *  the folder itself stays in place across builds: a watcher on it keeps
 *  its handle. */
export async function buildPackage(source: string, out: string): Promise<void> {
  await mkdir(out, { recursive: true });
  for (const entry of await readdir(out)) {
    await rm(join(out, entry), { recursive: true, force: true });
  }
  // Parsed for its errors only: a broken manifest stops the build here.
  parseManifest(JSON.parse(await readFile(join(source, 'app.json'), 'utf8')));
  await cp(join(source, 'app.json'), join(out, 'app.json'));
  for (const name of CARRIED) {
    if (existsSync(join(source, name))) {
      await cp(join(source, name), join(out, name), { recursive: true });
    }
  }
  const esbuild = await import('esbuild');
  if (existsSync(join(source, 'backend.ts'))) {
    await esbuild.build({
      entryPoints: [join(source, 'backend.ts')],
      outfile: join(out, 'backend.js'),
      bundle: true,
      platform: 'node',
      format: 'cjs',
      external: ['@hearthscale/app'],
    });
  } else if (existsSync(join(source, 'backend.js'))) {
    await cp(join(source, 'backend.js'), join(out, 'backend.js'));
  }
  const page = ['ui.tsx', 'ui.ts'].find((name) => existsSync(join(source, name)));
  if (page) {
    await esbuild.build({
      entryPoints: [join(source, page)],
      outfile: join(out, 'ui.js'),
      bundle: true,
      platform: 'browser',
      format: 'esm',
    });
  } else if (existsSync(join(source, 'ui.js'))) {
    await cp(join(source, 'ui.js'), join(out, 'ui.js'));
  }
}

/** A build folder under the OS temp path, keyed by the project path. */
export function buildFolder(source: string, purpose: string): string {
  const key = createHash('sha256').update(source.toLowerCase()).digest('hex').slice(0, 8);
  return join(tmpdir(), `hearthscale-${purpose}-${key}`);
}

async function packApp(source: string, out: string): Promise<{ zip: string; tag: string }> {
  const built = buildFolder(source, 'pack');
  let manifest: Manifest;
  let files: Record<string, Uint8Array>;
  try {
    await buildPackage(source, built);
    manifest = parseManifest(JSON.parse(await readFile(join(built, 'app.json'), 'utf8')));
    files = await filesUnder(built);
  } finally {
    await rm(built, { recursive: true, force: true });
  }
  const problems = packageProblems(manifest, packageFilesOf(files));
  if (problems.length > 0) {
    throw new Error(`${source} does not pack:\n  ${problems.join('\n  ')}`);
  }
  const zip = join(out, `${manifest.id}-${manifest.version}.zip`);
  await writeFile(zip, zipSync(files, { level: 9 }));
  const backend = files['backend.js'];
  if (backend) {
    const imports = [
      ...Buffer.from(backend)
        .toString('utf8')
        .matchAll(/require\(["']([^"']+)["']\)/g),
    ]
      .map((m) => m[1]!)
      .filter((name) => !name.startsWith('.'));
    console.log('imports:', [...new Set(imports)].join(', ') || '(none)');
  }
  console.log(`packed ${Object.keys(files).length} files into ${zip}`);
  console.log(`release tag: ${manifest.version}`);
  console.log('facts the listing publishes:');
  for (const fact of await consentFacts(manifest, packageFilesOf(files))) console.log(`  ${fact}`);
  return { zip, tag: manifest.version };
}

/** The release artifact of a theme folder: the manifest, the sheets it
 *  holds and its `icons/` and `fonts/`, after every sheet passes the lint
 *  the client applies. */
async function packTheme(source: string, out: string): Promise<{ zip: string; tag: string }> {
  const manifest = parseThemeManifest(
    JSON.parse(await readFile(join(source, 'manifest.json'), 'utf8')),
  );
  const files: Record<string, Uint8Array> = {
    'manifest.json': new Uint8Array(await readFile(join(source, 'manifest.json'))),
  };
  const problems: string[] = [];
  for (const sheet of THEME_SHEETS) {
    if (!existsSync(join(source, sheet))) continue;
    const css = await readFile(join(source, sheet), 'utf8');
    problems.push(...lintThemeSheet(sheet, css));
    files[sheet] = new Uint8Array(Buffer.from(css, 'utf8'));
  }
  if (problems.length > 0) {
    throw new Error(`the theme does not pass the lint:\n  ${problems.join('\n  ')}`);
  }
  for (const folder of THEME_FOLDERS) {
    if (!existsSync(join(source, folder))) continue;
    for (const [rel, bytes] of Object.entries(await filesUnder(join(source, folder)))) {
      files[`${folder}/${rel}`] = bytes;
    }
  }
  const zip = join(out, `${manifest.id}-${manifest.version}.zip`);
  await writeFile(zip, zipSync(files, { level: 9 }));
  console.log(`packed ${Object.keys(files).length} files into ${zip}`);
  console.log(`release tag: ${manifest.version}`);
  return { zip, tag: manifest.version };
}

const isApp = (dir: string) => existsSync(join(dir, 'app.json'));
const isTheme = (dir: string) => !isApp(dir) && existsSync(join(dir, 'manifest.json'));
const isConnector = (dir: string) => !isApp(dir) && existsSync(join(dir, 'connector.json'));

/** The release artifact of a connector folder: every file it holds but
 *  `node_modules`, under `<id>-<version>.zip`. */
async function packConnector(source: string, out: string): Promise<{ zip: string; tag: string }> {
  const manifest = parseConnectorManifest(
    JSON.parse(await readFile(join(source, 'connector.json'), 'utf8')),
  );
  if (!existsSync(join(source, manifest.entry))) {
    throw new Error(`${source} names the entry ${manifest.entry}, which is not there`);
  }
  const files = Object.fromEntries(
    Object.entries(await filesUnder(source)).filter(([name]) => !name.startsWith('node_modules/')),
  );
  const zip = join(out, `${manifest.id}-${manifest.version}.zip`);
  await writeFile(zip, zipSync(files, { level: 9 }));
  console.log(`packed ${Object.keys(files).length} files into ${zip}`);
  console.log(`release tag: ${manifest.version}`);
  return { zip, tag: manifest.version };
}

/** Every package folder under a folder that is not one itself: each
 *  direct child and each child of `plugins/` that holds a manifest, and
 *  each child of `connectors/` that holds a `connector.json`. */
async function packAll(source: string): Promise<{ zips: string[]; tag: string }> {
  const candidates: string[] = [];
  for (const parent of [source, join(source, 'plugins'), join(source, 'connectors')]) {
    if (!existsSync(parent)) continue;
    for (const entry of await readdir(parent, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name === 'plugins' || entry.name === 'connectors') continue;
      if (entry.name.startsWith('.')) continue;
      const dir = join(parent, entry.name);
      if (isApp(dir) || isTheme(dir) || isConnector(dir)) candidates.push(dir);
    }
  }
  if (candidates.length === 0) {
    throw new Error(
      `${source} holds no app.json, no manifest.json, no connector.json, and no folder with one`,
    );
  }
  const versions = new Set<string>();
  for (const dir of candidates) {
    const file = isApp(dir) ? 'app.json' : isConnector(dir) ? 'connector.json' : 'manifest.json';
    const manifest = JSON.parse(await readFile(join(dir, file), 'utf8')) as { version?: unknown };
    versions.add(String(manifest.version));
  }
  if (versions.size > 1) {
    throw new Error(
      `the packages carry different versions (${[...versions].join(', ')}); one release has one tag`,
    );
  }
  const zips: string[] = [];
  for (const dir of candidates) {
    const packed = isApp(dir)
      ? await packApp(dir, source)
      : isConnector(dir)
        ? await packConnector(dir, source)
        : await packTheme(dir, source);
    zips.push(packed.zip);
  }
  return { zips, tag: [...versions][0]! };
}

/** Packs whatever the folder holds and answers the zips and the one tag
 *  the release must carry. */
export async function packFolder(source: string): Promise<{ zips: string[]; tag: string }> {
  if (isApp(source)) {
    const one = await packApp(source, dirname(source));
    return { zips: [one.zip], tag: one.tag };
  }
  if (isTheme(source)) {
    const one = await packTheme(source, dirname(source));
    return { zips: [one.zip], tag: one.tag };
  }
  if (isConnector(source)) {
    const one = await packConnector(source, dirname(source));
    return { zips: [one.zip], tag: one.tag };
  }
  return packAll(source);
}
