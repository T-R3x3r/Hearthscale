import { TurnMark } from '@hearthscale/ui';

// The gradient five-bar Mark that closes an assistant turn.

const stage: React.CSSProperties = {
  display: 'flex',
  alignItems: 'flex-end',
  gap: 22,
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
};
const cell: React.CSSProperties = { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 };
const caption: React.CSSProperties = {
  fontFamily: 'var(--font-mono)',
  fontSize: 9.5,
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  color: 'var(--dim)',
};

/** Alone, at its one fixed size. */
export function Alone() {
  return (
    <div className="hs-shell" style={stage}>
      <TurnMark />
    </div>
  );
}

/** Closing a line of assistant prose, as the transcript places it. */
export function AfterProse() {
  return (
    <div className="hs-shell" style={{ ...stage, alignItems: 'center' }}>
      <span style={{ fontSize: 13.5, color: 'var(--text)' }}>All done — the notes are saved.</span>
      <TurnMark />
    </div>
  );
}
