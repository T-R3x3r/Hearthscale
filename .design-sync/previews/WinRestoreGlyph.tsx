import { WinRestoreGlyph } from '@hearthscale/ui';

// The restore caption glyph, drawn as Windows draws it.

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

/** In a caption button, at rest and hovered ink. */
export function InCaption() {
  return (
    <div className="hs-shell" style={{ ...stage, alignItems: 'center' }}>
      <div style={cell}>
        <span style={{ width: 42, height: 30, display: 'grid', placeItems: 'center', color: 'var(--mut)' }}>
          <WinRestoreGlyph />
        </span>
        <span style={caption}>rest</span>
      </div>
      <div style={cell}>
        <span
          style={{
            width: 42,
            height: 30,
            display: 'grid',
            placeItems: 'center',
            color: 'var(--text)',
            background: 'var(--hov)',
            borderRadius: 6,
          }}
        >
          <WinRestoreGlyph />
        </span>
        <span style={caption}>hover</span>
      </div>
    </div>
  );
}
