import { LevelMark } from '@hearthscale/ui';

// The level in force at the head of a composer's footer: a press opens the level menu, which the
// shell draws. Bypass all permissions wears the error colour.

const stage: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: 8,
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
};

const noop = () => undefined;

/** Each level, and one with its menu open. */
export function Levels() {
  return (
    <div className="hs-shell" style={stage}>
      <LevelMark inForce="manual" open={false} onPress={noop} />
      <LevelMark inForce="auto" open onPress={noop} />
      <LevelMark inForce="skip" open={false} onPress={noop} />
      <LevelMark inForce="bypass" open={false} onPress={noop} />
    </div>
  );
}
