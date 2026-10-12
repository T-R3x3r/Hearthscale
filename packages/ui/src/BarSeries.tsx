import { Tip } from './ShellMenu.js';

export interface BarSeriesProps {
  /** What the bars count, for assistive technology. */
  label: string;
  /** One bar per period, oldest first: the period's name and its count. */
  bars: { label: string; value: number }[];
}

/**
 * Counts over time as a row of bars in the mark's gold, each as tall as its
 * share of the largest. The largest count stands over the bars and the
 * first and last periods under them; a bar names its period and count on
 * hover. The plot fills the height its tile gives it.
 * @category Dashboard
 */
export function BarSeries({ label, bars }: BarSeriesProps) {
  const top = Math.max(0, ...bars.map((bar) => bar.value));
  return (
    <figure className="hs-bar-series" role="img" aria-label={label}>
      <span className="hs-bar-series-top">{top.toLocaleString('en')}</span>
      <span className="hs-bar-series-plot">
        {bars.map((bar) => (
          <span key={bar.label} className="hs-tipwrap hs-bar-series-bar">
            <span
              className="hs-bar-series-fill"
              style={{ height: `${top === 0 ? 0 : (bar.value / top) * 100}%` }}
            />
            <Tip title={`${bar.label}: ${bar.value.toLocaleString('en')}`} />
          </span>
        ))}
      </span>
      <span className="hs-bar-series-axis">
        <span>{bars[0]?.label}</span>
        <span>{bars.at(-1)?.label}</span>
      </span>
    </figure>
  );
}
