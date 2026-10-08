import { createHash } from 'node:crypto';
import { parse } from 'acorn';
import { unzipSync } from 'fflate';
import {
  archiveFilter,
  checkThemeFiles,
  connectorServer,
  consentFacts,
  manifestKind,
  networkCovers,
  packageFilesOf,
  packageProblems,
  parseManifest,
  parseThemeManifest,
  perScheme,
  SERVER_BUILTINS,
  serverBuiltin,
  type Manifest,
  type ManifestKind,
  type MarketCapabilities,
  type MarketEntry,
  type MarketPackageEntry,
  type MarketThemeEntry,
  type Schemed,
  type ThemeManifest,
} from '@hearthscale/contract';
import type { ScanFinding } from '@hearthscale/db';
import { folderAt, rawAddress, type GitHubRelease, type GitHubRepo } from './github.js';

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

/** What one release asset may weigh before it is unpacked. */
const MAX_ASSET_BYTES = 64 * 1024 * 1024;
const MAX_ICON_BYTES = 256 * 1024;
const MAX_SCREENSHOT_BYTES = 2 * 1024 * 1024;
const MAX_SCREENSHOTS = 10;
const SCREENSHOT_TYPES = /\.(png|jpe?g|webp)$/i;

/** Hosts a bundle names that reach nothing: namespaces, and this machine. */
const NOT_NETWORK = new Set(['www.w3.org', 'localhost', '127.0.0.1', '0.0.0.0']);

/** The one module a view imports by name: the MCP Apps SDK, which the
 *  document a view runs in maps to the platform's own copy. */
const VIEW_SDK = '@modelcontextprotocol/ext-apps';

/** What each kind is, in the words of the scan's report. */
const KIND_WORDS: Record<ManifestKind, string> = {
  app: 'an app: it shows surfaces',
  headless: 'a headless app: it shows no surface, and its tools, skills or agent serve other apps',
  connector: 'a connector: it holds MCP servers and nothing else',
};

interface ScanInput {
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

interface ScanResult {
  findings: ScanFinding[];
  passed: boolean;
  /** The package the archive names, known once its manifest parsed. */
  named: { id: string; kind: MarketEntry['kind'] } | null;
  /** The entry as the catalogue would list it, when the scan passed. */
  entry: MarketEntry | null;
}

class Findings {
  readonly list: ScanFinding[] = [];
  error(section: ScanFinding['section'], message: string, file?: string, line?: number): void {
    this.list.push({
      section,
      level: 'error',
      message,
      ...(file && { file }),
      ...(line && { line }),
    });
  }
  warning(section: ScanFinding['section'], message: string, file?: string, line?: number): void {
    this.list.push({
      section,
      level: 'warning',
      message,
      ...(file && { file }),
      ...(line && { line }),
    });
  }
  pass(section: ScanFinding['section'], message: string): void {
    this.list.push({ section, level: 'pass', message });
  }
  get failed(): boolean {
    return this.list.some((f) => f.level === 'error');
  }
}

/** The 1-based line a character index falls on. */
const lineAt = (text: string, index: number) => text.slice(0, index).split('\n').length;

export async function scanAsset(input: ScanInput): Promise<ScanResult> {
  const f = new Findings();
  const { repo, release, asset, folder } = input;
  const tag = release.tag_name;

  // ---- The archive ------------------------------------------------------
  if (asset.size > MAX_ASSET_BYTES) {
    f.error('archive', `${asset.name} weighs ${asset.size} bytes, over ${MAX_ASSET_BYTES}`);
    return { findings: f.list, passed: false, named: null, entry: null };
  }
  const response = await fetch(asset.browser_download_url, {
    headers: { 'user-agent': 'hearthscale-registry' },
  });
  if (!response.ok) {
    f.error('archive', `${asset.name} could not be downloaded: ${response.status}`);
    return { findings: f.list, passed: false, named: null, entry: null };
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  // GitHub's download host serves a replaced asset a little after the
  // release names it; the throw leaves no scan behind, so the next check
  // reads the release again.
  if (bytes.length !== asset.size) {
    throw new Error(
      `the download of ${asset.name} is ${bytes.length} bytes and the release names ${asset.size}; not settled yet`,
    );
  }
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, { filter: archiveFilter() });
  } catch (e) {
    f.error('archive', e instanceof Error ? e.message : String(e));
    return { findings: f.list, passed: false, named: null, entry: null };
  }
  for (const name of Object.keys(files)) if (name.endsWith('/')) delete files[name];
  f.pass('archive', `${Object.keys(files).length} files, ${bytes.length} bytes, sha256 ${sha256}`);

