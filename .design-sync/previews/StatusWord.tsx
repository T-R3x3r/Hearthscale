import { StatusWord } from '@hearthscale/ui';

// A state in one or two words at the end of a row. The tone colours it; a live state shines while
// it lasts. No state takes the brand gold.

const stage: React.CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: 18,
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
};

/** The five tones. */
export function Tones() {
  return (
    <div className="hs-shell" style={stage}>
      <StatusWord tone="ok">Done</StatusWord>
      <StatusWord tone="bad">Failed</StatusWord>
      <StatusWord tone="warn">Waiting for you</StatusWord>
      <StatusWord tone="info">Working</StatusWord>
      <StatusWord tone="dim">Stopped</StatusWord>
    </div>
  );
}

/** A state that lasts, shining. */
export function Live() {
  return (
    <div className="hs-shell" style={stage}>
      <StatusWord tone="info" live>
        Working
      </StatusWord>
    </div>
  );
}
