/**
 * The drawers on the composer's top edge besides requests: the helpers at
 * work for this conversation, and an agent's proposal of something to
 * install. Each is one row on the drawer seam.
 */
import { Button } from '../Button.js';
import { StatusWord } from '../StatusWord.js';

/** The conversation's helpers while any runs, also after its own turn
 *  ended: View opens the first running one, Stop stops them all. */
export function HelperBanner({
  running,
  onView,
  onStop,
}: {
  running: number;
  onView: () => void;
  onStop: () => void;
}) {
  return (
    <div className="hs-drawer" data-tone="info">
      <span className="hs-drawer-dot" aria-hidden="true" />
      <StatusWord tone="info" live>
        {running === 1 ? 'A helper is working' : `${running} helpers working`}
      </StatusWord>
      <span className="hs-drawer-fill" />
      <Button size="sm" variant="ghost" onClick={onView}>
        View
      </Button>
      <Button size="sm" variant="secondary" onClick={onStop}>
        Stop
      </Button>
    </div>
  );
}

/** An agent's proposal: install something from the Marketplace, or not. */
export function SuggestionDrawer({
  name,
  note,
  busy,
  onInstall,
  onDismiss,
}: {
  name: string;
  /** What the install answered, once it has. */
  note?: string;
  busy: boolean;
  onInstall: () => void;
  onDismiss: () => void;
}) {
  return (
    <div className="hs-drawer" data-tone="info">
      <span className="hs-drawer-text">{note ?? `${name} is not installed.`}</span>
      <span className="hs-drawer-fill" />
      {!note && (
        <Button size="sm" variant="primary" disabled={busy} onClick={onInstall}>
          {busy ? 'Installing…' : 'Install'}
        </Button>
      )}
      <Button size="sm" variant="ghost" onClick={onDismiss}>
        Not now
      </Button>
    </div>
  );
}
