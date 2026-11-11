import { Mark } from '@hearthscale/ui';

/** The site's lockup: the mark beside the name in Hearthscale Rebellion. */
export function Wordmark() {
  return (
    <div className="hs-lockup">
      <div className="hs-lockup-box">
        <span className="hs-lockup-mark">
          <Mark />
        </span>
      </div>
      <span className="site-wordmark">Hearthscale</span>
    </div>
  );
}
