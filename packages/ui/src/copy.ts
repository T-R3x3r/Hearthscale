import { useEffect, useRef, useState } from 'react';
import { tokenMs } from './motion/motion.js';

/**
 * A copy press's state: `copy` puts a text on the clipboard, or runs a
 * write of its own, and `copied` then holds for `--dur-copied` as it
 * stands where the press sits. A write that fails leaves `copied` off.
 * @category Actions
 */
export function useCopy(): {
  copied: boolean;
  copy: (what: string | (() => Promise<void>), press: Element) => void;
} {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = (what: string | (() => Promise<void>), press: Element) => {
    const hold = tokenMs(press, '--dur-copied');
    const written = typeof what === 'string' ? navigator.clipboard.writeText(what) : what();
    void written.then(
      () => {
        clearTimeout(timer.current);
        setCopied(true);
        timer.current = setTimeout(() => setCopied(false), hold);
      },
      () => {},
    );
  };
  return { copied, copy };
}
