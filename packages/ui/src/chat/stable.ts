/**
 * The transcript's values keep their identity while their data stays the
 * same, so a memoized row draws again only for a change of its own: rows,
 * maps and records are made new on every change of the log, and these
 * hand back the ones of the last draw where nothing in them changed.
 */
import { useRef } from 'react';

/** Whether two values hold the same data: arrays, maps and plain records
 *  by their parts, everything else by identity. */
export function sameData(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!sameData(a[i], b[i])) return false;
    return true;
  }
  if (a instanceof Map) {
    if (!(b instanceof Map) || a.size !== b.size) return false;
    for (const [key, value] of a) if (!b.has(key) || !sameData(value, b.get(key))) return false;
    return true;
  }
  if (
    Object.getPrototypeOf(a) !== Object.prototype ||
    Object.getPrototypeOf(b) !== Object.prototype
  )
    return false;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  for (const key of keys) {
    if (!Object.hasOwn(b, key)) return false;
    if (!sameData((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]))
      return false;
  }
  return true;
}

/** The rows of `next`, each one the row of `previous` with its id where
 *  their data is the same; the array of `previous` itself when every row
 *  is. */
export function keepRows<T extends { id: string }>(previous: readonly T[], next: T[]): T[] {
  const byId = new Map(previous.map((row) => [row.id, row]));
  let all = previous.length === next.length;
  const kept = next.map((row, i) => {
    const held = byId.get(row.id);
    const same = held !== undefined && sameData(held, row);
    if (!same || previous[i] !== held) all = false;
    return same ? held : row;
  });
  return all ? (previous as T[]) : kept;
}

/** The value of the last draw while `value` holds the same data. */
export function useSameData<T>(value: T): T {
  const held = useRef(value);
  if (!sameData(held.current, value)) held.current = value;
  return held.current;
}

/** The rows of the last draw, each kept while its data is the same. */
export function useKeptRows<T extends { id: string }>(rows: T[]): T[] {
  const held = useRef<{ input: T[] | null; kept: T[] }>({ input: null, kept: [] });
  if (held.current.input !== rows) {
    held.current = { input: rows, kept: keepRows(held.current.kept, rows) };
  }
  return held.current.kept;
}
