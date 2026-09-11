import { MaskedGlyph } from '@hearthscale/ui';

// A picture in the text colour: the image is the mask and the ink is currentColor, so an app's
// icon file or a Marketplace entry's picture follows the scheme whatever colour it carries.

const flame =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#ff9d2e" d="M12 23C7.86 23 4.5 19.64 4.5 15.5c0-2.15.9-4.1 2.36-5.46C8.2 8.77 11.5 6.5 11 1.5 17 5.5 20 9.5 14 15.5c1 0 2.5 0 5-2.47.27.77.5 1.6.5 2.47 0 4.14-3.36 7.5-7.5 7.5Z"/></svg>',
  );

const stage: React.CSSProperties = {
  display: 'flex',
  alignItems: 'flex-end',
  gap: 22,
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
};
const cell: React.CSSProperties = { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 };
const caption: React.CSSProperties = {
  fontFamily: 'var(--font-mono)',
  fontSize: 9.5,
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  color: 'var(--dim)',
};

/** An orange icon file drawn at the shell's working sizes, in the text colour. */
export function Sizes() {
  return (
    <div className="hs-shell" style={stage}>
      {[14, 16, 18].map((size) => (
        <div key={size} style={cell}>
          <MaskedGlyph svg={flame} size={size} />
          <span style={caption}>{size}px</span>
        </div>
      ))}
    </div>
  );
}

/** Inheriting the surrounding ink: text, muted, and the accent. */
export function Ink() {
  return (
    <div className="hs-shell" style={stage}>
      <div style={cell}>
        <MaskedGlyph svg={flame} size={16} />
        <span style={caption}>text</span>
      </div>
      <div style={{ ...cell, color: 'var(--mut)' }}>
        <MaskedGlyph svg={flame} size={16} />
        <span style={caption}>mut</span>
      </div>
      <div style={{ ...cell, color: 'var(--accent)' }}>
        <MaskedGlyph svg={flame} size={16} />
        <span style={caption}>accent</span>
      </div>
    </div>
  );
}
