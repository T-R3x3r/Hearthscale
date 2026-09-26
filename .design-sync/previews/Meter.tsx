import { Meter } from '@hearthscale/ui';

// How much of something is done, as a thin bar under a label: a picture being made, a model
// loading into memory.

const stage: React.CSSProperties = {
  width: 320,
  display: 'flex',
  flexDirection: 'column',
  gap: 14,
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--mut)',
};

/** Three shares done. */
export function Shares() {
  return (
    <div className="hs-shell" style={stage}>
      <span>Making an image, 12 %</span>
      <Meter value={0.12} label="Making an image" />
      <span>Making music, 58 %</span>
      <Meter value={0.58} label="Making music" />
      <span>Reading the speech aloud, 100 %</span>
      <Meter value={1} label="Reading the speech aloud" />
    </div>
  );
}
