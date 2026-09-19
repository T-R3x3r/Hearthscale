import { createHash } from 'node:crypto';
import { builtinModules } from 'node:module';
import { unzipSync } from 'fflate';
import {
  ARCHIVE_LIMITS,
  THEME_FOLDERS,
  THEME_SHEETS,
  consentedFacts,
  escapingPath,
  isPlugin,
  lintThemeSheet,
  parseAppManifest,
  parseThemeManifest,
  type AppManifest,
  type MarketPackageEntry,
  type MarketThemeEntry,
  type ThemeManifest,
} from '@hearthscale/contract';
import type { ScanFinding } from '@hearthscale/db';
import { folderAt, rawAddress, type GitHubRelease, type GitHubRepo } from './github.js';

/**
 * The scan (`docs/launch/13-marketplace.md` D6): one zip of a release,
 * read as the built code the machine will run, against the archive rules,
 * the manifest, the imports it may take, the code it may not run, the
 * hosts it discloses, concealment, and the pictures and text beside it in
 * the repository at the tag — in the package's own folder where the
 * repository holds several. An error withholds the version; a warning is
 * shown and lets it through. Nothing a publisher wrote is executed.
 */

/** What one release asset may weigh before it is unpacked. */
const MAX_ASSET_BYTES = 64 * 1024 * 1024;
const MAX_ICON_BYTES = 256 * 1024;
const MAX_SCREENSHOT_BYTES = 2 * 1024 * 1024;
const MAX_SCREENSHOTS = 5;
const SCREENSHOT_TYPES = /\.(png|jpe?g|webp)$/i;

/** Hosts a bundle names that reach nothing: namespaces, and this machine. */
const NOT_NETWORK = new Set(['www.w3.org', 'localhost', '127.0.0.1', '0.0.0.0']);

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
  verified?: { repo?: string; at: string } | undefined;
}

