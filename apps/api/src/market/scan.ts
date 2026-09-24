import { createHash } from 'node:crypto';
import { builtinModules } from 'node:module';
import { unzipSync } from 'fflate';
import {
  archiveFilter,
  checkThemeFiles,
  consentFacts,
  isPlugin,
  packageFilesOf,
  packageProblems,
  parseConnectorManifest,
  parseManifest,
  parseThemeManifest,
  perScheme,
  type ConnectorManifest,
  type Manifest,
  type MarketCapabilities,
  type MarketConnectorEntry,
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
 * allows, concealment, and the pictures
 * and text beside it in the repository at the tag — in the package's own
 * folder where the repository holds several. An error withholds the version;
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
  named: { id: string; kind: MarketPackageEntry['kind'] | 'theme' | 'connector' } | null;
  /** The entry as the catalogue would list it, when the scan passed. */
  entry: MarketPackageEntry | MarketThemeEntry | MarketConnectorEntry | null;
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

  // ---- A connector --------------------------------------------------
  if (!files['app.json'] && files['connector.json']) {
    const manifest = readConnector(f, text('connector.json'), tag);
    if (!manifest) return { findings: f.list, passed: false, named: null, entry: null };
    const named = { id: manifest.id, kind: 'connector' as const };
    if (!files[manifest.entry]) {
      f.error('manifest', `the archive holds no ${manifest.entry}`, manifest.entry);
    } else {
      checkConnectorCode(f, text(manifest.entry), manifest.entry, manifest.endpoints ?? []);
    }
    let icon: Schemed | undefined;
    if (manifest.icon !== undefined) {
      const { light, dark } = perScheme(manifest.icon);
      for (const name of new Set([light, dark])) {
        if (!files[name]) f.error('pictures', `the archive holds no ${name}`, name);
        else if (files[name]!.length > MAX_ICON_BYTES) {
          f.error('pictures', `${name} weighs more than ${MAX_ICON_BYTES / 1024} KB`, name);
        }
      }
      const at = (path: string) =>
        rawAddress(repo.full_name, tag, folder ? `${folder}/${path}` : path);
      icon = light === dark ? at(light) : { light: at(light), dark: at(dark) };
    }
    if (f.failed) return { findings: f.list, passed: false, named, entry: null };
    return {
      findings: f.list,
      passed: true,
      named,
      entry: {
        kind: 'connector',
        id: manifest.id,
        name: manifest.name,
        description: manifest.description,
        homepage: manifest.homepage ?? repo.html_url,
        ...(icon && { icon }),
        source: { publisher: repo.owner.login, repo: repo.full_name },
        publishedAt: input.firstPublished,
        updatedAt: release.published_at,
        artifact: {
          version: manifest.version,
          url: asset.browser_download_url,
          sha256,
          bytes: bytes.length,
          license: manifest.license ?? common.license,
          entry: manifest.entry,
          ...(manifest.endpoints && { endpoints: manifest.endpoints }),
          ...(manifest.env && { env: manifest.env }),
        },
      },
    };
  }

  // ---- A theme ----------------------------------------------------------
  if (!files['app.json'] && files['manifest.json']) {
    const manifest = readTheme(f, text('manifest.json'), tag);
    if (!manifest) return { findings: f.list, passed: false, named: null, entry: null };
    const named = { id: manifest.id, kind: 'theme' as const };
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
    return {
      findings: f.list,
      passed: true,
      named,
      entry: {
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
      },
    };
  }

  // ---- An app or a plugin -------------------------------------------
  if (!files['app.json']) {
    f.error('manifest', 'no app.json and no manifest.json at the archive root');
    return { findings: f.list, passed: false, named: null, entry: null };
  }
  const manifest = readApp(f, text('app.json'), tag);
  if (!manifest) return { findings: f.list, passed: false, named: null, entry: null };
  const named = {
    id: manifest.id,
    kind: isPlugin(manifest) ? ('plugin' as const) : ('app' as const),
  };

  const held = packageFilesOf(files);
  for (const problem of packageProblems(manifest, held)) f.error('manifest', problem);
  if (files['backend.js']) checkBackend(f, text('backend.js'), manifest);
  if (files['ui.js']) checkUi(f, text('ui.js'), manifest);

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
  return {
    findings: f.list,
    passed: true,
    named,
    entry: {
      kind: named.kind,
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
    },
  };
}

/** What a package offers other apps, as the catalogue indexes it before
 *  an install: each offered tool's first sentence, the views, the count
 *  of skills folders. Absent when it offers nothing. */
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
  const views = (manifest.capabilities?.views ?? []).map((v) => ({ id: v.id, title: v.title }));
  const skills = manifest.capabilities?.skills?.length ?? 0;
  if (tools.length === 0 && views.length === 0 && skills === 0) return undefined;
  return { tools, views, skills };
}

function readConnector(f: Findings, json: string, tag: string): ConnectorManifest | null {
  let manifest: ConnectorManifest;
  try {
    manifest = parseConnectorManifest(JSON.parse(json));
  } catch (e) {
    f.error('manifest', e instanceof Error ? e.message : String(e), 'connector.json');
    return null;
  }
  if (manifest.version !== tag) {
    f.error(
      'manifest',
      `the release tag is "${tag}" and the connector's version is "${manifest.version}"`,
      'connector.json',
    );
  }
  return manifest;
}

/** What a connector's entry may import: the MCP SDK, zod and Node's own
 *  modules. Nothing that starts a program is allowed: the entry is the
 *  server, and the platform runs it on its own Node. */
