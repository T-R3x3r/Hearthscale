import { ArtifactCard, TableGlyph } from '@hearthscale/ui';

// Rows and columns: a spreadsheet, a CSV — a Remix Icon (https://remixicon.com/) in the shell's icon vocabulary.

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

const panel: React.CSSProperties = {
  width: 296,
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
};

/** The glyph at the shell's working sizes. */
export function Sizes() {
  return (
    <div className="hs-shell" style={stage}>
      {[16, 18, 20].map((size) => (
        <div key={size} style={cell}>
          <TableGlyph size={size} />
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
        <TableGlyph size={16} />
        <span style={caption}>text</span>
      </div>
      <div style={{ ...cell, color: 'var(--mut)' }}>
        <TableGlyph size={16} />
        <span style={caption}>mut</span>
      </div>
      <div style={{ ...cell, color: 'var(--accent)' }}>
        <TableGlyph size={16} />
        <span style={caption}>accent</span>
      </div>
    </div>
  );
}

/** As the kind mark on an artifact card, which is where a written file wears it. */
export function OnAnArtifact() {
  return (
    <div className="hs-shell" style={panel}>
      <ArtifactCard kind="table" name="sales-2026.csv" size={24576} onClick={() => {}} />
    </div>
  );
}
