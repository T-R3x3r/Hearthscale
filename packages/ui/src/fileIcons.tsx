/**
 * The machine's own icons for files, shared by every surface that names
 * one, through the lookup the host supplies. A file is keyed by its
 * extension, so one lookup serves every `.pdf` the window will show. A
 * row waiting on a key wakes when that key's answer arrives, and only
 * then.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { baseName } from './chat/tool-words.js';

/** The host's lookup: the system's icon of a file as a picture address;
 *  null when the system has none. */
export type FileIconSource = (path: string) => Promise<string | null>;

const cache = new Map<string, string | null>();
const asking = new Map<string, Promise<string | null>>();
const watchers = new Map<string, Set<() => void>>();

/** A name's extension with its dot, lowercased, or `file` for a name with
 *  none and for one that only starts with a dot. */
function keyOf(path: string): string {
  const name = baseName(path);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot).toLowerCase() : 'file';
}

function ask(source: FileIconSource, path: string): Promise<string | null> {
  const key = keyOf(path);
  const held = asking.get(key);
  if (held) return held;
  if (cache.has(key)) return Promise.resolve(cache.get(key) ?? null);
  const answer = source(path)
    .catch(() => null)
    .then((icon) => {
      cache.set(key, icon);
      asking.delete(key);
      if (icon) for (const listener of watchers.get(key) ?? []) listener();
      return icon;
    });
  asking.set(key, answer);
  return answer;
}

/** The system's icon of a file; null until it arrives, and for one the
 *  system has nothing for. */
function useFileIcon(path: string, source: FileIconSource | undefined): string | null {
  const key = keyOf(path);
  const [, bump] = useState(0);
  const drawn = source ? (cache.get(key) ?? null) : null;
  useEffect(() => {
    if (!source) return;
    const listener = () => bump((n) => n + 1);
    const waiting = watchers.get(key) ?? new Set();
    waiting.add(listener);
    watchers.set(key, waiting);
    // A lookup that ended between the draw and this effect woke no one.
    if ((cache.get(key) ?? null) !== drawn) listener();
    void ask(source, path);
    return () => {
      waiting.delete(listener);
      if (!waiting.size) watchers.delete(key);
    };
  }, [key, path, source]);
  return drawn;
}

/** A file's system icon, with the fallback until it arrives and for one
 *  the system draws nothing for, or a host that looks up none.
 *  @category Chat */
export function SystemIcon({
  path,
  size,
  source,
  fallback,
}: {
  path: string;
  size: number;
  source: FileIconSource | undefined;
  fallback: ReactNode;
}) {
  const icon = useFileIcon(path, source);
  return icon ? (
    <img className="hs-system-icon" src={icon} alt="" width={size} height={size} />
  ) : (
    <>{fallback}</>
  );
}
