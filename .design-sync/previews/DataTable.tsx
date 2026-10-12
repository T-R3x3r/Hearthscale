import { Card, DataTable } from '@hearthscale/ui';

// A table of figures inside a card: a head row, a row per thing listed, and figures set to the
// right. With no rows it keeps its head and says so.

const COLUMNS = [
  { label: 'Graphics device' },
  { label: 'Completed', numeric: true },
  { label: 'Failed', numeric: true },
];

/** Rows of figures. */
export function Rows() {
  return (
    <div className="hs-shell" style={{ width: 520 }}>
      <Card>
        <DataTable
          label="Model loads by graphics device"
          columns={COLUMNS}
          rows={[
            { key: 'a', cells: ['NVIDIA GeForce RTX 4090', '1,204', '12'] },
            { key: 'b', cells: ['Apple M2 Max', '688', '3'] },
            { key: 'c', cells: ['None', '91', '20'] },
          ]}
          empty="No model load ended in the last 30 days"
        />
      </Card>
    </div>
  );
}

/** No rows. */
export function Empty() {
  return (
    <div className="hs-shell" style={{ width: 520 }}>
      <Card>
        <DataTable
          label="Model loads by graphics device"
          columns={COLUMNS}
          rows={[]}
          empty="No model load ended in the last 30 days"
        />
      </Card>
    </div>
  );
}
