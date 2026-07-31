import { OverflowIcon, IconButton } from '@hearthscale/ui';

// Three dots — the per-row overflow trigger (14×14 viewBox).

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
          <OverflowIcon size={size} />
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
      <IconButton aria-label="OverflowIcon">
        <OverflowIcon />
      </IconButton>
      <IconButton aria-label="OverflowIcon" size="lg" variant="bordered">
        <OverflowIcon size={16} />
      </IconButton>
    </div>
  );
}
