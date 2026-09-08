import { HelpTip } from '@hearthscale/ui';

// The question mark beside a settings label, whose tooltip carries the sentence the label cannot.
// It is the shell's one kind of tooltip: never a `title` attribute, which the browser would draw
// itself, in no theme and on its own timing.

const stage: React.CSSProperties = {
  width: 420,
  padding: 18,
  paddingBottom: 90,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
  fontSize: 'var(--fs-md)',
};

/** Beside the label it explains. Hover the mark to raise the tip. */
export function BesideALabel() {
  return (
    <div className="hs-shell" style={stage}>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        Silent reads
        <HelpTip text="A tool that only reads runs without asking. Anything that writes, deletes or spends still asks every time." />
      </span>
    </div>
  );
}

/** A short explanation, which the tip sizes itself to. */
export function ShortText() {
  return (
    <div className="hs-shell" style={stage}>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        Glass
        <HelpTip text="How far the frame's frost thins or thickens." />
      </span>
    </div>
  );
}
