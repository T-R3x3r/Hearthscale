import { Chart } from '@hearthscale/ui';

// A chart drawn from a Vega-Lite specification in a reply. Vega renders through its own DOM API,
// so no part of the specification becomes markup, and `vega-interpreter` evaluates its expressions
// so the same component draws inside a realm whose policy has no `'unsafe-eval'`. The frame — the
// axes, the labels, the legend — is read from the tokens of the scope it sits in; the marks keep
// Vega's own palette, which carries data.

const stage: React.CSSProperties = {
  width: 480,
  padding: 18,
  borderRadius: 12,
  background: 'var(--panel)',
  border: '1px solid var(--line)',
};

const bars = JSON.stringify({
  $schema: 'https://vega.github.io/schema/vega-lite/v6.json',
  title: 'Turns per day',
  width: 340,
  height: 180,
  data: {
    values: [
      { day: 'Mon', turns: 28 },
      { day: 'Tue', turns: 41 },
      { day: 'Wed', turns: 33 },
      { day: 'Thu', turns: 52 },
      { day: 'Fri', turns: 47 },
    ],
  },
  mark: 'bar',
  encoding: {
    x: { field: 'day', type: 'nominal', title: null },
    y: { field: 'turns', type: 'quantitative', title: 'Turns' },
  },
});

const line = JSON.stringify({
  $schema: 'https://vega.github.io/schema/vega-lite/v6.json',
  width: 340,
  height: 180,
  data: {
    values: [
      { step: 1, ms: 120 },
      { step: 2, ms: 96 },
      { step: 3, ms: 104 },
      { step: 4, ms: 71 },
      { step: 5, ms: 64 },
    ],
  },
  mark: { type: 'line', point: true },
  encoding: {
    x: { field: 'step', type: 'quantitative', title: 'Step' },
    y: { field: 'ms', type: 'quantitative', title: 'Latency (ms)' },
  },
});

/** Bars with a title, which is the frame at its fullest. */
export function Bars() {
  return (
    <div style={stage}>
      <Chart spec={bars} />
    </div>
  );
}

/** A line, where the axes and the grid carry the reading. */
export function Line() {
  return (
    <div style={stage}>
      <Chart spec={line} />
    </div>
  );
}

/** A specification that does not parse: the text is shown as it was written, with the reason. */
export function Unparseable() {
  return (
    <div style={stage}>
      <Chart spec={'{ "mark": "bar", '} />
    </div>
  );
}
