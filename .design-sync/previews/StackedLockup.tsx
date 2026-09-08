import { StackedLockup } from '@hearthscale/ui';

// The mark over the wordmark, for the surfaces that have height rather than width: a sign-in
// screen, an empty state, an about box. `scale` moves the whole lockup at once — the gap, the mark
// and the wordmark — so the geometry never has to be re-spaced by eye.

const stage: React.CSSProperties = {
  display: 'grid',
  placeItems: 'center',
  width: 360,
  padding: 32,
  borderRadius: 12,
  background: 'var(--panel)',
  border: '1px solid var(--line)',
};
const caption: React.CSSProperties = {
  marginTop: 14,
  fontFamily: 'var(--font-mono)',
  fontSize: 10,
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  color: 'var(--fg3)',
};

/** The lockup at its own size. */
export function Default() {
  return (
    <div style={stage}>
      <StackedLockup />
    </div>
  );
}

/** Scaled down for a card, and up for a first-run screen. */
export function Scaled() {
  return (
    <div style={{ ...stage, gridAutoFlow: 'column', gap: 40, placeItems: 'end center' }}>
      <div style={{ display: 'grid', placeItems: 'center' }}>
        <StackedLockup scale={0.6} />
        <span style={caption}>0.6</span>
      </div>
      <div style={{ display: 'grid', placeItems: 'center' }}>
        <StackedLockup scale={1.4} />
        <span style={caption}>1.4</span>
      </div>
    </div>
  );
}
