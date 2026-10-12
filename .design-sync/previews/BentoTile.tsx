import { BentoTile, DataTable, WorldMap } from '@hearthscale/ui';

// One glass tile: its name over what it holds, and where it has one, a narrower part beside that
// keeps to its height and scrolls.

const COUNTS = [
  { code: 'DE', value: 9 },
  { code: 'US', value: 7 },
  { code: 'IN', value: 4 },
  { code: 'BR', value: 3 },
  { code: 'JP', value: 3 },
  { code: 'AU', value: 2 },
  { code: 'ZA', value: 1 },
];

/** A table on a tile. */
export function Table() {
  return (
    <div className="hs-shell" style={{ width: 480, padding: 16 }}>
      <BentoTile title="Sign-ins, last 30 days">
        <DataTable
          label="Sign-ins by method"
          columns={[{ label: 'Method' }, { label: 'Sign-ins', numeric: true }]}
          rows={[
            { key: 'email', cells: ['Email code', '41'] },
            { key: 'google', cells: ['Google', '17'] },
          ]}
          empty="Nobody signed in in the last 30 days"
        />
      </BentoTile>
    </div>
  );
}

/** A map with its countries beside it. */
export function WithAside() {
  return (
    <div className="hs-shell" style={{ width: 960, padding: 16 }}>
      <BentoTile
        title="Visitors by country, last 30 days"
        aside={
          <DataTable
            label="Visitors by country"
            columns={[{ label: 'Country' }, { label: 'Visitors', numeric: true }]}
            rows={COUNTS.map(({ code, value }) => ({ key: code, cells: [code, String(value)] }))}
            empty="Nobody visited in the last 30 days"
          />
        }
      >
        <WorldMap label="Visitors by country" counts={COUNTS} />
      </BentoTile>
    </div>
  );
}
