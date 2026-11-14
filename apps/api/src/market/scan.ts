import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Worker } from 'node:worker_threads';
import { parse } from 'acorn';
import {
  checkThemeFiles,
  connectorServer,
  consentFacts,
  lineReader,
  manifestKind,
  networkCovers,
  PACKAGE_LIMITS,
  packageProblems,
  parseManifest,
  parseThemeManifest,
  perScheme,
  SERVER_BUILTINS,
  serverBuiltin,
  serverExportRefusal,
  THEME_LIMITS,
  type Manifest,
  type ManifestKind,
  type MarketCapabilities,
  type MarketEntry,
  type MarketPackageEntry,
  type MarketThemeEntry,
  type PackageFiles,
  type Schemed,
  type ThemeManifest,
} from '@hearthscale/contract';
import type { ScanFinding } from '@hearthscale/db';
import { folderAt, rawAddress, type GitHubRelease, type GitHubRepo } from './github.js';
import { readZip, type Archive } from './zip.js';

/**
 * The scan: one zip of a release, read as the built code the machine will
 * run, against the archive rules, the manifest, the files it names, the
 * imports it may take, the code it may not run, the hosts its environment
 * allows, concealment, and the pictures and text beside it in the
 * repository at the tag — in the package's own folder where the
 * repository holds several. The package's kind comes from what it holds:
 * a theme's `manifest.json`, or an `app.json` that `manifestKind` reads as
 * an app, a headless app or a connector. An error withholds the version;
 * a warning is shown and lets it through. Nothing a publisher wrote is
 * executed.
 */

const MAX_ICON_BYTES = 256 * 1024;
const MAX_SCREENSHOT_BYTES = 2 * 1024 * 1024;
const MAX_SCREENSHOTS = 10;
const SCREENSHOT_TYPES = /\.(png|jpe?g|webp)$/i;
/** The names a listing's cover may have at the root of its folder, the
 *  first that exists standing. */
const COVER_NAMES = ['cover.webp', 'cover.png', 'cover.jpg'];

/** Hosts a bundle names that reach nothing: namespaces, and this machine. */
const NOT_NETWORK = new Set(['www.w3.org', 'localhost', '127.0.0.1', '0.0.0.0']);

/** The one module a view imports by name: the MCP Apps SDK, which the
 *  document a view runs in maps to the platform's own copy. */
const VIEW_SDK = '@modelcontextprotocol/ext-apps';

/** What each kind is, in the words of the scan's report. */
const KIND_WORDS: Record<ManifestKind, string> = {
  app: 'an app: it shows surfaces',
  headless: 'a headless app, with no surface: the tools, skills or agent serve other apps',
  connector: 'a connector: it holds MCP servers and nothing else',
};

export interface ScanInput {
  repo: GitHubRepo;
  release: GitHubRelease;
  /** The one zip of the release this scan reads. */
  asset: GitHubRelease['assets'][number];
  /** The package's folder in the repository, `` for the root, where the
   *  icon, the screenshots and the README are read. */
  folder: string;
  /** When the entry was first listed; the row's own date. */
  firstPublished: string;
}

/** What the catalogue adds to an entry when it answers: the downloads
 *  from the row and the rating from the ratings. */
type Counted = 'downloads' | 'rating';

/** An entry as a scan writes it into its row: the release's own facts. */
export type PublishedEntry = Omit<MarketPackageEntry, Counted> | Omit<MarketThemeEntry, Counted>;

interface ScanResult {
  findings: ScanFinding[];
  passed: boolean;
  /** The package the archive names, known once its manifest parsed. */
  named: { id: string; kind: MarketEntry['kind'] } | null;
  /** The entry as the catalogue would list it, when the scan passed. */
  entry: PublishedEntry | null;
}

/** The heap one scan may use, in MB: half the memory still free to this
 *  process when the scan starts (within its container's limit where one is
 *  set), so the api and its neighbours keep the other half while a scan's
 *  syntax trees, which take tens of times the size of the code they read,
 *  fill the worker. `process.constrainedMemory()` is no measure here: with
 *  no limit set, Linux answers the largest 64-bit number, and a heap limit
 *  derived from it stops the whole process inside V8. */
const scanHeapMb = () => Math.floor(process.availableMemory() / 2 / 2 ** 20);

/** The scan of one asset, run in a worker thread with `scanHeapMb` of
 *  heap, one scan at a time, so a package whose code is too large to read
 *  is refused and the api keeps its memory. What the scan throws, the
 *  promise rejects with. */
export function scanApart(input: ScanInput): Promise<ScanResult> {
  const run = scans.then(
    () => scanInWorker(input),
    () => scanInWorker(input),
  );
  scans = run.catch(() => undefined);
  return run;
}

let scans: Promise<unknown> = Promise.resolve();

/** The worker of one scan. Built, the worker module is a file Node runs.
 *  As TypeScript source under tsx, whose loader a worker does not
 *  inherit, it is loaded through tsx's `tsImport`. */
