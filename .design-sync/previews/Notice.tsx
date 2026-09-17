import { Notice, GoldActionButton, MonoLabel } from '@hearthscale/ui';

const stack: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: 8,
};

/** The chat surface's blocked states, exactly as they stack above the composer. */
export function ChatStates() {
  return (
    <div style={stack}>
      <Notice>
        No device is paired yet.
        <GoldActionButton onClick={() => {}}>Pair one</GoldActionButton>
      </Notice>
      <Notice>
        All paired devices are offline. Start Hearthscale on a device.
        <GoldActionButton onClick={() => {}}>View devices</GoldActionButton>
      </Notice>
      <Notice>
        The relay connection dropped. Reconnecting automatically; interrupted prompts are never
        replayed.
        <GoldActionButton onClick={() => {}}>Reconnect now</GoldActionButton>
      </Notice>
    </div>
  );
}

/** In the transcript: a mono status word, the explanation, then the remedy. */
export function TranscriptNotice() {
  return (
    <div style={stack}>
      <Notice>
        <MonoLabel>Stopped</MonoLabel>
        Generation was stopped before it finished.
      </Notice>
      <Notice>
        <MonoLabel>Device offline</MonoLabel>
        The model could not finish this response.
        <GoldActionButton onClick={() => {}}>Use prompt again</GoldActionButton>
      </Notice>
    </div>
  );
}

/** Bare: no action — a statement and nothing else. */
export function TextOnly() {
  return (
    <div style={stack}>
      <Notice>Device status: could not reach the broker.</Notice>
    </div>
  );
}
