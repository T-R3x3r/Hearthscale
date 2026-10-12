import { BarSeries, Bento, BentoTile, DataTable, Figures } from '@hearthscale/ui';

// A grid of glass tiles of different sizes: the headline numbers across it, a chart on two thirds
// and a table on the third beside it. On a narrow screen every tile takes the one column.

const DAYS = [3, 5, 4, 0, 6, 8, 7, 9, 12, 10, 11, 0, 14, 13];

/** Figures, a chart and a table. */
export function Overview() {
  return (
    <div className="hs-shell" style={{ width: 1100, padding: 16 }}>
      <Bento>
        <Figures
          figures={[
            { label: 'Installations', value: '1,284' },
            { label: 'Active in 24 hours', value: '312' },
            { label: 'Active in 7 days', value: '806' },
            { label: 'Active in 30 days', value: '1,045' },
          ]}
        />
        <BentoTile title="Active installations per day" span={8}>
          <BarSeries
            label="Active installations per day"
            bars={DAYS.map((value, index) => ({ label: `${index + 1} Oct`, value }))}
          />
        </BentoTile>
        <BentoTile title="Versions, last 30 days" span={4}>
          <DataTable
            label="Installations by the version they ran last"
            columns={[{ label: 'Version' }, { label: 'Installations', numeric: true }]}
            rows={[
              { key: 'a', cells: ['0.2.0', '1,002'] },
              { key: 'b', cells: ['0.1.0', '282'] },
            ]}
            empty="No installation sent an event in the last 30 days"
          />
        </BentoTile>
      </Bento>
    </div>
  );
}
