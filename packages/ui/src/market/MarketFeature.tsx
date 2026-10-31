import type { ReactNode } from 'react';
import type { MarketEntry } from '@hearthscale/contract';
import { Carousel } from '../Carousel.js';
import { MarketMark } from './MarketMark.js';
import { Link, type MarketLinking } from './MarketBrowse.js';

/**
 * The featured listings in a carousel across the store's width: the
 * picture, and over its foot the icon, the name, the line and the action.
 * @category Market
 */
export function MarketFeature({
  list,
  word,
  ...linking
}: {
  list: (MarketEntry & { cover: string })[];
  word: (entry: MarketEntry) => ReactNode;
} & MarketLinking) {
  return (
    <Carousel label="Featured" names={list.map((e) => e.name)} className="hs-market-feature">
      {list.map((e) => (
        <Link key={e.id} entry={e} className="hs-market-feature-card" {...linking}>
          <img
            className="hs-market-feature-cover"
            src={e.cover}
            alt=""
            loading="lazy"
            crossOrigin="anonymous"
          />
          <span className="hs-market-feature-band">
            <MarketMark entry={e} size={72} />
            <span className="hs-market-feature-copy">
              <strong>{e.name}</strong>
              <span>{e.description}</span>
            </span>
            <span className="hs-market-view hs-glassbtn" data-on="dark">
              {word(e)}
            </span>
          </span>
        </Link>
      ))}
    </Carousel>
  );
}
