import type { ReactNode } from 'react';

/**
 * A grid of twelve columns with tiles of different sizes. A tile's `span`
 * is its share of the twelve on a wide screen; on a middle screen a tile of
 * four to seven columns takes half the grid and one of eight the whole row,
 * and on a narrow screen every tile takes the whole row. The grid fills a
 * gap with a later tile that fits.
 * @category Dashboard
 */
export function Bento({ children }: { children: ReactNode }) {
  return <div className="hs-bento">{children}</div>;
}

export interface BentoTileProps {
  /** The tile's name, over what it holds. */
  title: string;
  /** Its share of the grid's twelve columns on a wide screen; the whole
   *  row when unset. */
  span?: 4 | 5 | 6 | 7 | 8 | undefined;
  /** Two rows high, beside tiles stacked in the rows it spans. */
  tall?: boolean | undefined;
  /** A narrower part beside what it holds, as tall as that and scrolling
   *  past it; under it on a narrow screen. */
  aside?: ReactNode;
  children: ReactNode;
}

/**
 * One tile of a `Bento`: a glass card with its name over what it holds.
 * @category Dashboard
 */
export function BentoTile({ title, span, tall = false, aside, children }: BentoTileProps) {
  return (
    <section
      className="hs-bento-tile"
      data-span={span}
      data-tall={tall ? 'true' : undefined}
      data-aside={aside ? 'true' : undefined}
    >
      <h2 className="hs-bento-title">{title}</h2>
      <div className="hs-bento-body">
        {children}
        {aside && <div className="hs-bento-aside">{aside}</div>}
      </div>
    </section>
  );
}
