export interface Figure {
  /** What the number counts. */
  label: string;
  value: string;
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
        <div key={figure.label} className="hs-figure">
          <span className="hs-figure-value">{figure.value}</span>
          <span className="hs-figure-label">{figure.label}</span>
        </div>
      ))}
    </div>
  );
}
