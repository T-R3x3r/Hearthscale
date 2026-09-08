import { Diagram } from '@hearthscale/ui';

// A Mermaid diagram drawn from a fenced block in a reply. Mermaid runs at `securityLevel: 'strict'`
// and the SVG it returns is sanitised before it reaches the DOM; source that does not parse is
// shown unchanged, with the reason. Its colours are read from the tokens of the scope it sits in.

const stage: React.CSSProperties = {
  width: 480,
  padding: 18,
  borderRadius: 12,
  background: 'var(--panel)',
  border: '1px solid var(--line)',
};

/** A flowchart, which is what most replies draw. */
export function Flowchart() {
  return (
    <div style={stage}>
      <Diagram
        source={'flowchart LR\n  A[Prompt] --> B{Tool?}\n  B -- yes --> C[Ask]\n  B -- no --> D[Reply]\n  C --> D'}
      />
    </div>
  );
}

/** A sequence, whose labels are SVG text rather than HTML. */
export function Sequence() {
  return (
    <div style={stage}>
      <Diagram
        source={
          'sequenceDiagram\n  Client->>Platform: sessions.send\n  Platform->>Engine: generate\n  Engine-->>Platform: tokens\n  Platform-->>Client: parts'
        }
      />
    </div>
  );
}

/** Source Mermaid cannot parse: the block is shown as it was written, with the reason above it. */
export function Unparseable() {
  return (
    <div style={stage}>
      <Diagram source={'flowchart LR\n  A[Prompt --> B'} />
    </div>
  );
}
