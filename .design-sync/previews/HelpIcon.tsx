import { HelpIcon, IconButton } from '@hearthscale/ui';

// Help — the landing's 20-unit stroked set, drawn on the `.hs-app` palette.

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
          <HelpIcon size={size} />
          <span style={caption}>{size}px</span>
        </div>
      ))}
    </div>
  );
}

/** Inheriting a row's colour. */
export function Colours() {
  return (
    <div style={row}>
      <div style={cell}>
        <HelpIcon size={24} />
        <span style={caption}>currentColor</span>
      </div>
      <div style={{ ...cell, color: 'var(--fg2)' }}>
        <HelpIcon size={24} />
        <span style={caption}>fg2</span>
      </div>
      <div style={{ ...cell, color: 'var(--gold)' }}>
        <HelpIcon size={24} />
        <span style={caption}>gold</span>
      </div>
    </div>
  );
}

/** On the control it normally rides. */
export function InAButton() {
  return (
    <div style={row}>
      <IconButton aria-label="Help">
        <HelpIcon size={15} />
      </IconButton>
      <IconButton aria-label="Help" size="lg" variant="bordered">
        <HelpIcon size={18} />
      </IconButton>
    </div>
  );
}
