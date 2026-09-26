import { SegmentedControl } from '@hearthscale/ui';

// One choice of a few, every option in sight, the chosen one on a glass plate.

const stage: React.CSSProperties = {
  width: 320,
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
};

const modes = [
  { value: 'read', label: 'Read only' },
  { value: 'write', label: 'Read and write' },
];

/** The access a grant gives, read only chosen. */
export function Access() {
  return (
    <div className="hs-shell" style={stage}>
      <SegmentedControl label="Access" value="read" options={modes} onChange={() => {}} />
    </div>
  );
}

/** Disabled while a save runs. */
export function Disabled() {
  return (
    <div className="hs-shell" style={stage}>
      <SegmentedControl label="Access" value="write" options={modes} onChange={() => {}} disabled />
    </div>
  );
}
