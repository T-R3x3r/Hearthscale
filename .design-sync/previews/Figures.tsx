import { BentoTile, Figures } from '@hearthscale/ui';

// Headline numbers on glass tiles, each the name of what it counts over the number in the mark's
// gold, and on hover how a number is counted where the name cannot say it. Inside a tile they lie
// on it, one under the other.

/** Four counts side by side. */
export function Counts() {
  return (
    <div className="hs-shell" style={{ width: 640, padding: 16 }}>
      <Figures
        figures={[
          { label: 'Installations', value: '1,284' },
          {
            label: 'Active in 24 hours',
            value: '312',
            tip: 'Active: the window was in the foreground at some time in the period.',
          },
          { label: 'Active in 7 days', value: '806' },
          { label: 'Active in 30 days', value: '1,045' },
        ]}
      />
    </div>
  );
}

/** Three counts inside a tile. */
export function InATile() {
  return (
    <div className="hs-shell" style={{ width: 320, padding: 16 }}>
      <BentoTile title="Time in use, last 30 days">
        <Figures
          figures={[
            { label: 'Hours in use', value: '2,710.4' },
            { label: 'Hours running', value: '6,302.9' },
            { label: 'Installations that reported', value: '918' },
          ]}
        />
      </BentoTile>
    </div>
  );
}
