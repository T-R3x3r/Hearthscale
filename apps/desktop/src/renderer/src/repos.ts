/**
 * The repositories the user attached: every granted folder `git` answers
 * for, resolved to its own top level. Nothing scans the disk — the
 * candidates are the folders this install has already been shown, which is
 * what an `fs.read` or `fs.write` grant records.
 *
 * One list serves the diff panel's picker and the turn summary's link, so a
 * turn the summary offers to open is one the picker can show. Reading it
 * runs `git` once per granted folder, so the window reads it once and again
 * only when the grants change or a panel asks.
 */
import { useEffect, useState } from 'react';
import { getRepo, listGrants, type RepoHead } from './api.ts';
import { usePlatformEvent } from './events.ts';

export interface RepoList {
  repos: RepoHead[];
  /** Why the list is empty, when `git` itself is what refused. */
  error: string | null;
}

let held: RepoList = { repos: [], error: null };
let reading: Promise<void> | null = null;
let everRead = false;
const listeners = new Set<() => void>();

async function read(): Promise<void> {
  const subjects = new Set<string>();
  for (const grant of await listGrants()) {
    if (grant.capability === 'fs.read' || grant.capability === 'fs.write') {
      subjects.add(grant.subject);
    }
  }
  const found = new Map<string, RepoHead>();
  let refusal: string | null = null;
  for (const subject of subjects) {
    try {
      const head = await getRepo(subject);
      if (head) found.set(head.root, head);
    } catch (e) {
      refusal ??= e instanceof Error ? e.message : String(e);
    }
  }
  held = { repos: [...found.values()], error: found.size > 0 ? null : refusal };
  everRead = true;
  for (const listener of listeners) listener();
}

function load(again: boolean): void {
  if (everRead && !again) return;
  reading ??= read().finally(() => {
    reading = null;
  });
}

/** The list as it stands, kept current while the caller is mounted. */
export function useRepos(): RepoList & { refresh: () => void } {
  const [list, setList] = useState(held);
  useEffect(() => {
    const listener = () => setList(held);
    listeners.add(listener);
    load(false);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  usePlatformEvent('grant/changed', () => load(true));
  return { ...list, refresh: () => load(true) };
}
