import { StopIcon, IconButton } from '@hearthscale/ui';

// Filled square — stop the running generation.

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
          <StopIcon size={size} />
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
      <IconButton aria-label="StopIcon">
        <StopIcon />
      </IconButton>
      <IconButton aria-label="StopIcon" size="lg" variant="bordered">
        <StopIcon size={16} />
      </IconButton>
    </div>
  );
}
