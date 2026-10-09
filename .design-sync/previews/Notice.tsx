import { Notice, Label } from '@hearthscale/ui';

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
        <button type="button" className="hs-link" onClick={() => {}}>
          Pair one
        </button>
      </Notice>
      <Notice>
        All paired devices are offline. Start Hearthscale on a device.
        <button type="button" className="hs-link" onClick={() => {}}>
          View devices
        </button>
      </Notice>
      <Notice>
        The relay connection dropped. Reconnecting automatically; interrupted prompts are never
        replayed.
        <button type="button" className="hs-link" onClick={() => {}}>
          Reconnect now
        </button>
      </Notice>
    </div>
  );
}

/** In the transcript: a status word, the explanation, then the remedy. */
export function TranscriptNotice() {
  return (
    <div style={stack}>
      <Notice>
        <Label>Stopped</Label>
        Generation was stopped before it finished.
      </Notice>
      <Notice>
        <Label>Device offline</Label>
        The model could not finish this response.
        <button type="button" className="hs-link" onClick={() => {}}>
          Use prompt again
        </button>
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