  const text = (name: string) => Buffer.from(files[name]!).toString('utf8');
  const common = {
    url: asset.browser_download_url,
    sha256,
    bytes: bytes.length,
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
  if (!files['app.json'] && files['manifest.json']) {
    const manifest = readTheme(f, text('manifest.json'), tag);
    if (!manifest) return { findings: f.list, passed: false, named: null, entry: null };
    const named = { id: manifest.id, kind: 'theme' as const };
    f.pass('manifest', 'the package is a theme: it holds manifest.json and no app.json');
    for (const problem of checkThemeFiles(Object.keys(files), text)) {
      const m = /^([^:]+):(?:(\d+):)? (.*)$/.exec(problem)!;
      f.error('theme', m[3]!, m[1]!, m[2] ? Number(m[2]) : undefined);
    }
    const held = (name: string) => Object.keys(files).some((n) => n.startsWith(`${name}/`));
    const axes = {
      shape: Boolean(files['theme.css']),
      light: Boolean(files['light.css']),
      dark: Boolean(files['dark.css']),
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
    const entry: MarketThemeEntry = {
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
  if (!files['app.json']) {
    f.error('manifest', 'no app.json and no manifest.json at the archive root');
    return { findings: f.list, passed: false, named: null, entry: null };
  }
  const manifest = readApp(f, text('app.json'), tag);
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

  const held = packageFilesOf(files);
  for (const problem of packageProblems(manifest, held)) f.error('manifest', problem);
  const network = manifest.environment?.network ?? [];
  // Every host the package's code names, against which each host it
  // declares is weighed.
  const mentioned: Address[] = [];
  const scanned = (addresses: Address[]) => mentioned.push(...addresses);
  if (files['backend.js']) scanned(checkBackend(f, text('backend.js'), network));
  for (const view of packagedViews(manifest)) {
    if (files[view]) scanned(checkView(f, text(view), view, network));
  }
  for (const server of manifest.mcp ?? []) {
    if ('url' in server) {
      f.pass('network', `talks to the MCP server at ${server.url}, a consent fact of its own`);
    } else if (files[server.entry]) {
      scanned(checkMcpServer(f, text(server.entry), server.entry, network, kind === 'connector'));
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
      if (!files[name]) {
        f.error('pictures', `the archive holds no ${name}`, name);
      } else if (files[name]!.length > MAX_ICON_BYTES) {
        f.error('pictures', `${name} weighs more than ${MAX_ICON_BYTES / 1024} KB`, name);
      }
    }
  }
  const pictures = await readPictures(f, repo, tag, folder, manifest.icon ?? null);

  if (f.failed) return { findings: f.list, passed: false, named, entry: null };
  const facts = await consentFacts(manifest, held);
  f.pass('manifest', `${facts.length} consent facts`);
  const capabilities = capabilitiesOf(manifest);
  const entry: MarketPackageEntry = {
    kind,
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    api: manifest.api,
    description: manifest.description,
    categories: manifest.categories!,
    payment: manifest.payment!,
    author: manifest.author ?? repo.owner.login,
    ...common,
    ...pictures,
    facts,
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

/** Whether a callee is `eval`, by its name or as a member of a global
 *  object. */
const callsEval = (callee: Syntax) =>
  isName(callee, 'eval') ||
  (callee.type === 'MemberExpression' &&
    !callee.computed &&
    isName(callee.property, 'eval') &&
    ['globalThis', 'global', 'window', 'self'].some((name) => isName(callee.object, name)));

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
      } else if (node.type === 'CallExpression' && callsEval(callee)) {
        facts.dynamic.push({ what: 'calls eval', index: node.start });
      } else if (isName(callee, 'Function')) {
        facts.dynamic.push({ what: 'builds a function from a string', index: node.start });
      }
    }
    for (const child of Object.values(node)) {
      if (typeof child === 'object' && child !== null) stack.push(child);
    }
  }
  facts.imports.sort((a, b) => a.index - b.index);
  facts.dynamic.sort((a, b) => a.index - b.index);
  return facts;
}

/** An error for each piece of dynamic code, which an app's backend may
 *  not hold. */
function refuseDynamic(f: Findings, code: string, file: string, facts: CodeFacts): void {
  for (const { what, index } of facts.dynamic) {
    f.error(
      'code',
      `${what}; code that runs is the code that was scanned`,
      file,
      lineAt(code, index),
    );
  }
}

/** What `backend.js` may import: `@hearthscale/app` alone, which holds
 *  types. The backend runs in an isolate that loads no Node built-in and
 *  no second file, as `pack` builds it: one module with everything else
 *  bundled in. */
function checkBackend(f: Findings, code: string, network: string[]): Address[] {
  const file = 'backend.js';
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
        lineAt(code, index),
      );
    }
    if (outside === 0) f.pass('imports', 'backend.js imports only @hearthscale/app');
    refuseDynamic(f, code, file, facts);
  }
  return checkCodeAgainst(f, code, file, network);
}

/** A view's entry: one module the platform runs in a sandboxed frame,
 *  which imports nothing but the MCP Apps SDK and reaches only the hosts
 *  `environment.network` declares. Its dynamic code passes: the view's
 *  policy allows no `'unsafe-eval'` and loads scripts only from the
 *  platform. */
