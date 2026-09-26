import { TextInput } from '@hearthscale/ui';

// A one-line field with a box. The caret is the focus; the box shows no ring.

const stage: React.CSSProperties = {
  width: 320,
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
};

/** Words, and a number. */
export function Fields() {
  return (
    <div className="hs-shell" style={stage}>
      <TextInput placeholder="What must the summary keep?" />
      <TextInput variant="number" defaultValue={8192} />
    </div>
  );
}
