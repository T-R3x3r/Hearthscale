import { Mark } from '@hearthscale/ui';

/**
 * The site's lockup: the mark beside the name in Hearthscale Rebellion.
 * With `paint`, the name first stands in the interface face, and a brush
 * paints the Rebellion name over it once the page has its fonts.
 */
export function Wordmark({ paint = false }: { paint?: boolean }) {
  return (
    <div className="hs-lockup">
      <div className="hs-lockup-box">
        <span className="hs-lockup-mark">
          <Mark />
        </span>
      </div>
      <span className="site-wordmark">
        {paint && (
          <span className="hs-lockup-word site-wordmark-plain" aria-hidden="true">
            Hearthscale
          </span>
        )}
        <span className={paint ? 'site-wordmark-brush site-paint' : 'site-wordmark-brush'}>
          Hearthscale
        </span>
      </span>
    </div>
  );
}
