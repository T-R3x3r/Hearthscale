import { CloseGlyph, MarketGlyph } from '../shell-icons.js';

/**
 * The chip an agent's proposal of a Marketplace entry draws over the
 * composer: the entry's name, the press that installs it, and the one
 * that lets it go. A proposal is never a card.
 * @category Chat
 */
export function SuggestionChip({
  name,
  busy,
  note,
  onInstall,
  onDismiss,
}: {
  name: string;
  /** Set while the install runs. */
  busy: boolean;
  /** What the last install attempt answered, when it failed. */
  note?: string | undefined;
  onInstall: () => void;
  onDismiss: () => void;
}) {
  return (
    <span className="hs-suggestion" role="status">
      <MarketGlyph size={13} />
      <span className="hs-suggestion-text">
        {note ? `${name}: ${note}` : `The agent suggests ${name}, which is not installed.`}
      </span>
      <span
        className="hs-glassbtn hs-hovink hs-inktext hs-suggestion-action"
        onClick={busy ? undefined : onInstall}
      >
        {busy ? 'Installing…' : 'Install'}
      </span>
      <span className="hs-hovmut hs-suggestion-dismiss" title="Not now" onClick={onDismiss}>
        <CloseGlyph size={12} />
      </span>
    </span>
  );
}
