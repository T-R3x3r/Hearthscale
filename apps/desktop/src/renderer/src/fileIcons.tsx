/**
 * The machine's own icons for files, shared by every surface that names
 * one — the panel's tree today, an attachment chip in the composer next.
 *
 * For a file the system's answer depends only on the extension, so the
 * cache is keyed by that and one lookup serves every `.pdf` the app will
 * ever show. Folders are keyed by their own path instead: every desktop
 * marks its special ones — Users, Downloads, the home folder — and a
 * shared key would hand all of them the plain folder.
 */
import { useEffect, useState, type ReactNode } from 'react';

const cache = new Map<string, string | null>();
const inFlight = new Map<string, Promise<string | null>>();
const listeners = new Set<() => void>();

/** What the system's answer actually varies on. */
export function iconKey(path: string, isDir: boolean): string {
  if (isDir) return `dir:${path}`;
  const name = path.split(/[\\/]/).pop() ?? '';
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot).toLowerCase() : 'file';
}

async function fetchIcon(key: string, path: string, isDir: boolean): Promise<string | null> {
  const icon = await window.hearthscale.fileIcon(path, isDir).catch(() => null);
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
    if (!inFlight.has(key)) inFlight.set(key, fetchIcon(key, path, isDir));
    const listener = () => bump((n) => n + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, [key, path, isDir]);

  return cache.get(key) ?? null;
}

/** The system's icon for a path, with something of ours until it arrives
 *  and for the paths it has nothing for. */
export function SystemIcon({
  path,
  isDir,
  size,
  fallback,
}: {
  path: string;
  isDir: boolean;
  size: number;
  fallback: ReactNode;
}) {
  const icon = useFileIcon(path, isDir);
  return icon ? (
    <img src={icon} alt="" width={size} height={size} style={{ flex: 'none' }} />
  ) : (
    <>{fallback}</>
  );
}
