import { Figures } from '@hearthscale/ui';

// Headline numbers in a row of plates, each a number over the name of what it counts, and on hover
// how a number is counted where the name cannot say it.

const stage: React.CSSProperties = {
  width: 520,
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
};

/** Four counts side by side. */
export function Counts() {
  return (
    <div className="hs-shell" style={stage}>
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
