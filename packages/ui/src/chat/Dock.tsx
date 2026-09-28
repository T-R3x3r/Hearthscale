/**
 * The drawers on the composer's top edge besides requests: the work that
 * runs for this conversation, and an agent's proposal of something to
 * install. Each is one row on the drawer seam.
 */
import { Button } from '../Button.js';
import { StatusWord } from '../StatusWord.js';

const counted = (n: number, one: string, many: string, doing: string) =>
  n > 0 ? [`${n} ${n === 1 ? one : many} ${doing}`] : [];

/** The conversation's running helpers, programs and background commands,
 *  also after its own turn ended, one part per kind: View shows the first
 *  of them, Stop stops them all. */
export function WorkBanner({
  helpers,
  programs,
  commands,
  onView,
  onStop,
}: {
  helpers: number;
  programs: number;
  commands: number;
  onView: () => void;
  onStop: () => void;
}) {
  return (
    <div className="hs-drawer" data-tone="info">
      <span className="hs-drawer-dot" aria-hidden="true" />
      <StatusWord tone="info" live>
        {[
          ...counted(helpers, 'helper', 'helpers', 'working'),
          ...counted(programs, 'program', 'programs', 'running'),
          ...counted(commands, 'command', 'commands', 'running'),
        ].join(', ')}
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

/** An agent's proposal: install something from the Marketplace, or not.
 *  @category Chat */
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
