import { RelayIndicator } from '@hearthscale/ui';

const stack: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
  alignItems: 'flex-end',
  maxWidth: 320,
};

/** Connected is the only state with a gold dot. */
export function Connected() {
  return (
    <div style={stack}>
      <RelayIndicator status="connected" />
    </div>
  );
}

/** Every state the relay can report, in the order it degrades. */
export function AllStates() {
  return (
    <div style={stack}>
      <RelayIndicator status="connected" />
      <RelayIndicator status="connecting" />
      <RelayIndicator status="reconnecting" />
      <RelayIndicator status="offline" />
      <RelayIndicator status="unauthorized" />
      <RelayIndicator status="unavailable" />
      <RelayIndicator status="loading" />
    </div>
  );
}
