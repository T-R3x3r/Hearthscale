import { ModeChip } from '@hearthscale/ui';

// A chip in a row of choices, where a select would hide the options. The pick carries the accent
// ring and the fuller weight; the rest stay muted.

const stage: React.CSSProperties = {
  display: 'flex',
  gap: 8,
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
};

/** The colour scheme's three modes, one picked. */
export function Scheme() {
  return (
    <div className="hs-shell" style={stage}>
      <ModeChip label="Light" selected={false} onClick={() => {}} />
      <ModeChip label="Dark" selected onClick={() => {}} />
      <ModeChip label="System" selected={false} onClick={() => {}} />
    </div>
  );
}

/** Longer labels, which the chip sizes itself to. */
export function LongLabels() {
  return (
    <div className="hs-shell" style={stage}>
      <ModeChip label="Ask every time" selected onClick={() => {}} />
      <ModeChip label="Ask once per session" selected={false} onClick={() => {}} />
    </div>
  );
}
