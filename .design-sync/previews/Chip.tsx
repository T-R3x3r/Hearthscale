import { Chip, DocGlyph } from '@hearthscale/ui';

// A small named thing inside a row or a card: a file, an agent, a right. A mark may lead the words,
// and the title carries what does not fit, such as a file's whole path.

const stage: React.CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: 6,
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
};

/** Files a turn changed, with their marks and whole paths on hover. */
export function Files() {
  return (
    <div className="hs-shell" style={stage}>
      <Chip icon={<DocGlyph size={13} />} title="C:\\Users\\you\\notes\\overview.txt">
        overview.txt
      </Chip>
      <Chip icon={<DocGlyph size={13} />} title="C:\\Users\\you\\notes\\plan.md">
        plan.md
      </Chip>
    </div>
  );
}

/** A row of choices, such as a list's filters, one of them chosen. */
export function Choices() {
  return (
    <div className="hs-shell" style={stage}>
      <Chip selected onClick={() => {}}>
        All
      </Chip>
      <Chip selected={false} onClick={() => {}}>
        Active
      </Chip>
      <Chip selected={false} onClick={() => {}}>
        Paused
      </Chip>
      <Chip selected={false} onClick={() => {}}>
        Completed
      </Chip>
    </div>
  );
}

/** The five tones. */
export function Tones() {
  return (
    <div className="hs-shell" style={stage}>
      <Chip>Neutral</Chip>
      <Chip tone="info">Information</Chip>
      <Chip tone="ok">Allowed</Chip>
      <Chip tone="warn">Asks first</Chip>
      <Chip tone="bad">Refused</Chip>
    </div>
  );
}
