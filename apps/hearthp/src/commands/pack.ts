/**
 * `hearthscale pack [dir]`: the release artifacts of a repository. One
 * `<id>-<version>.zip` per package, holding the built folder's contents at
 * the archive root, which is the only shape the installer reads. A folder
 * with `app.json` packs as one package, whatever kind its manifest makes
 * it; one with `manifest.json` and no `app.json` as one theme; any other
 * folder packs each child that holds one of them, and each grandchild
 * that does under a child that holds neither, all under one version,
 * because one release carries one tag. The tag and the consent facts are
 * printed because they are what publishing asserts: the tag is the
 * manifest's version, and every fact becomes public on the browse card.
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, posix } from 'node:path';
import { zipSync } from 'fflate';
import {
  THEME_FOLDERS,
  THEME_SHEETS,
  connectorServer,
  consentFacts,
  lintThemeSheet,
  manifestKind,
  packageFilesOf,
  packageProblems,
  parseManifest,
  parseThemeManifest,
  perScheme,
  serverBuiltin,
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
const CARRIED = ['prompt', 'skills', 'assets', 'views', 'icon.svg', 'icon.png'];

/** The files a manifest names that the package runs or shows as they
 *  are: its icons, the entries of its packaged views, and its bundled MCP
 *  servers. A bundled server reads the files beside its entry as it runs,
 *  such as the documents of its `ui://` views, so an entry below the
 *  package root brings its whole folder. */
function namedFiles(manifest: Manifest): string[] {
  const icons = [manifest.icon, ...(manifest.surfaces ?? []).map((s) => s.icon)].flatMap((icon) =>
    icon === undefined ? [] : Object.values(perScheme(icon)),
  );
  const views = [
    ...(manifest.surfaces ?? []).flatMap((s) =>
      s.kind === 'view' && !s.entry.startsWith('ui://') ? [s.entry] : [],
    ),
    ...(manifest.capabilities?.views ?? []).map((v) => v.entry),
  ];
  const servers = (manifest.mcp ?? []).flatMap((server) => {
    if (!('entry' in server)) return [];
    const folder = posix.dirname(server.entry);
    return [folder === '.' ? server.entry : folder];
  });
  return [...new Set([...icons, ...views, ...servers])];
}

/** `@hearthscale/app` holds types only: an import of it bundles as an
 *  empty module. */
const typesOnly = {
  name: 'hearthscale-app-types',
  setup(build: import('esbuild').PluginBuild) {
    build.onResolve({ filter: /^@hearthscale\/app$/ }, () => ({
      path: 'app',
      namespace: 'hearthscale-types',
    }));
    build.onLoad({ filter: /.*/, namespace: 'hearthscale-types' }, () => ({
      contents: 'export {};',
      loader: 'js',
    }));
  },
};

/** Bundles the backend, `backend.ts` or `backend.js`, into one ES module
 *  for a neutral platform: it runs in an isolate with no Node built-ins,
 *  so one it imports fails the build. Mirrors the plain files. The build
 *  lands outside the project folder, always, and the folder itself stays
 *  in place across builds: a watcher on it keeps its handle. */
export async function buildPackage(source: string, out: string): Promise<void> {
  await mkdir(out, { recursive: true });
  for (const entry of await readdir(out)) {
    await rm(join(out, entry), { recursive: true, force: true });
  }
  // Parsed for its errors here: a broken manifest stops the build.
  const manifest = parseManifest(JSON.parse(await readFile(join(source, 'app.json'), 'utf8')));
  await cp(join(source, 'app.json'), join(out, 'app.json'));
  for (const name of [...CARRIED, ...namedFiles(manifest)]) {
    if (existsSync(join(source, name)) && !existsSync(join(out, name))) {
      await cp(join(source, name), join(out, name), { recursive: true });
    }
  }
  const esbuild = await import('esbuild');
  const backend = ['backend.ts', 'backend.js'].find((name) => existsSync(join(source, name)));
  if (backend) {
    await esbuild.build({
      entryPoints: [join(source, backend)],
      outfile: join(out, 'backend.js'),
      bundle: true,
      platform: 'neutral',
      format: 'esm',
      mainFields: ['module', 'main'],
      plugins: [typesOnly],
    });
  }
}

