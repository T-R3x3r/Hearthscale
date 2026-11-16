import { Button } from './Button.js';
import { useCopy } from './copy.js';

/**
 * A press that puts a text on the clipboard and says Copied while
 * `--dur-copied` lasts. `label` names what it copies, for a row that holds
 * more than one copy press.
 * @category Actions
 */
export function CopyButton({ text, label }: { text: string; label?: string }) {
  const { copied, copy } = useCopy();
  return (
    <Button
      {...(label !== undefined && { 'aria-label': label })}
      onClick={(e) => copy(text, e.currentTarget)}
    >
      {copied ? 'Copied' : 'Copy'}
    </Button>
  );
}
