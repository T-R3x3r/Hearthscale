/**
 * The machine's own icons for files, shared by every surface that names one.
 *
 * A file is keyed by its extension, so one lookup serves every `.pdf` the
 * app will ever show. Folders are keyed by their own path instead: every
 * desktop marks its special ones — Users, Downloads, the home folder — and
 * a shared key would hand all of them the plain folder. A picture asked for
 * as a thumbnail is keyed by its own path too, because the answer is that
 * one file's content.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { isImagePath } from '../../shared/imageKinds.ts';

const cache = new Map<string, string | null>();
const inFlight = new Map<string, Promise<string | null>>();
const watchers = new Map<string, Set<() => void>>();

/** Wakes only the rows waiting on one key. A listing can hold thousands of
 *  rows whose folders answer one at a time, so waking all of them for every
 *  answer would re-render the whole tree once per folder. */
function announce(key: string) {
  const waiting = watchers.get(key);
  if (waiting) for (const listener of waiting) listener();
}

/** The last segment of a path — the file's or folder's own name. Either
 *  separator ends a segment: a path typed on one system is read on this
 *  one, and Windows accepts both. */
export function baseName(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? path;
}

/** What the system's answer actually varies on. */
function iconKey(path: string, isDir: boolean, thumbnail: boolean): string {
  if (isDir) return `dir:${path}`;
  if (thumbnail && isImagePath(path)) return `thumb:${path}`;
  const name = baseName(path);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot).toLowerCase() : 'file';
}

async function fetchIcon(
  key: string,
  path: string,
  isDir: boolean,
  thumbnail: boolean,
): Promise<string | null> {
  const icon = await window.hearthscale.fileIcon(path, isDir, thumbnail).catch(() => null);
  cache.set(key, icon);
  inFlight.delete(key);
  // Nothing to wake for an empty answer: a row draws the same thing whether
  // the system has said "none" yet or not.
  if (icon) announce(key);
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
    for (const key of watchers.keys()) if (key.startsWith('dir:')) announce(key);
  });
  return askingFace;
}

/** Starts one key's lookup, or hands back the one already running. */
function ask(path: string, isDir: boolean, thumbnail: boolean): Promise<string | null> {
  const key = iconKey(path, isDir, thumbnail);
  let asked = inFlight.get(key);
  if (!asked) {
    asked = fetchIcon(key, path, isDir, thumbnail);
    inFlight.set(key, asked);
  }
  return asked;
}

/** Fills the cache for a listing's files, so its rows paint with their
 *  icons in hand rather than swapping one in a moment after. Only distinct
 *  keys cost anything, so a folder of five thousand files asks once per
 *  extension. Folders are left out: their per-path answer is the system's
 *  slowest and asking for a whole listing of them ties up the main process
 *  long enough to stall the next folder the user opens. Each folder row
 *  asks for its own mark once it is on screen. */
export async function primeIcons(paths: string[]): Promise<void> {
  const waitFor: Promise<unknown>[] = [faceOfAFolder()];
  for (const path of paths) {
    if (!cache.has(iconKey(path, false, false))) waitFor.push(ask(path, false, false));
  }
  await Promise.all(waitFor);
}

/** The system icon for a path: for a file the machine's own, for a folder
 *  whatever marks it or else the plain folder face. Null while an answer is
 *  outstanding, and for a file the system has nothing for. */
function useFileIcon(path: string, isDir: boolean, thumbnail: boolean): string | null {
  const key = iconKey(path, isDir, thumbnail);
  const [, bump] = useState(0);

  useEffect(() => {
    const listener = () => bump((n) => n + 1);
    let waiting = watchers.get(key);
    if (!waiting) {
      waiting = new Set();
      watchers.set(key, waiting);
    }
    waiting.add(listener);
    if (isDir && folderFace === null) void faceOfAFolder();
    if (!cache.has(key)) void ask(path, isDir, thumbnail);
    return () => {
      waiting.delete(listener);
      if (!waiting.size) watchers.delete(key);
    };
  }, [key, path, isDir, thumbnail]);

  return cache.get(key) ?? (isDir ? folderFace : null);
}

/** The machine's own picture of a file, as a data URL. Null until it
 *  arrives, and for a path the shell draws nothing for. */
export function usePictureOf(path: string): string | null {
  return useFileIcon(path, false, true);
}

/** The system's icon for a path, with something of ours until it arrives
 *  and for the paths it has nothing for. `thumbnail` asks for a picture's
 *  own image; a wide one is cropped square rather than squashed. */
export function SystemIcon({
  path,
  isDir,
  size,
  thumbnail = false,
  fallback,
}: {
  path: string;
  isDir: boolean;
  size: number;
  thumbnail?: boolean;
  fallback: ReactNode;
}) {
  const icon = useFileIcon(path, isDir, thumbnail);
  return icon ? (
    <img
      src={icon}
      alt=""
      width={size}
      height={size}
      style={{
        width: size,
        height: size,
        flex: 'none',
        objectFit: 'cover',
        borderRadius: 'var(--r-xs)',
      }}
    />
  ) : (
    <>{fallback}</>
  );
}
