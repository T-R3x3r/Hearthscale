import { Card, FactRow } from '@hearthscale/ui';

/** An information table: each value wraps inside its column. */
export function Facts() {
  return (
    <div className="hs-shell" style={{ maxWidth: 520 }}>
      <Card>
        <FactRow label="Version" value="0.3.2" />
        <FactRow label="Publisher" value="Hearthscale" />
        <FactRow
          label="Reads"
          value="The files in the folders you open with it, and the answers of the model you pick."
        />
      </Card>
    </div>
  );
}
