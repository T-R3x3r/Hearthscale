import { useEffect, useRef, useState } from 'react';
import { CodeBlock } from './CodeBlock.js';

let counter = 0;

export interface DiagramProps {
  /** Mermaid source, exactly as it was written in a `mermaid` fence. */
  source: string;
}

/**
 * A Mermaid diagram drawn from fenced source.
 *
 * The source is author-supplied text of unknown origin and the documents that
 * hold this component carry no Content-Security-Policy, so Mermaid runs at
 * `securityLevel: 'strict'` and the SVG string it returns is sanitised before
 * it reaches the DOM. Source that does not parse is shown unchanged in a
 * `CodeBlock` with the reason.
 *
 * Mermaid is loaded with a dynamic `import()`: a surface that never draws a
 * diagram never fetches it.
 * @category Chat
 */
export function Diagram({ source }: DiagramProps) {
  const host = useRef<HTMLDivElement | null>(null);
  const [svg, setSvg] = useState<string | null>(null);
  const [reason, setReason] = useState<string | null>(null);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let live = true;
    setSvg(null);
    setReason(null);
    const token = (name: string) => getComputedStyle(element).getPropertyValue(name).trim();
    void (async () => {
      try {
        const [{ default: mermaid }, { default: DOMPurify }] = await Promise.all([
          import('mermaid'),
          import('dompurify'),
        ]);
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          suppressErrorRendering: true,
          // Labels are SVG text, not HTML in a `foreignObject`: the sanitiser
          // allows the SVG vocabulary only, and drops HTML inside SVG whole.
          htmlLabels: false,
          theme: 'base',
          fontFamily: token('--font-app'),
          themeVariables: {
            background: token('--panel2'),
            primaryColor: token('--panel'),
            primaryTextColor: token('--fg'),
            primaryBorderColor: token('--line2'),
            secondaryColor: token('--hover'),
            tertiaryColor: token('--panel2'),
            lineColor: token('--fg2'),
            textColor: token('--fg'),
          },
        });
        counter += 1;
        const rendered = await mermaid.render(`hs-diagram-${counter}`, source);
        if (!live) return;
        setSvg(
          DOMPurify.sanitize(rendered.svg, {
            USE_PROFILES: { svg: true, svgFilters: true },
            ADD_ATTR: ['dominant-baseline'],
          }),
        );
      } catch (error) {
        if (live) setReason(error instanceof Error ? error.message : String(error));
      }
    })();
    return () => {
      live = false;
    };
  }, [source]);

  if (reason !== null) return <CodeBlock code={source} language="mermaid" reason={reason} />;
  // Mermaid hands back a string, so the sanitised result is set as markup.
  return (
    <div
      ref={host}
      className="hs-diagram mb-3.5 overflow-x-auto rounded-(--r) border px-3.5 py-3"
      style={{ borderColor: 'var(--line)', background: 'var(--panel2)' }}
      dangerouslySetInnerHTML={svg === null ? undefined : { __html: svg }}
    />
  );
}
