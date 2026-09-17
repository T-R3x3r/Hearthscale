import { Mark } from '@hearthscale/ui';

const row: React.CSSProperties = { display: 'flex', alignItems: 'flex-end', gap: 28 };
const caption: React.CSSProperties = { marginTop: 8, fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--dim)', fontFamily: 'var(--font-mono)' };

export function Default() {
  return (
    <div>
      <Mark />
      <p style={caption}>27 × 21 — the sidebar size</p>
    </div>
  );
}

export function Sizes() {
  return (
    <div style={row}>
      {[
        [27, 21],
        [40, 31],
        [52, 41],
        [80, 63],
      ].map(([w, h]) => (
        <div key={w}>
          <Mark width={w} height={h} />
          <p style={caption}>
            {w}×{h}
          </p>
        </div>
      ))}
    </div>
  );
}

/** The mark holds the gradient against the dark palette without inversion. */
export function OnDark() {
  return (
    <div style={{ background: '#010409', padding: 28, borderRadius: 12, display: 'inline-block' }}>
      <Mark width={52} height={41} />
    </div>
  );
}