export interface ScanResult {
  findings: ScanFinding[];
  passed: boolean;
  /** The id the release names, known once the manifest parsed. */
  id: string | null;
  /** The entry as the catalogue would list it, when the scan passed. */
  entry: MarketPackageEntry | MarketThemeEntry | null;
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
    return { findings: f.list, passed: false, id: null, entry: null };
  }
  const response = await fetch(asset.browser_download_url, {
    headers: { 'user-agent': 'hearthscale-registry' },
  });
  if (!response.ok) {
    f.error('archive', `${asset.name} could not be downloaded: ${response.status}`);
    return { findings: f.list, passed: false, id: null, entry: null };
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length !== asset.size) {
    // GitHub's download host serves a replaced asset a little after the
    // release names it; the next check reads it again.
    f.error(
      'archive',
      `the download is ${bytes.length} bytes and the release names ${asset.size}; not settled yet`,
    );
    return { findings: f.list, passed: false, id: null, entry: null };
  }
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  let files: Record<string, Uint8Array>;
  try {
    files = unpack(bytes);
  } catch (e) {
    f.error('archive', e instanceof Error ? e.message : String(e));
    return { findings: f.list, passed: false, id: null, entry: null };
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
      ...(input.verified && { verified: input.verified }),
    },
    publishedAt: input.firstPublished,
    updatedAt: release.published_at,
  };
  if (!repo.license)
    f.error('manifest', 'the repository carries no LICENSE file GitHub recognises');

  // ---- A theme ----------------------------------------------------------
  if (!files['app.json'] && files['manifest.json']) {
    const manifest = readTheme(f, text('manifest.json'), tag);
    if (!manifest) return { findings: f.list, passed: false, id: null, entry: null };
    const allowed = new Set<string>(['manifest.json', ...THEME_SHEETS]);
    for (const name of Object.keys(files)) {
      const folder = name.split('/')[0] ?? '';
      if (!allowed.has(name) && !(THEME_FOLDERS as readonly string[]).includes(folder)) {
        f.error('theme', `"${name}" is not a file a theme holds`, name);
      }
    }
    for (const sheet of THEME_SHEETS) {
      if (!files[sheet]) continue;
      for (const problem of lintThemeSheet(sheet, text(sheet))) {
        const m = /^([^:]+):(\d+): (.*)$/.exec(problem);
        f.error('theme', m ? m[3]! : problem, sheet, m ? Number(m[2]) : undefined);
      }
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
    if (f.failed) return { findings: f.list, passed: false, id: manifest.id, entry: null };
    return {
      findings: f.list,
      passed: true,
      id: manifest.id,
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
    return { findings: f.list, passed: false, id: null, entry: null };
  }
  const manifest = readApp(f, text('app.json'), tag);
  if (!manifest) return { findings: f.list, passed: false, id: null, entry: null };

  if (files['backend.js']) checkBackend(f, text('backend.js'), manifest);
  if (files['ui.js']) checkUi(f, text('ui.js'), manifest);
  if (!files['backend.js'] && !files['ui.js']) {
    f.error('imports', 'the archive holds neither backend.js nor ui.js');
  }

  if (manifest.icon === undefined) {
    f.error('pictures', 'the manifest names no icon; a listing needs icon.svg or icon.png');
  } else if (!files[manifest.icon]) {
    f.error('pictures', `the archive holds no ${manifest.icon}`, manifest.icon);
  } else if (files[manifest.icon]!.length > MAX_ICON_BYTES) {
    f.error(
      'pictures',
      `${manifest.icon} weighs more than ${MAX_ICON_BYTES / 1024} KB`,
      manifest.icon,
    );
  }
  const pictures = await readPictures(f, repo, tag, folder, manifest.icon ?? null);

  if (f.failed) return { findings: f.list, passed: false, id: manifest.id, entry: null };
  const facts = consentedFacts(manifest);
  f.pass('manifest', `${facts.length} consent facts`);
  return {
    findings: f.list,
    passed: true,
    id: manifest.id,
    entry: {
      kind: isPlugin(manifest) ? 'plugin' : 'app',
      id: manifest.id,
      name: manifest.name,
      version: manifest.version,
      api: manifest.api,
      description: manifest.description!,
      categories: manifest.categories!,
      payment: manifest.payment!,
      author: manifest.author ?? repo.owner.login,
      ...common,
      ...pictures,
      facts,
    },
  };
}

/** One `unzipSync` pass, capped from inside the filter. */
function unpack(bytes: Uint8Array): Record<string, Uint8Array> {
  const names = new Set<string>();
  let total = 0;
  return unzipSync(bytes, {
    filter: ({ name, originalSize }) => {
      total += originalSize;
      if (total > ARCHIVE_LIMITS.bytes) {
        throw new Error(
          `the archive unpacks to more than ${ARCHIVE_LIMITS.bytes / 1024 / 1024} MB`,
        );
      }
      if (names.size >= ARCHIVE_LIMITS.entries) {
        throw new Error(`the archive holds more than ${ARCHIVE_LIMITS.entries} entries`);
      }
      if (names.has(name)) throw new Error(`the archive names "${name}" twice`);
      names.add(name);
      if (escapingPath(name)) throw new Error(`the archive holds the path "${name}"`);
      return true;
    },
  });
}

function readApp(f: Findings, json: string, tag: string): AppManifest | null {
  let manifest: AppManifest;
  try {
    manifest = parseAppManifest(JSON.parse(json));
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
  if (!manifest.description) f.error('manifest', 'a listing needs a "description"', 'app.json');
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
function checkBackend(f: Findings, code: string, manifest: AppManifest): void {
  const file = 'backend.js';
  for (const m of code.matchAll(/\brequire\(\s*(['"])([^'"]+)\1\s*\)/g)) {
    const name = m[2]!;
    if (name.startsWith('.') || name === '@hearthscale/app' || NODE_MODULES.has(name)) continue;
    f.error(
      'imports',
      `requires "${name}"; a backend may require @hearthscale/app and Node's own modules`,
      file,
      lineAt(code, m.index),
    );
  }
  f.pass('imports', 'backend.js requires only @hearthscale/app and Node');
  checkCode(f, code, file, manifest);
}

/** What `ui.js` may import: nothing outside the archive. */
function checkUi(f: Findings, code: string, manifest: AppManifest): void {
  const file = 'ui.js';
  for (const m of code.matchAll(/\b(?:import|export)\b[^'";]*?\bfrom\s*(['"])([^'"]+)\1/g)) {
    if (!m[2]!.startsWith('.') && !m[2]!.startsWith('/')) {
      f.error(
        'imports',
        `imports "${m[2]}"; a page bundles what it uses`,
        file,
        lineAt(code, m.index),
      );
    }
  }
  checkCode(f, code, file, manifest);
}

/** Dynamic code, the network, and concealment, over one bundle. */
function checkCode(f: Findings, code: string, file: string, manifest: AppManifest): void {
  const dynamic: [RegExp, string][] = [
    [/\beval\s*\(/g, 'calls eval'],
    [/\bnew\s+Function\s*\(/g, 'builds a function from a string'],
    [/\brequire\(\s*(['"])(?:node:)?vm\1\s*\)/g, 'requires the vm module'],
    [/\brequire\(\s*[^'")\s]/g, 'requires a computed name'],
    [/\bimport\(\s*[^'")\s]/g, 'imports a computed name'],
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

  const disclosed = manifest.disclosures.network;
  const named = new Map<string, number>();
  for (const m of code.matchAll(/\b(?:https?|wss?):\/\/([a-z0-9.-]+)(?::\d+)?/gi)) {
    const host = m[1]!.toLowerCase();
    if (NOT_NETWORK.has(host) || named.has(host)) continue;
    named.set(host, lineAt(code, m.index));
  }
  for (const [host, line] of named) {
    if (!discloses(disclosed, host)) {
      f.error('network', `names ${host}, which "disclosures.network" does not list`, file, line);
    }
  }
  for (const pattern of disclosed) {
    if (![...named.keys()].some((host) => discloses([pattern], host))) {
      f.warning('network', `discloses ${pattern}, which ${file} never names`, file);
    }
  }
  if (named.size > 0 && ![...named.keys()].some((h) => !discloses(disclosed, h))) {
    f.pass('network', `${file} names ${[...named.keys()].join(', ')}, all disclosed`);
  }
}

/** Whether a disclosure pattern — a host, or `*.` and a domain — covers a
 *  host the code names. */
function discloses(patterns: string[], host: string): boolean {
  return patterns.some((p) => {
    const pattern = p.toLowerCase();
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
  iconName: string | null,
): Promise<{ icon: string; screenshots: string[]; readme: string }> {
  const within = (path: string) => (folder ? `${folder}/${path}` : path);
  const at = (path: string) => rawAddress(repo.full_name, tag, within(path));
  let icon = '';
  const candidates = iconName ? [iconName] : ['icon.svg', 'icon.png'];
  for (const name of candidates) {
    const head = await fetch(at(name), { method: 'HEAD' });
    if (head.ok) {
      const length = Number(head.headers.get('content-length') ?? 0);
      if (length > MAX_ICON_BYTES) {
        f.error('pictures', `${name} weighs more than ${MAX_ICON_BYTES / 1024} KB`, name);
      }
      icon = at(name);
      break;
    }
  }
  if (!icon) {
    f.error('pictures', `the repository holds no ${within(candidates.join(' or '))} at ${tag}`);
  }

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
