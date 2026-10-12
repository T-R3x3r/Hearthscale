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
 * Headline numbers in a row of plates, each a value over the name of what
 * it counts. The row wraps where the plates do not fit beside each other.
 * @category Status
 */
export function Figures({ figures }: { figures: Figure[] }) {
  return (
    <div className="hs-figures">
      {figures.map((figure) => (
        <div key={figure.label} className={figure.tip ? 'hs-figure hs-tipwrap' : 'hs-figure'}>
          <span className="hs-figure-value">{figure.value}</span>
          <span className="hs-figure-label">{figure.label}</span>
          {figure.tip && <Tip title={figure.tip} />}
        </div>
      ))}
    </div>
  );
}
