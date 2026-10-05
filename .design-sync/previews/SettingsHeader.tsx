import { SettingsHeader, UiIcon } from '@hearthscale/ui';

// A settings detail page's lockup, at the two plate sizes the shell uses:
// the app page's 52 px plate and the connector page's 40 px mark.

const stage: React.CSSProperties = {
  width: 460,
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
};

const plate = (size: number, name: 'app' | 'headless') => (
  <span
    style={{
      display: 'grid',
      placeItems: 'center',
      width: size,
      height: size,
      borderRadius: 'var(--r-card)',
      background: 'var(--hov)',
      boxShadow: 'inset 0 1px 0 var(--glossline), var(--ring)',
      color: 'var(--text)',
    }}
  >
    <UiIcon name={name} size={Math.round(size * 0.65)} />
  </span>
);

/** The app page: a 52 px plate and one 22 px line of name. */
export function NameOnly() {
  return (
    <div className="hs-shell" style={stage}>
      <SettingsHeader plate={plate(52, 'app')} name="Ash" />
    </div>
  );
}

/** The connector page: a smaller mark, and a coloured state line under the name. */
export function WithSub() {
  return (
    <div className="hs-shell" style={stage}>
      <SettingsHeader
        plate={plate(40, 'headless')}
        name="filesystem"
        sub={<span style={{ color: 'var(--ok)' }}>connected</span>}
      />
    </div>
  );
}

/** A name longer than the column ellipsises; the header keeps its height. */
export function LongName() {
  return (
    <div className="hs-shell" style={stage}>
      <SettingsHeader
        plate={plate(52, 'app')}
        name="A remarkably long application name that cannot fit its column"
        sub={<span style={{ color: 'var(--mut)' }}>published by the Browser plugin</span>}
      />
    </div>
  );
}
