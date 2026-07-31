import { Toggle } from '@hearthscale/ui';

const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 18 };

export function States() {
  return (
    <div style={row}>
      <Toggle checked={false} onChange={() => {}} aria-label="Off" />
      <Toggle checked onChange={() => {}} aria-label="On" />
    </div>
  );
}

/** Disabled: the whole setting row dims around it, so the switch stays plain. */
export function Disabled() {
  return (
    <div style={{ ...row, opacity: 0.45 }}>
      <Toggle checked={false} disabled aria-label="Off and unavailable" />
      <Toggle checked disabled aria-label="On and unavailable" />
    </div>
  );
}
