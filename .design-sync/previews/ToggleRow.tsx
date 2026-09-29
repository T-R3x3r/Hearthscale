import { ToggleRow } from '@hearthscale/ui';

// A settings row with a switch at its end.

const stage: React.CSSProperties = {
  width: 460,
  padding: '4px 18px',
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
};

/** On and off. */
export function OnAndOff() {
  return (
    <div className="hs-shell" style={stage}>
      <ToggleRow title="Start with the system" on onFlip={() => {}} />
      <ToggleRow title="Keep running in the tray" on={false} onFlip={() => {}} />
    </div>
  );
}

/** A second line where the title cannot carry the meaning, and a question mark where a sentence is
 *  needed. */
export function SubAndHelp() {
  return (
    <div className="hs-shell" style={stage}>
      <ToggleRow
        title="Send anonymous crash reports"
        sub="Stack traces only. Nothing you write, and nothing a model replies."
        on={false}
        onFlip={() => {}}
      />
      <ToggleRow
        title="Silent reads"
        help="A tool that only reads runs without asking. Anything that writes, deletes or spends still asks every time."
        on
        onFlip={() => {}}
      />
    </div>
  );
}
