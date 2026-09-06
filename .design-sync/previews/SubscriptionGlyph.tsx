import { SubscriptionGlyph } from '@hearthscale/ui';

// A model reached through an AI subscription — a Remix Icon (https://remixicon.com/) in the shell's icon vocabulary.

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

/** The glyph at the shell's working sizes. */
export function Sizes() {
  return (
    <div className="hs-shell" style={stage}>
      {[13, 16, 20].map((size) => (
        <div key={size} style={cell}>
          <SubscriptionGlyph size={size} />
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
        <SubscriptionGlyph size={16} />
        <span style={caption}>text</span>
      </div>
      <div style={{ ...cell, color: 'var(--mut)' }}>
        <SubscriptionGlyph size={16} />
        <span style={caption}>mut</span>
      </div>
      <div style={{ ...cell, color: 'var(--accent)' }}>
        <SubscriptionGlyph size={16} />
        <span style={caption}>accent</span>
      </div>
    </div>
  );
}

/** On the glass button it normally rides. */
export function OnGlass() {
  return (
    <div className="hs-shell" style={stage}>
      <button
        className="hs-glassbtn"
        style={{
          width: 28,
          height: 28,
          borderRadius: 8,
          display: 'grid',
          placeItems: 'center',
          color: 'var(--mut)',
          cursor: 'pointer',
        }}
      >
        <SubscriptionGlyph size={15} />
      </button>
    </div>
  );
}
