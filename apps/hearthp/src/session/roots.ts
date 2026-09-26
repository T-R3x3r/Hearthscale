/**
 * The folders a session's tools reach, by the handle the model names:
 * the well-known roots the agent's manifest names (`home` read-only,
 * `workspace` read-write under the data root), the folders the person
 * granted the app, and the folders attached to the session. Read at call
 * time, because a grant can arrive while a turn runs.
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import type { AgentDefinition, SessionRoot } from '@hearthscale/contract';
import type { GrantStore } from '../authority/grants.ts';
import { isInside } from '../tools/paths.ts';

export interface RootsOptions {
  dataRoot: string;
  grants: GrantStore;
}

/** The handle a granted or attached folder gets: stable for one path. */
export function folderHandle(path: string): string {
  return `folder-${createHash('sha256').update(resolve(path)).digest('hex').slice(0, 8)}`;
}

export class Roots {
  constructor(private readonly options: RootsOptions) {}

  workspaceDir(app: string): string {
    return join(this.options.dataRoot, 'workspace', app);
  }

  async ensureWorkspace(app: string): Promise<string> {
    const dir = this.workspaceDir(app);
    await mkdir(dir, { recursive: true });
    return dir;
  }

  /** The roots one session reaches now. A folder the person granted and
   *  attached appears once, with the wider mode. */
  rootsFor(
    app: string,
    agent: AgentDefinition,
    attached: SessionRoot[],
    authoritySession?: string,
  ): SessionRoot[] {
    const roots: SessionRoot[] = [];
    for (const name of agent.roots ?? []) {
      if (name === 'home')
        roots.push({ handle: 'home', path: homedir(), mode: 'read', kind: 'home' });
      if (name === 'workspace') {
        roots.push({
          handle: 'workspace',
          path: this.workspaceDir(app),
          mode: 'read-write',
          kind: 'workspace',
        });
      }
    }
    const folders = new Map<string, SessionRoot>();
    const place = (path: string, mode: SessionRoot['mode']) => {
      const handle = folderHandle(path);
      const held = folders.get(handle);
      if (held && (held.mode === 'read-write' || mode === 'read')) return;
      folders.set(handle, { handle, path: resolve(path), mode, kind: 'folder' });
    };
    for (const grant of this.options.grants.forPrincipal(
      { kind: 'app', id: app },
      authoritySession,
    )) {
      if (grant.right === 'fs.write') place(grant.subject, 'read-write');
      else if (grant.right === 'fs.read') place(grant.subject, 'read');
    }
    for (const root of attached) place(root.path, root.mode);
    return [...roots, ...folders.values()];
  }
}

/** A path outside every root, which the ladder turns into a `root` card,
 *  a review or a run, by the level. */
export interface Outside {
  outside: string;
}

/** The absolute path a root handle and a path name, confined to the root,
 *  or the reason in words it cannot be resolved. An absolute path is
 *  taken as it is: inside a root it resolves there, outside every root it
 *  is answered as `Outside`, for the ladder to decide. A relative path
 *  that climbs out of its root is refused before any file is touched. */
export function resolveIn(
  roots: SessionRoot[],
  handle: string,
  path: string,
): { root: SessionRoot; path: string } | Outside | string {
  const expanded = path.startsWith('~') ? join(homedir(), path.slice(1)) : path;
  if (isAbsolute(expanded)) {
    const target = resolve(expanded);
    const within = roots
      .filter((r) => isInside(target, r.path))
      .sort((a, b) => b.path.length - a.path.length)[0];
    return within ? { root: within, path: target } : { outside: target };
  }
  const root = roots.find((r) => r.handle === handle);
  if (!root) {
    const known = roots.map((r) => r.handle).join(', ') || 'none';
    return `"${handle}" is not a root this session reaches (the roots are: ${known})`;
  }
  const target = resolve(root.path, path || '.');
  const [first, ...rest] = path.split(/[\\/]/);
  if (first === handle && rest.length > 0 && !existsSync(target)) {
    return `"${path}" starts with the root name; paths are relative to the root "${handle}": use "${rest.join('/')}"`;
  }
  if (!isInside(target, root.path)) return `"${path}" leaves the root "${handle}"`;
  return { root, path: target };
}

/** The resolution a tool body works with: a refusal, or the path with
 *  its root. A path outside every root reaches a body only when the
 *  ladder let it through, as a root of its own. */
export function resolveForBody(
  roots: SessionRoot[],
  handle: string,
  path: string,
): { root: SessionRoot; path: string } {
  const resolved = resolveIn(roots, handle, path);
  if (typeof resolved === 'string') throw new Error(resolved);
  if ('outside' in resolved) {
    throw new Error(`${resolved.outside} is outside every folder this session reaches`);
  }
  return resolved;
}

/** The memory root's own words: whose notes they are and how they are
 *  kept. */
function memoryWords(root: SessionRoot): string {
  return root.mode === 'read-write'
    ? "The memory root holds your notes from earlier sessions: keep or forget a note with the memory tool, and read a note's file when its index line matters."
    : "The memory root holds the person's notes, read only: read a note's file when its index line matters.";
}

/** The refusal a file tool gives for a root it may not write, or null.
 *  A memory root is written by the memory tool alone. */
export function writeRefusal(root: SessionRoot): string | null {
  if (root.kind === 'memory')
    return 'notes are kept with the memory tool; the file tools only read them';
  return root.mode === 'read-write' ? null : `the root "${root.handle}" is read only`;
}

/** The roots as the prompt lists them for the model. Skill roots are
 *  named by the skills index instead. */
export function rootWords(roots: SessionRoot[]): string {
  const listed = roots.filter((r) => r.kind !== 'skill');
  if (listed.length === 0) return 'This session reaches no folders.';
  const lines = listed.map(
    (r) => `- ${r.handle}: ${r.path} (${r.mode === 'read-write' ? 'read and write' : 'read only'})`,
  );
  const memory = listed.find((r) => r.kind === 'memory');
  return [
    `The folders your file tools reach, each by the root handle you pass as "root":\n${lines.join('\n')}`,
    ...(memory ? [memoryWords(memory)] : []),
  ].join('\n\n');
}
