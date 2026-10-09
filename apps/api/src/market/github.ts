import { config } from '../config.js';

/**
 * What the registry reads from GitHub: a repository, its latest release,
 * a folder's listing at a tag, one user, and one organization's public
 * members. Every call carries the api's own token where one is set and a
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
  assets: { name: string; browser_download_url: string; size: number; updated_at: string }[];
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

/** The folder each package of a repository stands in at a tag, by the id
 *  its manifest names: every `app.json` and theme `manifest.json` in the
 *  tree, `node_modules` and hidden folders passed over, each read for its
 *  id. The root's own package is folder ``. */
export async function packageFolders(repo: string, ref: string): Promise<Map<string, string>> {
  const answer = await call<GitHubTree>(
    `/repos/${repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`,
  );
  const folders = new Map<string, string>();
  if (answer.status !== 200 || !answer.body) return folders;
  const manifests = answer.body.tree
    .filter(
      (node) =>
        node.type === 'blob' &&
        (node.size ?? 0) <= MANIFEST_BYTES &&
        /(^|\/)(app\.json|manifest\.json)$/.test(node.path) &&
        !/(^|\/)(node_modules|\.[^/]+)\//.test(node.path),
    )
    .slice(0, 20);
  for (const node of manifests) {
    const response = await fetch(rawAddress(repo, ref, node.path));
    if (!response.ok) continue;
    const manifest = (await response.json().catch(() => null)) as { id?: unknown } | null;
    if (typeof manifest?.id !== 'string') continue;
    folders.set(manifest.id, node.path.slice(0, Math.max(0, node.path.lastIndexOf('/'))));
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
