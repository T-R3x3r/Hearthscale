import { BarSeries, Card } from '@hearthscale/ui';

// Counts over time as bars: the largest count over them, the first and last periods under them,
// and each bar's period and count on hover.

const DAYS = [3, 5, 4, 0, 6, 8, 7, 9, 12, 10, 11, 0, 14, 13];

/** Two weeks of counts per day. */
export function TwoWeeks() {
  return (
    <div className="hs-shell" style={{ width: 520 }}>
      <Card>
        <BarSeries
          label="Active installations per day"
          bars={DAYS.map((value, index) => ({ label: `${index + 1} Oct`, value }))}
        />
      </Card>
    </div>
  );
}
