import { TuneGlyph } from '@hearthscale/ui';

// The mark browsers put at the left of an address bar for the site's own
// controls.

const stage: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 22,
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
};
const cell: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 8,
};
const caption: React.CSSProperties = {
  fontFamily: 'var(--font-mono)',
  fontSize: 9.5,
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  color: 'var(--dim)',
};

/** At the sizes the address bar and the menus use it. */
export function Sizes() {
  return (
    <div className="hs-shell" style={stage}>
      {[13, 15, 18].map((size) => (
        <div key={size} style={cell}>
          <span style={{ display: 'grid', placeItems: 'center', height: 24, color: 'var(--mut)' }}>
            <TuneGlyph size={size} />
          </span>
          <span style={caption}>{size}px</span>
        </div>
      ))}
    </div>
  );
}

/** In an address bar's left button, at rest and under the pointer. */
export function InAddressBar() {
  return (
    <div className="hs-shell" style={stage}>
      <div style={cell}>
        <span style={{ display: 'grid', placeItems: 'center', width: 24, height: 24, borderRadius: 6, color: 'var(--mut)' }}>
          <TuneGlyph size={15} />
        </span>
        <span style={caption}>rest</span>
      </div>
      <div style={cell}>
        <span
          style={{
            display: 'grid',
            placeItems: 'center',
            width: 24,
            height: 24,
            borderRadius: 6,
            color: 'var(--text)',
            background: 'var(--hov)',
          }}
        >
          <TuneGlyph size={15} />
        </span>
        <span style={caption}>hover</span>
      </div>
    </div>
  );
}
