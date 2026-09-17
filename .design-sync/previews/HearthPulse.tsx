import { HearthPulse, MonoLabel, ChatBubble } from '@hearthscale/ui';

const caption: React.CSSProperties = { marginTop: 10, fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--dim)', fontFamily: 'var(--font-mono)' };
const cell: React.CSSProperties = { display: 'flex', flexDirection: 'column', alignItems: 'flex-start' };

/** Medley: holds one behaviour for a few seconds, then drifts into another. */
export function Default() {
  return (
    <div style={cell}>
      <HearthPulse size={30} state="thinking" />
      <p style={caption}>Medley · the shipped default</p>
    </div>
  );
}

/** The five behaviours, plus rest. At rest every one is identical to the mark. */
export function Family() {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 34 }}>
      {(['flame', 'ember', 'spark', 'fan', 'wave'] as const).map((variant) => (
        <div key={variant} style={cell}>
          <HearthPulse variant={variant} state="thinking" size={30} />
          <p style={caption}>{variant}</p>
        </div>
      ))}
      <div style={cell}>
        <HearthPulse size={30} />
        <p style={caption}>idle</p>
      </div>
    </div>
  );
}

/** `size` is the mark height, the same unit as `<Mark height>`. */
export function Sizes() {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 30 }}>
      {[52, 30, 19, 15].map((size) => (
        <div key={size} style={cell}>
          <HearthPulse size={size} state="thinking" />
          <p style={caption}>{size}</p>
        </div>
      ))}
    </div>
  );
}

/** In place: anchored 16px under the reply, holding the elapsed time, so it
 *  travels down the page as tokens land rather than sitting above the composer. */
export function UnderTheReply() {
  return (
    <div style={{ width: '100%', maxWidth: 700 }}>
      <ChatBubble>Summarise the transcript I dropped in.</ChatBubble>
      <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.65, color: 'var(--text)' }}>
        Three threads, one decision, and an owner for each.
      </p>
      <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginTop: 16 }}>
        <HearthPulse size={15} state="thinking" />
        <MonoLabel>4.2s</MonoLabel>
      </div>
    </div>
  );
}
