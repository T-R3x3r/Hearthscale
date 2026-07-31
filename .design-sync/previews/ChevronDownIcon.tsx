import { ChevronDownIcon, IconButton } from '@hearthscale/ui';

// Opens a picker downwards — the device·model trigger.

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
      {[14, 18, 24, 40].map((size) => (
        <div key={size} style={cell}>
          <ChevronDownIcon size={size} />
          <span style={caption}>{size}px</span>
        </div>
      ))}
    </div>
  );
}

/** Inheriting a row's colour, and stroked gold for accent placements. */
export function Colours() {
  return (
    <div style={row}>
      <div style={cell}>
        <ChevronDownIcon size={24} />
        <span style={caption}>currentColor</span>
      </div>
      <div style={{ ...cell, color: 'var(--fg2)' }}>
        <ChevronDownIcon size={24} />
        <span style={caption}>fg2</span>
      </div>
      <div style={cell}>
        <ChevronDownIcon size={24} stroke="var(--gold)" strokeWidth={1.8} />
        <span style={caption}>gold</span>
      </div>
    </div>
  );
}

/** On the control it normally rides. */
export function InAButton() {
  return (
    <div style={row}>
      <IconButton aria-label="ChevronDownIcon">
        <ChevronDownIcon size={15} />
      </IconButton>
      <IconButton aria-label="ChevronDownIcon" size="lg" variant="bordered">
        <ChevronDownIcon size={18} />
      </IconButton>
    </div>
  );
}
