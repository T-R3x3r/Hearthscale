import { HearthAvatar, AVATAR_COLORWAYS, Notice, GoldActionButton } from '@hearthscale/ui';

const caption: React.CSSProperties = { marginTop: 10, fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--dim)', fontFamily: 'var(--font-mono)' };
const cell: React.CSSProperties = { display: 'flex', flexDirection: 'column', alignItems: 'center' };

/** The resting mark, breathing. The default in every surface. */
export function Default() {
  return (
    <div style={cell}>
      <HearthAvatar size={64} />
      <p style={caption}>idle</p>
    </div>
  );
}

/** Every product state. Each is scripted and partly random, so two avatars never sync up. */
export function States() {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 30, justifyContent: 'center' }}>
      {(
        [
          'idle',
          'attentive',
          'thinking',
          'pondering',
          'casting',
          'happy',
          'greeting',
          'alert',
          'sad',
          'asleep',
        ] as const
      ).map((state) => (
        <div key={state} style={cell}>
          <HearthAvatar state={state} size={44} />
          <p style={caption}>{state}</p>
        </div>
      ))}
    </div>
  );
}

/** Ember is the assistant and the default; the other nine are for per-identity avatars only. */
export function Colorways() {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 26, justifyContent: 'center' }}>
      {AVATAR_COLORWAYS.map((colorway) => (
        <div key={colorway} style={cell}>
          <HearthAvatar colorway={colorway} state="attentive" size={36} />
          <p style={caption}>{colorway}</p>
        </div>
      ))}
    </div>
  );
}

/** `size` is the mark height, the same unit as `<Mark height>`. Below ~15px use `HearthPulse`. */
export function Sizes() {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 34 }}>
      {[120, 44, 28, 18].map((size) => (
        <div key={size} style={cell}>
          <HearthAvatar size={size} state="attentive" />
          <p style={caption}>{size}</p>
        </div>
      ))}
    </div>
  );
}

/** The avatar never carries an error alone — `asleep` and `sad` ride inside a Notice. */
export function InANotice() {
  return (
    <div style={{ width: '100%', maxWidth: 560 }}>
      <Notice>
        <HearthAvatar size={20} state="asleep" />
        <span>Your Mac mini is offline. Nothing can answer until it wakes.</span>
        <GoldActionButton onClick={() => {}}>Devices</GoldActionButton>
      </Notice>
    </div>
  );
}