function startWorker(input: ScanInput & { scratch: string }, heapMb: number): Worker {
  const options = { workerData: input, resourceLimits: { maxOldGenerationSizeMb: heapMb } };
  if (import.meta.url.endsWith('.js')) {
    return new Worker(new URL('./scan-worker.js', import.meta.url), options);
  }
  const entry = JSON.stringify(new URL('./scan-worker.ts', import.meta.url).href);
  const tsx = JSON.stringify(import.meta.resolve('tsx/esm/api'));
  return new Worker(`import(${tsx}).then(({ tsImport }) => tsImport(${entry}, ${entry}));`, {
    ...options,
    eval: true,
  });
}

async function scanInWorker(input: ScanInput): Promise<ScanResult> {
  const scratch = await mkdtemp(join(tmpdir(), 'hearthscale-scan-'));
  try {
    return await scanInWorkerAt({ ...input, scratch });
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

function scanInWorkerAt(input: ScanInput & { scratch: string }): Promise<ScanResult> {
  const heapMb = scanHeapMb();
  return new Promise((resolve, reject) => {
    const worker = startWorker(input, heapMb);
    worker.once('message', resolve);
    worker.once('error', (error: NodeJS.ErrnoException) => {
      if (error.code !== 'ERR_WORKER_OUT_OF_MEMORY') return reject(error);
      resolve({
        findings: [
          {
            section: 'code',
            level: 'error',
            message: `reading the code of ${input.asset.name} takes more than the ${heapMb} MB the scan may use; make its bundles smaller`,
          },
        ],
        passed: false,
        named: null,
        entry: null,
      });
    });
    worker.once('exit', (code) => reject(new Error(`the scan stopped with code ${code}`)));
  });
}

type Lines = ReturnType<typeof lineReader>;

/** The most findings of one level that one section keeps; the rest are
 *  counted in one more finding. */
const KEPT_PER_SECTION = 50;

class Findings {
  private readonly kept: ScanFinding[] = [];
  private readonly counts = new Map<string, number>();
  failed = false;
  error(section: ScanFinding['section'], message: string, file?: string, line?: number): void {
    this.add({ section, level: 'error', message, ...(file && { file }), ...(line && { line }) });
  }
  warning(section: ScanFinding['section'], message: string, file?: string, line?: number): void {
    this.add({ section, level: 'warning', message, ...(file && { file }), ...(line && { line }) });
  }
  pass(section: ScanFinding['section'], message: string): void {
    this.add({ section, level: 'pass', message });
  }
  private add(finding: ScanFinding): void {
    if (finding.level === 'error') this.failed = true;
    const key = `${finding.section} ${finding.level}`;
    const count = (this.counts.get(key) ?? 0) + 1;
    this.counts.set(key, count);
    if (count <= KEPT_PER_SECTION) this.kept.push(finding);
  }
  get list(): ScanFinding[] {
    const more = [...this.counts].filter(([, count]) => count > KEPT_PER_SECTION);
    return [
      ...this.kept,
      ...more.map(([key, count]) => {
        const [section, level] = key.split(' ') as [ScanFinding['section'], ScanFinding['level']];
        return { section, level, message: `and ${count - KEPT_PER_SECTION} more` };
      }),
    ];
  }
}

/** The scan with the asset downloaded into `scratch`, a folder the
 *  caller makes and removes, hashed as it arrives and read one entry at a
 *  time, so a package of any allowed size costs little memory. */
export async function scanAsset(scratch: string, input: ScanInput): Promise<ScanResult> {
  const f = new Findings();
  const { repo, release, asset, folder } = input;
  const tag = release.tag_name;

  // ---- The archive ------------------------------------------------------
  if (asset.size > PACKAGE_LIMITS.bytes) {
    f.error('archive', `${asset.name} weighs ${asset.size} bytes, over ${PACKAGE_LIMITS.bytes}`);
    return { findings: f.list, passed: false, named: null, entry: null };
  }
  const response = await fetch(asset.browser_download_url, {
    headers: { 'user-agent': 'hearthscale-registry' },
  });
  if (!response.ok || !response.body) {
    f.error('archive', `${asset.name} could not be downloaded: ${response.status}`);
    return { findings: f.list, passed: false, named: null, entry: null };
  }
  const path = join(scratch, 'asset.zip');
  const hash = createHash('sha256');
  let received = 0;
  await pipeline(
    Readable.fromWeb(response.body),
    new Transform({
      transform(chunk: Buffer, _encoding, done) {
        received += chunk.length;
        if (received > asset.size) {
          done(
            new Error(
              `the download of ${asset.name} is longer than the ${asset.size} bytes the release names`,
            ),
          );
          return;
        }
        hash.update(chunk);
        done(null, chunk);
      },
    }),
    createWriteStream(path),
  );
  // GitHub's download host serves a replaced asset a little after the
  // release names it; the throw leaves no scan behind, so the next check
  // reads the release again.
  if (received !== asset.size) {
    throw new Error(
      `the download of ${asset.name} is ${received} bytes and the release names ${asset.size}; not settled yet`,
    );
  }
  const sha256 = hash.digest('hex');
  let archive: Archive;
  try {
    archive = await readZip(path);
  } catch (e) {
    f.error('archive', e instanceof Error ? e.message : String(e));
    return { findings: f.list, passed: false, named: null, entry: null };
  }
  const names = new Set(archive.names);
  const has = (name: string) => names.has(name);
  f.pass('archive', `${archive.names.length} files, ${received} bytes, sha256 ${sha256}`);

  const text = async (name: string) => Buffer.from(await archive.read(name)).toString('utf8');
  const common = {
    url: asset.browser_download_url,
    sha256,
    bytes: received,
    homepage: repo.html_url,
    license:
      repo.license?.spdx_id && repo.license.spdx_id !== 'NOASSERTION'
        ? repo.license.spdx_id
        : 'Other',
    source: {
      repo: repo.full_name,
      publisher: repo.owner.login,
      firstPublished: input.firstPublished,
    },
    publishedAt: input.firstPublished,
    updatedAt: release.published_at,
  };
  if (!repo.license)
    f.error('manifest', 'the repository carries no LICENSE file GitHub recognises');

  // ---- A theme ----------------------------------------------------------
  if (!has('app.json') && has('manifest.json')) {
    const manifest = readTheme(f, await text('manifest.json'), tag);
    if (!manifest) return { findings: f.list, passed: false, named: null, entry: null };
    const named = { id: manifest.id, kind: 'theme' as const };
    f.pass('manifest', 'the package is a theme: it holds manifest.json and no app.json');
    const unpacked = [...archive.sizes.values()].reduce((sum, bytes) => sum + bytes, 0);
    if (unpacked > THEME_LIMITS.bytes || archive.names.length > THEME_LIMITS.entries) {
      f.error(
        'archive',
        `a theme unpacks to at most ${THEME_LIMITS.bytes} bytes in at most ${THEME_LIMITS.entries} files`,
      );
    }
    const sheets = new Map<string, string>();
    for (const name of archive.names.filter((n) => n.endsWith('.css'))) {
      sheets.set(name, await text(name));
    }
    const sheet = (name: string) => {
      const read = sheets.get(name);
      if (read === undefined) throw new Error(`${name} is not a sheet of the package`);
      return read;
    };
    for (const problem of checkThemeFiles(archive.names, sheet)) {
      const m = /^([^:]+):(?:(\d+):)? (.*)$/.exec(problem)!;
      f.error('theme', m[3]!, m[1]!, m[2] ? Number(m[2]) : undefined);
    }
    const held = (name: string) => archive.names.some((n) => n.startsWith(`${name}/`));
    const axes = {
      shape: has('theme.css'),
      light: has('light.css'),
      dark: has('dark.css'),
      icons: held('icons'),
      font: held('fonts'),
    };
    if (!Object.values(axes).some(Boolean)) f.error('theme', 'the theme supplies no axis at all');
    f.pass(
      'theme',
      `supplies ${Object.entries(axes)
        .filter(([, on]) => on)
        .map(([k]) => k)
        .join(', ')}`,
    );
    const pictures = await readPictures(f, repo, tag, folder, null);
    if (f.failed) return { findings: f.list, passed: false, named, entry: null };
    const entry: Omit<MarketThemeEntry, Counted> = {
      kind: 'theme',
      id: manifest.id,
      name: manifest.name,
      version: manifest.version,
      description: manifest.description,
      payment: manifest.payment!,
      author: manifest.author ?? repo.owner.login,
      ...common,
      ...pictures,
      theme: axes,
    };
    return { findings: f.list, passed: true, named, entry };
  }

  // ---- An app, a headless app or a connector ------------------------------
  if (!has('app.json')) {
    f.error('manifest', 'no app.json and no manifest.json at the archive root');
    return { findings: f.list, passed: false, named: null, entry: null };
  }
  const manifest = readApp(f, await text('app.json'), tag);
  if (!manifest) return { findings: f.list, passed: false, named: null, entry: null };
  const kind = manifestKind(manifest);
  const named = { id: manifest.id, kind };
  f.pass('manifest', `the package is ${KIND_WORDS[kind]}`);
  if (kind === 'connector') {
    try {
      connectorServer(manifest);
    } catch (e) {
      f.error('manifest', (e as Error).message.replace(/^app\.json: /, ''), 'app.json');
    }
  }

  const held: PackageFiles = { names: archive.names, read: archive.read };
  for (const problem of packageProblems(manifest, held)) f.error('manifest', problem);
  const network = manifest.environment?.network ?? [];
  // Every host the package's code names, against which each host it
  // declares is weighed.
  const mentioned: Address[] = [];
  const scanned = (addresses: Address[]) => mentioned.push(...addresses);
  if (has('backend.js')) scanned(checkBackend(f, await text('backend.js'), network));
  for (const view of packagedViews(manifest)) {
    if (has(view)) scanned(checkView(f, await text(view), view, network));
  }
  for (const server of manifest.mcp ?? []) {
    if ('url' in server) {
      f.pass('network', `talks to the MCP server at ${server.url}, a consent fact of its own`);
    } else if (has(server.entry)) {
      scanned(
        checkMcpServer(f, await text(server.entry), server.entry, network, kind === 'connector'),
      );
    }
  }
  for (const surface of manifest.surfaces ?? []) {
    if (surface.kind === 'web') {
      const url = new URL(surface.entry);
      mentioned.push({
        host: url.hostname,
        port: Number(url.port) || DEFAULT_PORTS[url.protocol]!,
        shown: url.host,
      });
    }
  }
  for (const pattern of network) {
    if (pattern !== '*' && !mentioned.some((address) => discloses([pattern], address))) {
      f.warning(
        'network',
        `"environment.network" allows ${pattern}, which no code of the package names`,
        'app.json',
      );
    }
  }

  if (manifest.icon === undefined) {
    f.error('pictures', 'the manifest names no icon; a listing needs one');
  } else {
    const { light, dark } = perScheme(manifest.icon);
    for (const name of new Set([light, dark])) {
      if (!has(name)) {
        f.error('pictures', `the archive holds no ${name}`, name);
      } else if (archive.sizes.get(name)! > MAX_ICON_BYTES) {
        f.error('pictures', `${name} weighs more than ${MAX_ICON_BYTES / 1024} KB`, name);
      }
    }
  }
  const pictures = await readPictures(f, repo, tag, folder, manifest.icon ?? null);

  if (f.failed) return { findings: f.list, passed: false, named, entry: null };
  const facts = await consentFacts(manifest, held);
  f.pass('manifest', `${facts.length} consent facts`);
  if (manifest.hearthscale !== undefined) {
    f.pass(
      'manifest',
      `runs on Hearthscale ${manifest.hearthscale} or later; an older Hearthscale is offered the newest earlier release it runs`,
    );
  }
  const capabilities = capabilitiesOf(manifest);
  const entry: Omit<MarketPackageEntry, Counted> = {
    kind,
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    api: manifest.api,
    ...(manifest.hearthscale !== undefined && { hearthscale: manifest.hearthscale }),
    description: manifest.description,
    categories: manifest.categories!,
    payment: manifest.payment!,
    author: manifest.author ?? repo.owner.login,
    ...common,
    ...pictures,
    facts,
    titles: {
      tools: Object.fromEntries((manifest.tools ?? []).map((t) => [t.name, t.title])),
      asks: Object.fromEntries((manifest.asks ?? []).map((a) => [a.kind, a.title])),
    },
    ...(capabilities && { capabilities }),
    ...(manifest.examples && { examples: manifest.examples }),
  };
  return { findings: f.list, passed: true, named, entry };
}

/** What a package offers other apps, as the catalogue indexes it before
 *  an install: each offered tool's first sentence. Absent when it offers
 *  no tool. */
function capabilitiesOf(manifest: Manifest): MarketCapabilities | undefined {
  const firstSentence = (text: string) => {
    const flat = text.replace(/\s+/g, ' ').trim();
    const cut = flat.search(/[.!?](\s|$)/);
    return (cut === -1 ? flat : flat.slice(0, cut + 1)).slice(0, 200);
  };
  const tools = (manifest.capabilities?.tools ?? []).flatMap((name) => {
    const tool = manifest.tools?.find((t) => t.name === name);
    return tool
      ? [
          {
            name,
            title: tool.title,
            summary: firstSentence(tool.description),
            mutating: tool.mutating,
            outbound: tool.outbound,
          },
        ]
      : [];
  });
  if (tools.length === 0) return undefined;
  return { tools };
}

/** The package files a view runs from: the entry of each view surface the
 *  package holds. A `ui://` view is its MCP server's to serve. */
function packagedViews(manifest: Manifest): string[] {
  const entries = (manifest.surfaces ?? []).flatMap((s) =>
    s.kind === 'view' && !s.entry.startsWith('ui://') ? [s.entry] : [],
  );
  return [...new Set(entries)];
}

function readApp(f: Findings, json: string, tag: string): Manifest | null {
  let manifest: Manifest;
  try {
    manifest = parseManifest(JSON.parse(json));
  } catch (e) {
    f.error('manifest', e instanceof Error ? e.message : String(e), 'app.json');
    return null;
  }
  if (manifest.version !== tag) {
    f.error(
      'manifest',
      `the release tag is "${tag}" and the manifest's version is "${manifest.version}"`,
      'app.json',
    );
  }
  if (!manifest.categories) f.error('manifest', 'a listing needs "categories"', 'app.json');
  if (!manifest.payment) f.error('manifest', 'a listing needs "payment"', 'app.json');
  if (!manifest.license) f.error('manifest', 'a listing needs "license"', 'app.json');
  return manifest;
}

function readTheme(f: Findings, json: string, tag: string): ThemeManifest | null {
  let manifest: ThemeManifest;
  try {
    manifest = parseThemeManifest(JSON.parse(json));
  } catch (e) {
    f.error('manifest', e instanceof Error ? e.message : String(e), 'manifest.json');
    return null;
  }
  if (manifest.version !== tag) {
    f.error(
      'manifest',
      `the release tag is "${tag}" and the manifest's version is "${manifest.version}"`,
      'manifest.json',
    );
  }
  if (!manifest.payment) f.error('manifest', 'a listing needs "payment"', 'manifest.json');
  return manifest;
}

/** One node of an ESTree syntax tree, as acorn answers it. */
interface Syntax {
  type: string;
  start: number;
  [key: string]: unknown;
}

/** What one bundle's syntax holds, read with a parser, so that comments
 *  and the text of strings never count: the modules it names in an
 *  `import`, an `export … from` or a `require` of a literal, with the names
 *  an `import { … }` or an `export { … } from` takes from each, and its
 *  dynamic code. */
interface CodeFacts {
  imports: { name: string; index: number; form: 'import' | 'require'; takes: string[] }[];
  dynamic: { what: string; index: number }[];
}

const isNode = (value: unknown): value is Syntax =>
  typeof value === 'object' && value !== null && typeof (value as Syntax).type === 'string';

const isName = (node: unknown, name: string) =>
  isNode(node) && node.type === 'Identifier' && node.name === name;

/** The text of a literal string, or null for any other node. */
const literalText = (node: unknown) =>
  isNode(node) && node.type === 'Literal' && typeof node.value === 'string' ? node.value : null;

/** A module export's name as an import or an export writes it: an
 *  identifier, or a string. */
const exportName = (node: unknown) =>
  isNode(node) && node.type === 'Identifier' ? (node.name as string) : literalText(node);

/** The names an `import { … }` or an `export { … } from` takes from its
 *  module by name; a default, a namespace and `export *` take none. */
function takenNames(node: Syntax): string[] {
  const names: string[] = [];
  for (const spec of (node.specifiers as unknown[] | undefined) ?? []) {
    if (!isNode(spec)) continue;
    const taken =
      spec.type === 'ImportSpecifier'
        ? exportName(spec.imported)
        : spec.type === 'ExportSpecifier'
          ? exportName(spec.local)
          : null;
    if (taken !== null) names.push(taken);
  }
  return names;
}

/** Whether a node is `eval`: by its name, or as a member of a global object
 *  by name or by a literal key. */
const namesEval = (node: Syntax) =>
  isName(node, 'eval') ||
  (node.type === 'MemberExpression' &&
    (node.computed ? literalText(node.property) === 'eval' : isName(node.property, 'eval')) &&
    ['globalThis', 'global', 'window', 'self'].some((name) => isName(node.object, name)));

/** Whether a node reads `.constructor`, by name or by a literal key. */
const readsConstructor = (node: unknown) =>
  isNode(node) &&
  node.type === 'MemberExpression' &&
  (node.computed
    ? literalText(node.property) === 'constructor'
    : isName(node.property, 'constructor'));

/** Whether the child under `key` of a node holds a name rather than a
 *  value: a property after a dot, an object or class member's key, an
 *  import or export name, or a label. */
const nameSlot = (parent: Syntax, key: string) =>
  (key === 'property' && parent.type === 'MemberExpression' && !parent.computed) ||
  (key === 'key' &&
    !parent.computed &&
    ['Property', 'MethodDefinition', 'PropertyDefinition'].includes(parent.type)) ||
  key === 'label' ||
  parent.type.endsWith('Specifier');

/** The facts of one bundle, or null with an error where it does not parse
 *  as a module or as a script. */
function readCode(f: Findings, code: string, file: string): CodeFacts | null {
  let program: Syntax;
  try {
    program = parse(code, { ecmaVersion: 'latest', sourceType: 'module' }) as unknown as Syntax;
  } catch {
    try {
      program = parse(code, {
        ecmaVersion: 'latest',
        sourceType: 'script',
        allowReturnOutsideFunction: true,
      }) as unknown as Syntax;
    } catch (e) {
      f.error('code', `does not parse as JavaScript: ${(e as Error).message}`, file);
      return null;
    }
  }
  const facts: CodeFacts = { imports: [], dynamic: [] };
  // A stack, not recursion: a long chain of operators nests deeper than
  // the call stack goes.
  const stack: unknown[] = [program];
  while (stack.length > 0) {
    const value = stack.pop();
    if (Array.isArray(value)) {
      for (const item of value) stack.push(item);
      continue;
    }
    if (!isNode(value)) continue;
    const node = value;
    if (
      node.type === 'ImportDeclaration' ||
      node.type === 'ExportNamedDeclaration' ||
      node.type === 'ExportAllDeclaration'
    ) {
      const name = literalText(node.source);
      if (name !== null) {
        facts.imports.push({ name, index: node.start, form: 'import', takes: takenNames(node) });
      }
    } else if (node.type === 'ImportExpression') {
      facts.dynamic.push({ what: 'imports at run time', index: node.start });
    } else if (node.type === 'CallExpression' || node.type === 'NewExpression') {
      const callee = node.callee as Syntax;
      const first = (node.arguments as unknown[])[0];
      if (node.type === 'CallExpression' && isName(callee, 'require')) {
        const name = literalText(first);
        if (name === null) {
          facts.dynamic.push({ what: 'requires a computed name', index: node.start });
        } else {
          facts.imports.push({ name, index: node.start, form: 'require', takes: [] });
          if (name === 'vm' || name === 'node:vm') {
            facts.dynamic.push({ what: 'requires the vm module', index: node.start });
          }
        }
      } else if (node.type === 'CallExpression' && namesEval(callee)) {
        facts.dynamic.push({ what: 'calls eval', index: node.start });
      } else if (isName(callee, 'Function')) {
        facts.dynamic.push({ what: 'builds a function from a string', index: node.start });
      }
    } else if (readsConstructor(node) && readsConstructor(node.object)) {
      facts.dynamic.push({ what: 'reaches Function through .constructor', index: node.start });
    }
    for (const [key, child] of Object.entries(node)) {
      if (typeof child !== 'object' || child === null) continue;
      stack.push(child);
      if (nameSlot(node, key) || (node.type === 'CallExpression' && key === 'callee')) continue;
      for (const item of Array.isArray(child) ? child : [child]) {
        if (isNode(item) && namesEval(item)) {
          facts.dynamic.push({ what: 'refers to eval', index: item.start });
        }
      }
    }
  }
  facts.imports.sort((a, b) => a.index - b.index);
  facts.dynamic.sort((a, b) => a.index - b.index);
  return facts;
}

/** An error for each piece of dynamic code, which an app's backend may
 *  not hold. */
function refuseDynamic(f: Findings, lineAt: Lines, file: string, facts: CodeFacts): void {
  for (const { what, index } of facts.dynamic) {
    f.error('code', `${what}, which runs code the scan cannot read`, file, lineAt(index));
  }
}

/** What `backend.js` may import: `@hearthscale/app` alone, which holds
 *  types. The backend runs in an isolate that loads no Node built-in and
 *  no second file, as `pack` builds it: one module with everything else
 *  bundled in. */
function checkBackend(f: Findings, code: string, network: string[]): Address[] {
  const file = 'backend.js';
  const lineAt = lineReader(code);
  const facts = readCode(f, code, file);
  if (facts) {
    let outside = 0;
    for (const { name, index, form } of facts.imports) {
      if (name === '@hearthscale/app') continue;
      outside += 1;
      f.error(
        'imports',
        `${form === 'require' ? 'requires' : 'imports'} "${name}", which a backend cannot load: it has no Node built-ins, and hearthscale pack bundles what it imports`,
        file,
        lineAt(index),
      );
    }
    if (outside === 0) f.pass('imports', 'backend.js imports only @hearthscale/app');
    refuseDynamic(f, lineAt, file, facts);
  }
  return checkCodeAgainst(f, code, lineAt, file, network);
}

/** A view's entry: one module the platform runs in a sandboxed frame,
 *  which imports nothing but the MCP Apps SDK and reaches only the hosts
 *  `environment.network` declares. Its dynamic code passes: the view's
 *  policy allows no `'unsafe-eval'` and loads scripts only from the
 *  platform. */
function checkView(f: Findings, code: string, file: string, network: string[]): Address[] {
  const lineAt = lineReader(code);
  const facts = readCode(f, code, file);
  if (facts) {
    let outside = 0;
    for (const { name, index } of facts.imports) {
      if (name === VIEW_SDK) continue;
      outside += 1;
      f.error(
        'imports',
        `imports "${name}"; a view is one module that bundles what it uses and imports only ${VIEW_SDK}`,
        file,
        lineAt(index),
      );
    }
    if (outside === 0) f.pass('imports', `${file} imports only ${VIEW_SDK}`);
  }
  return checkCodeAgainst(f, code, lineAt, file, network);
}

/** The Node modules a bundled MCP server gets, in words. */
const SERVER_MODULE_WORDS = `${SERVER_BUILTINS.slice(0, -1).join(', ')} and ${SERVER_BUILTINS.at(-1)}`;

/** A bundled MCP server: one JavaScript file the platform runs in the
 *  app's environment, with the confined Node built-ins of
 *  `SERVER_BUILTINS` and no other. A connector's server also imports the
 *  MCP SDK and zod, which the platform lends it; an app's server bundles
 *  them into its file, as the platform lends them to no app. Its dynamic
 *  code passes: the fence keeps it to its package, its data folder and
 *  the hosts the manifest declares. */
function checkMcpServer(
  f: Findings,
  code: string,
  file: string,
  network: string[],
  connector: boolean,
): Address[] {
  const lent = (name: string) =>
    name.startsWith('@modelcontextprotocol/sdk') || name === 'zod' || name.startsWith('zod/');
  const lineAt = lineReader(code);
  const facts = readCode(f, code, file);
  if (facts) {
    let outside = 0;
    for (const { name, index, takes } of facts.imports) {
      const builtin = serverBuiltin(name);
      if (builtin) {
        if (builtin.refusal !== null) {
          outside += 1;
          f.error('imports', builtin.refusal, file, lineAt(index));
          continue;
        }
        for (const taken of takes) {
          const refused = serverExportRefusal(name, taken);
          if (refused === null) continue;
          outside += 1;
          f.error('imports', refused, file, lineAt(index));
        }
      } else if (lent(name) && !connector) {
        outside += 1;
        f.error(
          'imports',
          `imports "${name}", which an app's MCP server bundles: Hearthscale lends the MCP SDK and zod to a connector's server alone, so build ${file} with them inside`,
          file,
          lineAt(index),
        );
      } else if (!lent(name)) {
        outside += 1;
        f.error(
          'imports',
          connector
            ? `imports "${name}"; a connector's MCP server is one file, and may import @modelcontextprotocol/sdk, zod and the Node modules ${SERVER_MODULE_WORDS}`
            : `imports "${name}"; an app's MCP server is one file, and may import the Node modules ${SERVER_MODULE_WORDS}`,
          file,
          lineAt(index),
        );
      }
    }
    if (outside === 0) {
      f.pass(
        'imports',
        connector
          ? `${file} imports only the MCP SDK, zod and the Node modules a server gets`
          : `${file} imports only the Node modules a server gets`,
      );
    }
  }
  return checkCodeAgainst(f, code, lineAt, file, network);
}

/** One address a bundle or a web surface names: its host, its port, the
 *  scheme's own where the address names none, and the host as the
 *  address writes it. */
interface Address {
  host: string;
  port: number;
  shown: string;
}

/** The port each scheme an address may name takes when it names none. */
const DEFAULT_PORTS: Record<string, number> = {
  'http:': 80,
  'https:': 443,
  'ws:': 80,
  'wss:': 443,
};

/** Concealment and the network, over one bundle: an address the bundle
 *  reaches must be one `environment.network` declares. Answers every
 *  address the bundle names, in code or in text. */
function checkCodeAgainst(
  f: Findings,
  code: string,
  lineAt: Lines,
  file: string,
  network: string[],
): Address[] {
  const concealed: [RegExp, string][] = [
    [/\bString\.fromCharCode\s*\((?:\s*\d+\s*,){20,}/g, 'assembles text from character codes'],
    [/(?:\\x[0-9a-f]{2}){24,}/gi, 'hides text behind hexadecimal escapes'],
    [/\b(?:eval|Function)\s*\(\s*atob\(/g, 'runs decoded text'],
  ];
  for (const [find, what] of concealed) {
    for (const m of code.matchAll(find)) {
      f.error('code', `${what}; minified is fine, concealed is not`, file, lineAt(m.index));
    }
  }

  const named = new Map<string, Address>();
  const reached = new Map<string, { address: Address; line: number }>();
  for (const m of code.matchAll(/\b(https?|wss?):\/\/([a-z0-9.-]+)(?::(\d+))?/gi)) {
    const host = m[2]!.toLowerCase();
    if (NOT_NETWORK.has(host)) continue;
    const port = m[3] ? Number(m[3]) : DEFAULT_PORTS[`${m[1]!.toLowerCase()}:`]!;
    const address = { host, port, shown: m[3] ? `${host}:${m[3]}` : host };
    named.set(address.shown, address);
    if (!reached.has(address.shown) && reaches(code, m.index)) {
      reached.set(address.shown, { address, line: lineAt(m.index) });
    }
  }
  const undeclared = [...reached.values()].filter(({ address }) => !discloses(network, address));
  for (const { address, line } of undeclared) {
    f.error(
      'network',
      `reaches ${address.shown}, which "environment.network" does not list`,
      file,
      line,
    );
  }
  if (reached.size > 0 && undeclared.length === 0) {
    f.pass('network', `${file} reaches ${[...reached.keys()].join(', ')}, all declared`);
  }
  return [...named.values()];
}

/** The code before an address where the code loads or sends to it: the
 *  address of `fetch`, of an `XMLHttpRequest`'s `open`, of a `WebSocket`,
 *  an `EventSource`, `sendBeacon`, a dynamic `import()` and Node's `http`
 *  and `https` requests; a `src`, as an HTML attribute or a DOM property;
 *  a link element's `href`; and a CSS `url()` or `@import`. An address
 *  anywhere else, as in an error message, a comment or a page link, is
 *  text, which reaches nothing. */
const REACHES: RegExp[] = [
  /\bfetch\s*\(\s*$/,
  /\.open\s*\(\s*(["'`])[A-Za-z]+\1\s*,\s*$/,
  /\bnew\s+(?:WebSocket|EventSource)\s*\(\s*$/,
  /\bsendBeacon\s*\(\s*$/,
  /\bimport\s*\(\s*$/,
  /\bhttps?\.(?:get|request)\s*\(\s*$/,
  /\bsrc(?:set)?\s*=\s*$/,
  /<link\b[^<>]*\bhref\s*=\s*$/i,
  /\burl\(\s*$/,
  /@import\s+(?:url\(\s*)?$/,
];

/** Whether the code loads or sends to the address that starts at
 *  `index`: the text before it, without the quote that opens the address,
 *  ends in one of `REACHES`. */
function reaches(code: string, index: number): boolean {
  const before = code.slice(Math.max(0, index - 300), index).replace(/["'`]$/, '');
  return REACHES.some((reach) => reach.test(before));
}

/** Whether entries of `environment.network` cover an address, as the
 *  relay and a view's policy read them: `*` any host, a host itself, `*.`
 *  and a domain the hosts under that domain and never the domain itself,
 *  each on the port it names or else on any port. */
function discloses(patterns: string[], address: Address): boolean {
  return networkCovers(
    patterns.map((p) => p.toLowerCase()),
    address.host,
    address.port,
  );
}

/** The icon, the screenshots, the cover and the README as files in the
 *  repository at the tag, each checked to exist there. A theme names no
 *  icon in its archive, so `icon.svg` or `icon.png` at the repository root
 *  stands. */
async function readPictures(
  f: Findings,
  repo: GitHubRepo,
  tag: string,
  folder: string,
  iconName: Schemed | null,
): Promise<{ icon: Schemed; screenshots: string[]; cover?: string; readme: string }> {
  const within = (path: string) => (folder ? `${folder}/${path}` : path);
  const at = (path: string) => rawAddress(repo.full_name, tag, within(path));
  // The first of the names that is a file at the tag, as its address.
  const picture = async (candidates: string[]): Promise<string> => {
    for (const name of candidates) {
      const head = await fetch(at(name), { method: 'HEAD' });
      if (head.ok) {
        const length = Number(head.headers.get('content-length') ?? 0);
        if (length > MAX_ICON_BYTES) {
          f.error('pictures', `${name} weighs more than ${MAX_ICON_BYTES / 1024} KB`, name);
        }
        return at(name);
      }
    }
    f.error('pictures', `the repository holds no ${within(candidates.join(' or '))} at ${tag}`);
    return '';
  };
  let icon: Schemed;
  if (iconName === null) icon = await picture(['icon.svg', 'icon.png']);
  else if (typeof iconName === 'string') icon = await picture([iconName]);
  else icon = { light: await picture([iconName.light]), dark: await picture([iconName.dark]) };

  const readme = at('README.md');
  const head = await fetch(readme, { method: 'HEAD' });
  if (!head.ok) f.error('pictures', `the repository holds no README.md at ${tag}`);

  const screenshots: string[] = [];
  const shots = await folderAt(repo.full_name, within('screenshots'), tag);
  if (shots.status === 200 && Array.isArray(shots.body)) {
    const pictures = shots.body
      .filter((file) => file.type === 'file' && SCREENSHOT_TYPES.test(file.name))
      .sort((a, b) => a.name.localeCompare(b.name));
    if (pictures.length > MAX_SCREENSHOTS) {
      f.warning(
        'pictures',
        `screenshots/ holds ${pictures.length} pictures; the first ${MAX_SCREENSHOTS} are shown`,
      );
    }
    for (const file of pictures.slice(0, MAX_SCREENSHOTS)) {
      if (file.size > MAX_SCREENSHOT_BYTES) {
        f.warning(
          'pictures',
          `${file.name} weighs more than ${MAX_SCREENSHOT_BYTES / 1024 / 1024} MB and is not shown`,
          `screenshots/${file.name}`,
        );
        continue;
      }
      screenshots.push(at(`screenshots/${file.name}`));
    }
  }
  f.pass('pictures', `${screenshots.length} screenshots`);

  let cover: string | undefined;
  for (const name of COVER_NAMES) {
    const found = await fetch(at(name), { method: 'HEAD' });
    if (!found.ok) continue;
    if (Number(found.headers.get('content-length') ?? 0) > MAX_SCREENSHOT_BYTES) {
      f.warning(
        'pictures',
        `${name} weighs more than ${MAX_SCREENSHOT_BYTES / 1024 / 1024} MB and is not shown`,
        name,
      );
    } else {
      cover = at(name);
      f.pass('pictures', `the cover is ${name}`);
    }
    break;
  }
  return { icon, screenshots, ...(cover && { cover }), readme };
}
