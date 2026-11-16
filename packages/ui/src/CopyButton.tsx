import { Button } from './Button.js';
import { useCopy } from './copy.js';

/**
 * A press that puts a text on the clipboard and says Copied while
 * `--dur-copied` lasts. `label` names what it copies, so a row with more
 * than one copy press tells them apart; the label says Copied too.
 * @category Actions
 */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const { copied, copy } = useCopy();
  return (
    <Button aria-label={copied ? 'Copied' : label} onClick={(e) => copy(text, e.currentTarget)}>
      {copied ? 'Copied' : 'Copy'}
    </Button>
  );
}
