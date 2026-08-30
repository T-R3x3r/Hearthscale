/**
 * The machine's own icons for files, shared by every surface that names
 * one — the panel's tree today, an attachment chip in the composer next.
 *
 * The system answers per path, but the answer only ever depends on the
 * extension, so the cache is keyed by that and one lookup serves every
 * `.pdf` the app will ever show. Directories share a single key.
 */
import { useEffect, useState } from 'react';

const cache = new Map<string, string | null>();
const inFlight = new Map<string, Promise<string | null>>();
const listeners = new Set<() => void>();

/** What the system's answer actually varies on. */
export function iconKey(path: string, isDir: boolean): string {
  if (isDir) return 'dir';
  const name = path.split(/[\\/]/).pop() ?? '';
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot).toLowerCase() : 'file';
}

async function fetchIcon(key: string, path: string): Promise<string | null> {
  const icon = await window.hearthscale.fileIcon(path).catch(() => null);
  cache.set(key, icon);
  inFlight.delete(key);
  for (const listener of listeners) listener();
  return icon;
}

/** The system icon for a path, or null while it is being asked for and
 *  when the system has none to give. */
export function useFileIcon(path: string, isDir: boolean): string | null {
  const key = iconKey(path, isDir);
  const [, bump] = useState(0);

  useEffect(() => {
    if (cache.has(key)) return;
    if (!inFlight.has(key)) inFlight.set(key, fetchIcon(key, path));
    const listener = () => bump((n) => n + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, [key, path]);

  return cache.get(key) ?? null;
}
