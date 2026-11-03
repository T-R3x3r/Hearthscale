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
    const written = typeof what === 'string' ? writeText(what) : what();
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

function writeText(text: string): Promise<void> {
  if (window.isSecureContext) return navigator.clipboard.writeText(text);
  const focused = document.activeElement;
  const selection = document.getSelection();
  const ranges = selection
    ? Array.from({ length: selection.rangeCount }, (_, at) => selection.getRangeAt(at))
    : [];
  const field = document.createElement('textarea');
  field.value = text;
  field.style.position = 'fixed';
  field.style.opacity = '0';
  document.body.append(field);
  field.select();
  field.setSelectionRange(0, text.length);
  const copied = document.execCommand('copy');
  field.remove();
  selection?.removeAllRanges();
  for (const range of ranges) selection?.addRange(range);
  if (focused instanceof HTMLElement) focused.focus();
  return copied ? Promise.resolve() : Promise.reject(new Error('The browser refused to copy.'));
}
