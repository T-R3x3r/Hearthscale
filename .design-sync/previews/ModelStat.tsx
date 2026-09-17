import { ModelStat } from '@hearthscale/ui';

// One figure about a model, in the outlined pill the detail pane lines up under its heading.

const stage: React.CSSProperties = {
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
};

/** The stat line of a popular, gated model. */
export function Line() {
  return (
    <div className="hs-shell" style={stage}>
      <div className="hs-model-stats">
        <ModelStat>1.2M downloads</ModelStat>
        <ModelStat>1.4K likes</ModelStat>
        <ModelStat>Updated 5 months ago</ModelStat>
        <ModelStat>Gated · needs your token</ModelStat>
      </div>
    </div>
  );
}

/** A single figure. */
export function One() {
  return (
    <div className="hs-shell" style={stage}>
      <ModelStat>38K downloads</ModelStat>
    </div>
  );
}
