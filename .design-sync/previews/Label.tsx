import { InfoRow, Label } from '@hearthscale/ui';

const stack: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'flex-start' };

/** How it reads at its call sites: a caption in the interface font, in sentence case. */
export function InPlace() {
  return (
    <div className="hs-shell" style={stack}>
      <Label>Appearance</Label>
      <Label>Device and model</Label>
      <Label>Relay connected</Label>
    </div>
  );
}

/** Beside a value in a row. */
export function InARow() {
  return (
    <div className="hs-shell" style={{ maxWidth: 420 }}>
      <InfoRow title="Context" value={<Label>32,768 tokens</Label>} />
    </div>
  );
}