/** A build folder under the OS temp path, keyed by the project path. */
export function buildFolder(source: string, purpose: string): string {
  const key = createHash('sha256').update(source.toLowerCase()).digest('hex').slice(0, 8);
  return join(tmpdir(), `hearthscale-${purpose}-${key}`);
}

/** The Node built-ins each bundled MCP server's entry imports, or requires
 *  by a literal name, that the platform does not give a server, in the
 *  words of its runtime. esbuild reads the entry and keeps every import
 *  outside, so only the entry's own code counts. */
async function serverProblems(dir: string, manifest: Manifest): Promise<string[]> {
  const esbuild = await import('esbuild');
  const problems: string[] = [];
  for (const server of manifest.mcp ?? []) {
    if (!('entry' in server) || !existsSync(join(dir, server.entry))) continue;
    const named = new Set<string>();
    await esbuild.build({
      entryPoints: [join(dir, server.entry)],
      bundle: true,
      write: false,
      platform: 'neutral',
      format: 'esm',
      logLevel: 'silent',
      plugins: [
        {
          name: 'hearthscale-server-imports',
          setup(build) {
            build.onResolve({ filter: /.*/ }, (args) => {
              if (args.kind === 'entry-point') return undefined;
              if (args.kind === 'import-statement' || args.kind === 'require-call') {
                named.add(args.path);
              }
              return { path: args.path, external: true };
            });
          },
        },
      ],
    });
    for (const name of [...named].sort()) {
      const refusal = serverBuiltin(name)?.refusal;
      if (refusal) problems.push(`${server.entry}: ${refusal}`);
    }
  }
  return problems;
}

async function packApp(source: string, out: string): Promise<{ zip: string; tag: string }> {
  const built = buildFolder(source, 'pack');
  let manifest: Manifest;
  let files: Record<string, Uint8Array>;
  let problems: string[];
  try {
    await buildPackage(source, built);
    manifest = parseManifest(JSON.parse(await readFile(join(built, 'app.json'), 'utf8')));
    files = await filesUnder(built);
    problems = [
      ...packageProblems(manifest, packageFilesOf(files)),
      ...(await serverProblems(built, manifest)),
    ];
  } finally {
    await rm(built, { recursive: true, force: true });
  }
  if (problems.length > 0) {
    throw new Error(`${source} does not pack:\n  ${problems.join('\n  ')}`);
  }
  if (manifestKind(manifest) === 'connector') connectorServer(manifest);
  const zip = join(out, `${manifest.id}-${manifest.version}.zip`);
  await writeFile(zip, zipSync(files, { level: 9 }));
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
const isPackage = (dir: string) => isApp(dir) || isTheme(dir);

/** The folders under a folder, hidden ones and `node_modules` passed over. */
async function foldersUnder(dir: string): Promise<string[]> {
  return (await readdir(dir, { withFileTypes: true }))
    .filter((e) => e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules')
    .map((e) => join(dir, e.name));
}

/** Every package folder under a folder that is not one itself: each
 *  child that holds a manifest, and each grandchild that holds one under
 *  a child that holds none. */
async function packAll(source: string): Promise<{ zips: string[]; tag: string }> {
  const candidates: string[] = [];
  for (const child of await foldersUnder(source)) {
    if (isPackage(child)) candidates.push(child);
    else candidates.push(...(await foldersUnder(child)).filter(isPackage));
  }
  if (candidates.length === 0) {
    throw new Error(`${source} holds no app.json, no manifest.json, and no folder with one`);
  }
  const versions = new Set<string>();
  for (const dir of candidates) {
    const file = isApp(dir) ? 'app.json' : 'manifest.json';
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
    const packed = isApp(dir) ? await packApp(dir, source) : await packTheme(dir, source);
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
  return packAll(source);
}
