import { ShellToggle } from '@hearthscale/ui';

// The settings surface's switch, on its own, for a row whose shape is not a settings row —
// a model's pin on the inference dashboard's Loaded page. Without `onFlip` it is inert.

const stage: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 18,
  padding: '14px 18px',
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
};

/** On and off. */
export function OnAndOff() {
  return (
    <div className="hs-shell" style={stage}>
      <ShellToggle on={false} label="Off" onFlip={() => {}} />
      <ShellToggle on label="On" onFlip={() => {}} />
    </div>
  );
}

/** Inert: no `onFlip`, so the switch states a fact and takes no press. */
export function Inert() {
  return (
    <div className="hs-shell" style={stage}>
      <ShellToggle on={false} label="Off and unavailable" />
      <ShellToggle on label="On and unavailable" />
    </div>
  );
}
