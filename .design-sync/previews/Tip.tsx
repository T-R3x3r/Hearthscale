import { Tip } from '@hearthscale/ui';

const stage: React.CSSProperties = {
  position: 'relative',
  display: 'flex',
  gap: 18,
  padding: 18,
  borderRadius: 12,
  background:
    'radial-gradient(220px 160px at 25% 20%, rgba(94,150,196,.2), transparent 70%), var(--win)',
  border: '1px solid var(--winb)',
};

/** The single-line label tip. */
export function Label() {
  return (
    <div className="hs-shell" style={stage}>
      <Tip title="New session" />
    </div>
  );
}

/** Title over a muted sub-line — the two-row recipe. */
export function WithSub() {
  return (
    <div className="hs-shell" style={stage}>
      <Tip title="qwen3-4b" sub="Runs on this device" />
    </div>
  );
}

/** With a trailing keyboard chip. */
export function WithChip() {
  return (
    <div className="hs-shell" style={stage}>
      <Tip title="Toggle sidebar" chip="Ctrl B" />
    </div>
  );
}
