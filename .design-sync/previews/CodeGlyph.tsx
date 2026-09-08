import { CodeGlyph, LiveStatus } from '@hearthscale/ui';

// Code, or a script run against a page — a Remix Icon (https://remixicon.com/) in the shell's icon vocabulary.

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
          <CodeGlyph size={size} />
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
        <CodeGlyph size={16} />
        <span style={caption}>text</span>
      </div>
      <div style={{ ...cell, color: 'var(--mut)' }}>
        <CodeGlyph size={16} />
        <span style={caption}>mut</span>
      </div>
      <div style={{ ...cell, color: 'var(--accent)' }}>
        <CodeGlyph size={16} />
        <span style={caption}>accent</span>
      </div>
    </div>
  );
}

/** In front of the transcript's live status line, which is where a turn wears it. */
export function InTheTranscript() {
  return (
    <div className="hs-shell" style={panel}>
      <LiveStatus icon={<CodeGlyph size={16} />} label="Running a page script" meta="4s" />
    </div>
  );
}