function checkConnectorCode(f: Findings, code: string, file: string, endpoints: string[]): void {
  const allowed = (name: string) =>
    name.startsWith('.') ||
    name.startsWith('@modelcontextprotocol/sdk') ||
    name === 'zod' ||
    name.startsWith('zod/') ||
    NODE_MODULES.has(name);
  const imports =
    /\b(?:import|export)\b[^'";]*?\bfrom\s*(['"])([^'"]+)\1|\bimport\s*(['"])([^'"]+)\3|\brequire\(\s*(['"])([^'"]+)\5\s*\)/g;
  let outside = 0;
  for (const m of code.matchAll(imports)) {
    const name = m[2] ?? m[4] ?? m[6]!;
    if (allowed(name)) continue;
    outside += 1;
    f.error(
      'imports',
      `imports "${name}"; a connector may import @modelcontextprotocol/sdk, zod and Node's own modules`,
      file,
      lineAt(code, m.index),
    );
  }
  if (outside === 0) f.pass('imports', `${file} imports only the MCP SDK, zod and Node`);
  for (const m of code.matchAll(/\b(child_process|npx|uvx)\b/g)) {
    f.error(
      'code',
      `names ${m[1]}; a connector runs as the platform's own program and starts none`,
      file,
      lineAt(code, m.index),
    );
  }
  checkCodeAgainst(f, code, file, endpoints);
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

/** Node's own modules, with and without the `node:` prefix. */
const NODE_MODULES = new Set(builtinModules.flatMap((m) => [m, `node:${m}`]));

/** What `backend.js` may require: the app SDK and Node's own modules. */
function checkBackend(f: Findings, code: string, manifest: Manifest): void {
  const file = 'backend.js';
  let outside = 0;
  for (const m of code.matchAll(/\brequire\(\s*(['"])([^'"]+)\1\s*\)/g)) {
    const name = m[2]!;
    if (name.startsWith('.') || name === '@hearthscale/app' || NODE_MODULES.has(name)) continue;
    outside += 1;
    f.error(
      'imports',
      `requires "${name}"; a backend may require @hearthscale/app and Node's own modules`,
      file,
      lineAt(code, m.index),
    );
  }
  if (outside === 0) f.pass('imports', 'backend.js requires only @hearthscale/app and Node');
  checkCode(f, code, file, manifest);
}

/** What `ui.js` may import: nothing outside the archive. */
function checkUi(f: Findings, code: string, manifest: Manifest): void {
  const file = 'ui.js';
  const imports =
    /\b(?:import|export)\b[^'";]*?\bfrom\s*(['"])([^'"]+)\1|\bimport\s*(['"])([^'"]+)\3/g;
  for (const m of code.matchAll(imports)) {
    const name = m[2] ?? m[4]!;
    if (!name.startsWith('.') && !name.startsWith('/')) {
      f.error(
        'imports',
        `imports "${name}"; a page bundles what it uses`,
        file,
        lineAt(code, m.index),
      );
    }
  }
  checkCode(f, code, file, manifest);
}

/** Dynamic code, the network, and concealment, over one bundle. */
function checkCode(f: Findings, code: string, file: string, manifest: Manifest): void {
  checkCodeAgainst(f, code, file, manifest.environment?.network ?? []);
}

/** The same checks against the hosts a folder discloses. */
function checkCodeAgainst(f: Findings, code: string, file: string, disclosed: string[]): void {
  const dynamic: [RegExp, string][] = [
    [/\beval\s*\(/g, 'calls eval'],
    [/\bnew\s+Function\s*\(/g, 'builds a function from a string'],
    [/\brequire\(\s*(['"])(?:node:)?vm\1\s*\)/g, 'requires the vm module'],
    [/\brequire\(\s*[^'")\s]/g, 'requires a computed name'],
    [/\bimport\(/g, 'imports at run time'],
  ];
  for (const [find, what] of dynamic) {
    for (const m of code.matchAll(find)) {
      f.error(
        'code',
        `${what}; code that runs is the code that was scanned`,
        file,
        lineAt(code, m.index),
      );
    }
  }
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

  const named = new Map<string, number>();
  for (const m of code.matchAll(/\b(?:https?|wss?):\/\/([a-z0-9.-]+)(?::\d+)?/gi)) {
    const host = m[1]!.toLowerCase();
    if (NOT_NETWORK.has(host) || named.has(host)) continue;
    named.set(host, lineAt(code, m.index));
  }
  for (const [host, line] of named) {
    if (!discloses(disclosed, host)) {
      f.error('network', `names ${host}, which "environment.network" does not list`, file, line);
    }
  }
  for (const pattern of disclosed) {
    if (![...named.keys()].some((host) => discloses([pattern], host))) {
      f.warning('network', `allows ${pattern}, which ${file} never names`, file);
    }
  }
  if (named.size > 0 && ![...named.keys()].some((h) => !discloses(disclosed, h))) {
    f.pass('network', `${file} names ${[...named.keys()].join(', ')}, all disclosed`);
  }
}

/** Whether an allowed host — a host with an optional port, or `*.` and a
 *  domain — covers a host the code names. */
function discloses(patterns: string[], host: string): boolean {
  return patterns.some((p) => {
    const pattern = p.toLowerCase().replace(/:\d+$/, '');
    return pattern.startsWith('*.')
      ? host === pattern.slice(2) || host.endsWith(pattern.slice(1))
      : host === pattern;
  });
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
