/**
 * The machine's own icons for files, shared by every surface that names
 * one — the panel's tree today, an attachment chip in the composer next.
 *
 * For a file the system's answer depends only on the extension, so the
 * cache is keyed by that and one lookup serves every `.pdf` the app will
 * ever show. Folders are keyed by their own path instead: every desktop
 * marks its special ones — Users, Downloads, the home folder — and a
 * shared key would hand all of them the plain folder. That per-path answer
 * is the slowest thing the system does here, so it is never waited on: the
 * plain face is on the row from the first paint and a marked folder simply
 * refines it.
 */
import { useEffect, useState, type ReactNode } from 'react';

const cache = new Map<string, string | null>();
const inFlight = new Map<string, Promise<string | null>>();
const listeners = new Set<() => void>();

/** What the system's answer actually varies on. */
function iconKey(path: string, isDir: boolean): string {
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

/** The face an unremarkable folder wears, asked for once and then held for
 *  the life of the window. Every folder row draws it from its first paint,
 *  so no folder is ever shown without an icon. */
let folderFace: string | null = null;
let askingFace: Promise<unknown> | null = null;

function faceOfAFolder(): Promise<unknown> {
  askingFace ??= window.hearthscale.folderIcon().then((icon) => {
    folderFace = icon;
    for (const listener of listeners) listener();
  });
  return askingFace;
}

/** Starts one key's lookup, or hands back the one already running. */
function ask(path: string, isDir: boolean): Promise<string | null> {
  const key = iconKey(path, isDir);
  let asked = inFlight.get(key);
  if (!asked) {
    asked = fetchIcon(key, path, isDir);
    inFlight.set(key, asked);
  }
  return asked;
}

/** Fills the cache for a whole listing, so its rows paint with their icons
 *  in hand rather than swapping one in a moment after. Only distinct keys
 *  cost anything, so a folder of five thousand files asks once per
 *  extension. A folder's own lookup runs but is not waited on: it is the
 *  system's slowest answer and only the few folders the shell marks come
 *  back with anything other than the face already on screen. */
export async function primeIcons(entries: { path: string; isDir: boolean }[]): Promise<void> {
  const waitFor: Promise<unknown>[] = [faceOfAFolder()];
  for (const entry of entries) {
    if (cache.has(iconKey(entry.path, entry.isDir))) continue;
    const asked = ask(entry.path, entry.isDir);
    if (!entry.isDir) waitFor.push(asked);
  }
  await Promise.all(waitFor);
}

/** The system icon for a path: the machine's own for a file, and for a
 *  folder whatever marks it, falling back to the plain folder face. Null
 *  only until the first answer of either kind arrives. */
export function useFileIcon(path: string, isDir: boolean): string | null {
  const key = iconKey(path, isDir);
  const [, bump] = useState(0);

  useEffect(() => {
    const listener = () => bump((n) => n + 1);
    listeners.add(listener);
    if (isDir && folderFace === null) void faceOfAFolder();
    if (!cache.has(key)) void ask(path, isDir);
    return () => {
      listeners.delete(listener);
    };
  }, [key, path, isDir]);

  return cache.get(key) ?? (isDir ? folderFace : null);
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
