import { ThinkingControl } from '@hearthscale/ui';

// The control is the thinking mark with the level in force; the menu of
// Default and the model's levels opens under it on a click.

const row: React.CSSProperties = {
  position: 'relative',
  display: 'flex',
  alignItems: 'center',
  gap: 18,
  padding: '8px 12px',
};

/** A model that thinks at every level: Off, three budgets and Max. */
export function EveryLevel() {
  return (
    <div className="hs-shell" style={row}>
      <ThinkingControl
        levels={['none', 'low', 'medium', 'high', 'max']}
        level="medium"
        byDefault="none"
        picked
        onChange={() => {}}
      />
    </div>
  );
}

/** A conversation at the default, Off: Default is checked. */
export function DefaultLevel() {
  return (
    <div className="hs-shell" style={row}>
      <ThinkingControl
        levels={['none', 'low', 'medium', 'high', 'max']}
        level="none"
        byDefault="none"
        picked={false}
        onChange={() => {}}
      />
    </div>
  );
}

/** A model trained at three levels that always thinks: no Off. */
export function TrainedLevels() {
  return (
    <div className="hs-shell" style={row}>
      <ThinkingControl
        levels={['low', 'medium', 'high']}
        level="high"
        byDefault="medium"
        picked
        onChange={() => {}}
      />
    </div>
  );
}

/** A model with no Off whose own settings think at none of its levels:
 *  the mark alone. */
export function OwnSettings() {
  return (
    <div className="hs-shell" style={row}>
      <ThinkingControl
        levels={['low', 'medium', 'high']}
        level={null}
        byDefault={null}
        picked={false}
        onChange={() => {}}
      />
    </div>
  );
}
