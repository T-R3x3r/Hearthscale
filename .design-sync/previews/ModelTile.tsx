import { BrandMark, ModelTile } from '@hearthscale/ui';

// The square tile beside a model: a maker's mark, a maker's avatar, or the first letter of an
// author with neither. The Server dashboard paints it white with dark ink, as Hugging Face draws
// a maker's avatar, so a transparent logo keeps its shape on the dark scheme.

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

/** The row size and the header size, each carrying a maker's mark. */
export function Sizes() {
  return (
    <div className="hs-shell" style={stage}>
      {[40, 56].map((size) => (
        <div key={size} style={cell}>
          <ModelTile size={size} style={{ background: '#fff', color: '#111' }}>
            <BrandMark brand="qwen" size={Math.round(size * 0.58)} />
          </ModelTile>
          <span style={caption}>{size}px</span>
        </div>
      ))}
    </div>
  );
}

/** What the tile holds: a mark, an author's initial, and the neutral tile with no ink set. */
export function Contents() {
  return (
    <div className="hs-shell" style={stage}>
      <div style={cell}>
        <ModelTile size={40} style={{ background: '#fff', color: '#111' }}>
          <BrandMark brand="mistral" size={23} />
        </ModelTile>
        <span style={caption}>mark</span>
      </div>
      <div style={cell}>
        <ModelTile size={40} style={{ background: '#fff', color: '#111', fontWeight: 600 }}>
          T
        </ModelTile>
        <span style={caption}>initial</span>
      </div>
      <div style={cell}>
        <ModelTile size={40}>
          <BrandMark brand="meta" size={23} />
        </ModelTile>
        <span style={caption}>neutral</span>
      </div>
    </div>
  );
}
