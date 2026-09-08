import { ClockGlyph, NavRow } from '@hearthscale/ui';

// Schedules — a Remix Icon (https://remixicon.com/) in the shell's icon vocabulary.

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
          <ClockGlyph size={size} />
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
        <ClockGlyph size={16} />
        <span style={caption}>text</span>
      </div>
      <div style={{ ...cell, color: 'var(--mut)' }}>
        <ClockGlyph size={16} />
        <span style={caption}>mut</span>
      </div>
      <div style={{ ...cell, color: 'var(--accent)' }}>
        <ClockGlyph size={16} />
        <span style={caption}>accent</span>
      </div>
    </div>
  );
}

/** On the settings nav row it marks, at rest and selected. */
export function InTheNav() {
  return (
    <div className="hs-shell" style={{ ...panel, width: 220, display: 'flex', flexDirection: 'column', gap: 2 }}>
      <NavRow icon={<ClockGlyph size={14} />} name="Schedules" selected={false} onClick={() => {}} />
      <NavRow icon={<ClockGlyph size={14} />} name="Schedules" selected onClick={() => {}} />
    </div>
  );
}
