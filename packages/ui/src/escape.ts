/**
 * An Escape for a part of the window, heard once nothing in front of it
 * answered the key.
 */
import { useEffect, useRef } from 'react';

/** Runs `onEscape` for an Escape nothing else took: a dialog, a menu or a
 *  field that answers Escape itself prevents the key's default. */
export function useEscape(onEscape: () => void): void {
  const live = useRef(onEscape);
  live.current = onEscape;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) live.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
