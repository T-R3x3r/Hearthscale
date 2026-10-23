import { config } from '../config.js';

/**
 * What the registry reads from GitHub: a repository, its latest release,
 * its releases page by page, a folder's listing at a tag, one user, and
 * one organization's public members. Every call carries the api's own token where one is set and a
 * conditional header where the caller holds an `ETag`; a `304` costs
 * nothing against the limit.
 */

const API = 'https://api.github.com';

interface GitHubAnswer<T> {
  status: number;
  etag: string | null;
  body: T | null;
}

async function call<T>(path: string, etag?: string | null): Promise<GitHubAnswer<T>> {
  const response = await fetch(`${API}${path}`, {
    headers: {
      accept: 'application/vnd.github+json',
      'user-agent': 'hearthscale-registry',
      'x-github-api-version': '2022-11-28',
      ...(config.github.token && { authorization: `Bearer ${config.github.token}` }),
      ...(etag && { 'if-none-match': etag }),
    },
  });
  const status = response.status;
  const gotEtag = response.headers.get('etag');
  if (status === 304 || status === 204) return { status, etag: gotEtag, body: null };
  const text = await response.text();
  return { status, etag: gotEtag, body: text ? (JSON.parse(text) as T) : null };
}

export interface GitHubRepo {
  full_name: string;
  private: boolean;
  html_url: string;
  owner: { login: string; type: 'User' | 'Organization' };
  license: { spdx_id: string } | null;
}

export interface GitHubRelease {
  tag_name: string;
  published_at: string;
  assets: {
    name: string;
    browser_download_url: string;
    size: number;
    updated_at: string;
    download_count: number;
  }[];
}

interface GitHubFile {
  name: string;
  type: 'file' | 'dir' | 'symlink' | 'submodule';
  size: number;
  download_url: string | null;
}

/** `owner/name`, or null for anything that is not one: an owner is letters,
 *  digits and hyphens, and a name is never `.` or `..`. */
export function repoName(value: string): string | null {
  const m = /^(?:https?:\/\/github\.com\/)?([A-Za-z0-9-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/.exec(
    value.trim(),
  );
  return m && m[2] !== '.' && m[2] !== '..' ? `${m[1]}/${m[2]}` : null;
}

export const repository = (repo: string) => call<GitHubRepo>(`/repos/${repo}`);

export const latestRelease = (repo: string, etag?: string | null) =>
  call<GitHubRelease>(`/repos/${repo}/releases/latest`, etag);

/** One page of a repository's releases, newest first. */
export const releasesPage = (repo: string, page: number) =>
  call<GitHubRelease[]>(`/repos/${repo}/releases?per_page=100&page=${page}`);

export const releaseByTag = (repo: string, tag: string) =>
  call<GitHubRelease>(`/repos/${repo}/releases/tags/${encodeURIComponent(tag)}`);

export const folderAt = (repo: string, path: string, ref: string) =>
  call<GitHubFile[]>(`/repos/${repo}/contents/${path}?ref=${encodeURIComponent(ref)}`);

export const userById = (id: string) => call<{ login: string }>(`/user/${id}`);

/** Whether a login is a public member of an organization. */
export async function publicMember(org: string, login: string): Promise<boolean> {
  const answer = await call<never>(`/orgs/${org}/public_members/${login}`);
  return answer.status === 204;
}

interface GitHubTree {
  tree: { path: string; type: 'blob' | 'tree'; size?: number }[];
}

/** The most a manifest may weigh to be read for its id. */
const MANIFEST_BYTES = 64 * 1024;

/** The manifests of a tree's packages as `hearthscale pack` finds them:
 *  the root's own when it holds one, else each child folder's, and each
 *  grandchild's under a child that holds none, `node_modules` and hidden
 *  folders passed over. In one folder `app.json` comes before
 *  `manifest.json`. */
function packedManifests(tree: GitHubTree['tree']): string[] {
  const files = new Set(
    tree
      .filter((node) => node.type === 'blob' && (node.size ?? 0) <= MANIFEST_BYTES)
      .map((node) => node.path),
  );
  const manifestIn = (folder: string) =>
    [`${folder}app.json`, `${folder}manifest.json`].find((path) => files.has(path));
  const foldersIn = (parent: string) =>
    tree
      .filter((node) => node.type === 'tree' && node.path.startsWith(parent))
      .map((node) => node.path.slice(parent.length))
      .filter((name) => !name.includes('/') && !name.startsWith('.') && name !== 'node_modules')
      .map((name) => `${parent}${name}/`);
  const root = manifestIn('');
  if (root) return [root];
  return foldersIn('').flatMap((child) => {
    const own = manifestIn(child);
    if (own) return [own];
    return foldersIn(child).flatMap((grandchild) => manifestIn(grandchild) ?? []);
  });
}

/** The folder each wanted package of a repository stands in at a tag, by
 *  the id its manifest names; the manifests are read until every wanted id
 *  is found. The root's own package is folder ``. */
export async function packageFolders(
  repo: string,
  ref: string,
  wanted: string[],
): Promise<Map<string, string>> {
  const answer = await call<GitHubTree>(
    `/repos/${repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`,
  );
  const folders = new Map<string, string>();
  if (answer.status !== 200 || !answer.body) return folders;
  for (const path of packedManifests(answer.body.tree)) {
    if (wanted.every((id) => folders.has(id))) break;
    const response = await fetch(rawAddress(repo, ref, path));
    if (!response.ok) continue;
    const manifest = (await response.json().catch(() => null)) as { id?: unknown } | null;
    if (typeof manifest?.id !== 'string') continue;
    folders.set(manifest.id, path.slice(0, Math.max(0, path.lastIndexOf('/'))));
  }
  return folders;
}

/** The address of a file in a repository at a tag, as the browser and the
 *  client fetch it. */
export const rawAddress = (repo: string, tag: string, path: string) =>
  `https://raw.githubusercontent.com/${repo}/${encodeURIComponent(tag)}/${path
    .split('/')
    .map(encodeURIComponent)
    .join('/')}`;
