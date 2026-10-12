import { useId, type CSSProperties } from 'react';
import { WORLD_COUNTRIES, WORLD_LAND, WORLD_SIZE } from './world-paths.js';

export interface WorldMapProps {
  /** What the map counts, for assistive technology. */
  label: string;
  /** A count per country, by ISO 3166-1 alpha-2 code. A code the map has
   *  no shape for, and a count of 0, shade nothing. */
  counts: { code: string; value: number }[];
}

/**
 * The countries of the world, each with a count shaded in the mark's gold:
 * the larger its count, the stronger the gold, by the square root of its
 * share of the largest, above the faint gold of `--map-floor`, so a small
 * count still shows. The scale under the map runs from the smallest count
 * to the largest, and names one count where all are the same. Pure markup, so a
 * server draws it with no script.
 * @category Dashboard
 */
export function WorldMap({ label, counts }: WorldMapProps) {
  const gold = useId();
  const shown = counts.filter(({ code, value }) => value > 0 && WORLD_COUNTRIES[code]);
  const values = new Map(shown.map(({ code, value }) => [code, value]));
  const top = Math.max(0, ...values.values());
  const least = Math.min(...values.values());
  const share = (value: number) => Math.sqrt(value / top).toFixed(3);
  return (
    <figure className="hs-world-map" role="img" aria-label={label}>
      <svg
        className="hs-world-map-plot"
        viewBox={`0 0 ${WORLD_SIZE.width} ${WORLD_SIZE.height}`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gold} x1="0" y1="0" x2="0" y2="1">
            <stop className="hs-world-map-hi" offset="0" />
            <stop className="hs-world-map-lo" offset="1" />
          </linearGradient>
        </defs>
        {WORLD_LAND.map((d) => (
          <path key={d} className="hs-world-map-country" d={d} />
        ))}
        {Object.entries(WORLD_COUNTRIES).map(([code, d]) => {
          const value = values.get(code);
          return value === undefined ? (
            <path key={code} className="hs-world-map-country" d={d} />
          ) : (
            <path
              key={code}
              className="hs-world-map-country"
              data-counted="true"
              d={d}
              fill={`url(#${gold})`}
              style={{ '--share': share(value) } as CSSProperties}
            />
          );
        })}
      </svg>
      {top > 0 && (
        <figcaption className="hs-world-map-scale">
          {least < top && <span>{least.toLocaleString('en')}</span>}
          <span
            className="hs-world-map-ramp"
            style={{ '--share': share(least) } as CSSProperties}
          />
          <span>{top.toLocaleString('en')}</span>
        </figcaption>
      )}
    </figure>
  );
}
