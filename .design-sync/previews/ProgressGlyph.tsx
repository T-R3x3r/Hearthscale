import { ProgressGlyph } from '@hearthscale/ui';

// A download under way — eight Remix Icon (https://remixicon.com/) rings, one per eighth.

const stage: React.CSSProperties = {
  display: 'flex',
  alignItems: 'flex-end',
  gap: 22,
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--accent)',
};
const cell: React.CSSProperties = { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 };
const caption: React.CSSProperties = {
  fontFamily: 'var(--font-mono)',
  fontSize: 9.5,
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  color: 'var(--dim)',
};

/** The ring filling from one eighth to eight, at the title bar's size. */
export function Eighths() {
  return (
    <div className="hs-shell" style={stage}>
      {[1, 2, 3, 4, 5, 6, 7, 8].map((eighth) => (
        <div key={eighth} style={cell}>
          <ProgressGlyph eighth={eighth} size={18} />
          <span style={caption}>{eighth}/8</span>
        </div>
      ))}
    </div>
  );
}
