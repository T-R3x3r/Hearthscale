import { WorldMap } from '@hearthscale/ui';

// The countries of the world, those with a count in the mark's gold at the strength of their
// share of the largest, and the scale from the smallest count to the largest under the map.

/** Counts on six continents. */
export function Visitors() {
  return (
    <div className="hs-shell" style={{ width: 640, padding: 16 }}>
      <WorldMap
        label="Visitors by country"
        counts={[
          { code: 'DE', value: 9 },
          { code: 'US', value: 7 },
          { code: 'GB', value: 4 },
          { code: 'IN', value: 4 },
          { code: 'BR', value: 3 },
          { code: 'JP', value: 3 },
          { code: 'AU', value: 2 },
          { code: 'KE', value: 1 },
        ]}
      />
    </div>
  );
}

/** No counts: the land alone. */
export function Empty() {
  return (
    <div className="hs-shell" style={{ width: 640, padding: 16 }}>
      <WorldMap label="Visitors by country" counts={[]} />
    </div>
  );
}
