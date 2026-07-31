import { PinnedIcon, IconButton } from '@hearthscale/ui';

// The filled, gold-gradient pin shown on pinned conversation rows.

const row: React.CSSProperties = { display: 'flex', alignItems: 'flex-end', gap: 22 };
const cell: React.CSSProperties = { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 };
const caption: React.CSSProperties = {
  fontFamily: 'var(--font-mono)',
  fontSize: 9.5,
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  color: 'var(--fg3)',
};

/** The glyph at the sizes the product actually uses. */
export function Sizes() {
  return (
    <div style={row}>
      {[12, 16, 24, 40].map((size) => (
        <div key={size} style={cell}>
          <PinnedIcon size={size} />
          <span style={caption}>{size}px</span>
        </div>
      ))}
    </div>
  );
}

/** On the control it normally rides. */
export function InAButton() {
  return (
    <div style={row}>
      <IconButton aria-label="PinnedIcon">
        <PinnedIcon />
      </IconButton>
      <IconButton aria-label="PinnedIcon" size="lg" variant="bordered">
        <PinnedIcon size={16} />
      </IconButton>
    </div>
  );
}
