import { Composer } from '@hearthscale/ui';

const frame: React.CSSProperties = { maxWidth: 720, margin: '0 auto' };

export function Empty() {
  return (
    <div style={frame}>
      <Composer
        draft=""
        onDraftChange={() => {}}
        onSend={() => {}}
        canSend={false}
        placeholder="Message your local model"
      />
      <p
        style={{
          margin: '9px 0 0',
          textAlign: 'center',
          fontSize: 11.5,
          color: 'var(--fg3)',
        }}
      >
        Enter to send · Shift+Enter for a new line · runs on your hardware
      </p>
    </div>
  );
}

export function WithDraft() {
  return (
    <div style={frame}>
      <Composer
        draft="Summarise the release notes in docs/ and tell me what changed for Windows users."
        onDraftChange={() => {}}
        onSend={() => {}}
        canSend
      />
    </div>
  );
}

/** Mid-generation: send is replaced by the bordered stop control. */
export function Streaming() {
  return (
    <div style={frame}>
      <Composer draft="" onDraftChange={() => {}} onSend={() => {}} onStop={() => {}} canSend={false} />
    </div>
  );
}

/** No device online — the placeholder carries the reason. */
export function NoDevice() {
  return (
    <div style={frame}>
      <Composer
        draft=""
        onDraftChange={() => {}}
        onSend={() => {}}
        canSend={false}
        placeholder="Bring a paired device online to start chatting"
      />
    </div>
  );
}