function checkView(f: Findings, code: string, file: string, network: string[]): Address[] {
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
        lineAt(code, index),
      );
    }
    if (outside === 0) f.pass('imports', `${file} imports only ${VIEW_SDK}`);
  }
  return checkCodeAgainst(f, code, file, network);
}

/** The Node modules a bundled MCP server gets, in words. */
const SERVER_MODULE_WORDS = `${SERVER_BUILTINS.slice(0, -1).join(', ')} and ${SERVER_BUILTINS.at(-1)}`;

/** The names each module of `SERVER_BUILTINS` exports to a bundled MCP
 *  server beside its default export, as the platform's runtime gives them
 *  (`OFFERED` in `apps/platform/jshost/src/servers/modules.rs`, copied
 *  exactly): an import of any other name fails when the module links. */
const SERVER_EXPORTS: Record<string, readonly string[]> = {
  process: [
    'env',
    'argv',
    'platform',
    'exitCode',
    'stdin',
    'stdout',
    'stderr',
    'cwd',
    'exit',
    'nextTick',
  ],
  buffer: ['Buffer'],
  path: [
    'sep',
    'delimiter',
    'resolve',
    'normalize',
    'isAbsolute',
    'join',
    'relative',
    'toNamespacedPath',
    'dirname',
    'basename',
    'extname',
    'format',
    'parse',
    'posix',
    'win32',
  ],
  os: ['homedir'],
  crypto: ['createHash'],
  fs: [
    'constants',
    'promises',
    'readFileSync',
    'writeFileSync',
    'appendFileSync',
    'mkdirSync',
    'renameSync',
    'rmSync',
    'unlinkSync',
    'rmdirSync',
    'statSync',
    'lstatSync',
    'readdirSync',
    'accessSync',
    'existsSync',
  ],
  'fs/promises': [
    'constants',
    'readFile',
    'writeFile',
    'appendFile',
    'mkdir',
    'rename',
    'rm',
    'unlink',
    'rmdir',
    'stat',
    'lstat',
    'readdir',
    'access',
    'open',
  ],
};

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
  const facts = readCode(f, code, file);
  if (facts) {
    let outside = 0;
    for (const { name, index, takes } of facts.imports) {
      const builtin = serverBuiltin(name);
      if (builtin) {
        if (builtin.refusal !== null) {
          outside += 1;
          f.error('imports', builtin.refusal, file, lineAt(code, index));
          continue;
        }
        const given = SERVER_EXPORTS[name.startsWith('node:') ? name.slice('node:'.length) : name];
        for (const taken of takes) {
          if (taken === 'default' || given?.includes(taken)) continue;
          outside += 1;
          f.error(
            'imports',
            `The requested module '${name}' does not provide an export named '${taken}'`,
            file,
            lineAt(code, index),
          );
        }
      } else if (lent(name) && !connector) {
        outside += 1;
        f.error(
          'imports',
          `imports "${name}", which an app's MCP server bundles: Hearthscale lends the MCP SDK and zod to a connector's server alone, so build ${file} with them inside`,
          file,
          lineAt(code, index),
        );
      } else if (!lent(name)) {
        outside += 1;
        f.error(
          'imports',
          connector
            ? `imports "${name}"; a connector's MCP server is one file, and may import @modelcontextprotocol/sdk, zod and the Node modules ${SERVER_MODULE_WORDS}`
            : `imports "${name}"; an app's MCP server is one file, and may import the Node modules ${SERVER_MODULE_WORDS}`,
          file,
          lineAt(code, index),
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
  return checkCodeAgainst(f, code, file, network);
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
function checkCodeAgainst(f: Findings, code: string, file: string, network: string[]): Address[] {
  const concealed: [RegExp, string][] = [
    [/\bString\.fromCharCode\s*\((?:\s*\d+\s*,){20,}/g, 'assembles text from character codes'],
    [/(?:\\x[0-9a-f]{2}){24,}/gi, 'hides text behind hexadecimal escapes'],
    [/\b(?:eval|Function)\s*\(\s*atob\(/g, 'runs decoded text'],
  ];
  for (const [find, what] of concealed) {
    for (const m of code.matchAll(find)) {
      f.error('code', `${what}; minified is fine, concealed is not`, file, lineAt(code, m.index));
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
      reached.set(address.shown, { address, line: lineAt(code, m.index) });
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

/** The icon, the screenshots and the README as files in the repository at
 *  the tag, each checked to exist there. A theme names no icon in its
 *  archive, so `icon.svg` or `icon.png` at the repository root stands. */
async function readPictures(
  f: Findings,
  repo: GitHubRepo,
  tag: string,
  folder: string,
  iconName: Schemed | null,
): Promise<{ icon: Schemed; screenshots: string[]; readme: string }> {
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
  return { icon, screenshots, readme };
}
