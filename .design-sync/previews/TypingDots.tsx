import { TypingDots, HearthPulse, MonoLabel } from '@hearthscale/ui';

const thread: React.CSSProperties = { width: '100%', maxWidth: 700 };
const caption: React.CSSProperties = { marginTop: 10, fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--fg3)', fontFamily: 'var(--font-mono)' };

/** Deprecated. It now renders `<HearthPulse>` — the gold dots are gone. */
export function Default() {
  return (
    <div style={thread}>
      <TypingDots />
      <p style={caption}>Deprecated alias</p>
    </div>
  );
}

/** What to write instead: the pulse under the reply, with its elapsed time. */
export function UseThisInstead() {
  return (
    <div style={{ ...thread, display: 'flex', alignItems: 'center', gap: 9 }}>
      <HearthPulse size={15} state="thinking" />
      <MonoLabel>4.2s</MonoLabel>
    </div>
  );
}
