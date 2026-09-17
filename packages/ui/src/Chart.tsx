import { useEffect, useRef, useState } from 'react';
import type { Config } from 'vega';
import type { TopLevelSpec } from 'vega-lite';
import { CodeBlock } from './CodeBlock.js';

/** The chart's frame — its type, axes and legend — in the tokens of the scope
 *  it is drawn in. The marks keep Vega's own palette, which carries data. */
function chrome(element: HTMLElement): Config {
  const style = getComputedStyle(element);
  const token = (name: string) => style.getPropertyValue(name).trim();
  const ink = token('--mut');
  const line = token('--cardb');
  const font = token('--font-app');
  return {
    title: { color: token('--text'), subtitleColor: ink, font, subtitleFont: font },
    axis: {
      domainColor: line,
      gridColor: token('--line'),
      tickColor: line,
      labelColor: ink,
      titleColor: ink,
    },
    legend: { labelColor: ink, titleColor: ink },
    style: { 'guide-label': { font }, 'guide-title': { font } },
  };
}

export interface ChartProps {
  /** A Vega-Lite specification as JSON text, exactly as it was written in a
   *  `vega-lite` fence. */
  spec: string;
}

/**
 * A chart drawn from a Vega-Lite specification.
 *
 * Vega renders through its own DOM API into a container this component owns —
 * no part of the specification becomes markup — and `vega-interpreter`
 * evaluates the specification's expressions, so the same component draws
 * inside a realm, whose Content-Security-Policy has no `'unsafe-eval'`. A
 * specification that does not parse or compile is shown unchanged in a
 * `CodeBlock` with the reason.
 *
 * The three libraries are loaded with a dynamic `import()`: a surface that
 * never draws a chart never fetches them.
 * @category Chat
 */
export function Chart({ spec }: ChartProps) {
  const host = useRef<HTMLDivElement | null>(null);
  const [reason, setReason] = useState<string | null>(null);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let live = true;
    let view: { finalize: () => void } | null = null;
    setReason(null);
    void (async () => {
      try {
        const [vega, vegaLite, { expressionInterpreter }] = await Promise.all([
          import('vega'),
          import('vega-lite'),
          import('vega-interpreter'),
        ]);
        const compiled = vegaLite.compile(JSON.parse(spec) as TopLevelSpec).spec;
        if (!live) return;
        // `ast: true` is what the interpreter evaluates; without it Vega
        // compiles its expressions to code the interpreter cannot read.
        const runtime = vega.parse(compiled, chrome(element), { ast: true });
        const created = new vega.View(runtime, {
          renderer: 'svg',
          container: element,
          expr: expressionInterpreter,
        });
        created.background('transparent');
        await created.runAsync();
        if (!live) {
          created.finalize();
          return;
        }
        view = created;
      } catch (error) {
        if (live) setReason(error instanceof Error ? error.message : String(error));
      }
    })();
    return () => {
      live = false;
      view?.finalize();
      element.replaceChildren();
    };
  }, [spec]);

  if (reason !== null) return <CodeBlock code={spec} language="vega-lite" reason={reason} />;
  return (
    <div
      ref={host}
      className="hs-chart mb-3.5 overflow-x-auto rounded-(--r-row) border px-3.5 py-3"
      style={{ borderColor: 'var(--line)', background: 'var(--card)' }}
    />
  );
}
