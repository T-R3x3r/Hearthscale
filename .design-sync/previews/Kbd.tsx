import { Kbd } from '@hearthscale/ui';

// A key the person can press, as a small cap beside what it does.

const stage: React.CSSProperties = {
  display: 'flex',
  gap: 8,
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
};

/** The keys a request answers to. */
export function Keys() {
  return (
    <div className="hs-shell" style={stage}>
      <Kbd>Enter</Kbd>
      <Kbd>Esc</Kbd>
      <Kbd>1</Kbd>
      <Kbd>2</Kbd>
    </div>
  );
}
