import { Tip } from './ShellMenu.js';

export interface Figure {
  /** What the number counts. */
  label: string;
  value: string;
  /** How the number is counted, where the label cannot say it; shown in a
   *  tip on hover. */
  tip?: string;
}

/**
 * Headline numbers, each on a glass tile: the name of what it counts over
 * the number. The tiles share a row and wrap where they do not fit beside
 * each other; in a `Bento` the row spans the whole grid.
 * @category Dashboard
 */
export function Figures({ figures }: { figures: Figure[] }) {
  return (
    <div className="hs-figures">
      {figures.map((figure) => (
        <div key={figure.label} className={figure.tip ? 'hs-figure hs-tipwrap' : 'hs-figure'}>
          <span className="hs-figure-label">{figure.label}</span>
          <span className="hs-figure-value">{figure.value}</span>
          {figure.tip && <Tip title={figure.tip} />}
        </div>
      ))}
    </div>
  );
}
