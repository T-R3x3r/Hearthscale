import { Tip } from '@hearthscale/ui';

// Tips render at opacity 0 until their `hs-tipwrap` parent hovers; the
// previews force them visible and pin them in flow.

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

const shown: React.CSSProperties = { position: 'static', opacity: 1 };

/** The single-line label tip. */
export function Label() {
  return (
    <div className="hs-shell" style={stage}>
      <Tip title="New session" style={shown} />
    </div>
  );
}

/** Title over a muted sub-line — the two-row recipe. */
export function WithSub() {
  return (
    <div className="hs-shell" style={stage}>
      <Tip title="qwen3-4b" sub="Runs on this device" style={shown} />
    </div>
  );
}

/** With a trailing keyboard chip. */
export function WithChip() {
  return (
    <div className="hs-shell" style={stage}>
      <Tip title="Toggle sidebar" chip="Ctrl B" style={shown} />
    </div>
  );
}
