import { useState } from 'react';
import { BranchGlyph, MItem, MenuSurface } from '@hearthscale/ui';

// A branch of a repository, and the changes read against it — a Remix Icon (https://remixicon.com/) in the shell's icon vocabulary.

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
const cell: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 8,
};
const caption: React.CSSProperties = {
  fontFamily: 'var(--font-mono)',
  fontSize: 9.5,
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  color: 'var(--dim)',
};

const menuStage: React.CSSProperties = {
  position: 'relative',
  width: 300,
  height: 150,
  borderRadius: 12,
  overflow: 'hidden',
  background: 'var(--win)',
  border: '1px solid var(--winb)',
};

/** The glyph at the shell's working sizes. */
export function Sizes() {
  return (
    <div className="hs-shell" style={stage}>
      {[16, 18, 20].map((size) => (
        <div key={size} style={cell}>
          <BranchGlyph size={size} />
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
        <BranchGlyph size={16} />
        <span style={caption}>text</span>
      </div>
      <div style={{ ...cell, color: 'var(--mut)' }}>
        <BranchGlyph size={16} />
        <span style={caption}>mut</span>
      </div>
      <div style={{ ...cell, color: 'var(--accent)' }}>
        <BranchGlyph size={16} />
        <span style={caption}>accent</span>
      </div>
    </div>
  );
}

/** On the menu row it marks. */
export function InAMenu() {
  const [element, setElement] = useState<HTMLSpanElement | null>(null);
  return (
    <div className="hs-shell" style={menuStage}>
      <span ref={setElement} style={{ position: 'absolute', left: 18, right: 18, top: 10 }} />
      {element && (
        <MenuSurface
          anchor={{ key: 'demo', element, closing: false }}
          minWidth={200}
          onDismiss={() => {}}
        >
          <MItem icon={<BranchGlyph size={14} />} label="feat/greenfield" />
        </MenuSurface>
      )}
    </div>
  );
}
