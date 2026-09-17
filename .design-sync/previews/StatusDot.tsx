import { StatusDot } from '@hearthscale/ui';

const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 26 };
const cell: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 10,
};
const caption: React.CSSProperties = {
  fontFamily: 'var(--font-mono)',
  fontSize: 9.5,
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  color: 'var(--dim)',
};

/** Gold means reachable; grey means it is not. There is no third state. */
export function States() {
  return (
    <div style={row}>
      <div style={cell}>
        <StatusDot on ring />
        <span style={caption}>online</span>
      </div>
      <div style={cell}>
        <StatusDot on />
        <span style={caption}>on, no ring</span>
      </div>
      <div style={cell}>
        <StatusDot on={false} />
        <span style={caption}>offline</span>
      </div>
    </div>
  );
}

export function Sizes() {
  return (
    <div style={row}>
      {[6, 7, 8, 12].map((size) => (
        <div key={size} style={cell}>
          <StatusDot size={size} on ring />
          <span style={caption}>{size}px</span>
        </div>
      ))}
    </div>
  );
}

/** In place: 6px in a header readout, 8px with a ring on a device row. */
export function InPlace() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <StatusDot size={6} />
        <span style={caption}>Relay connected</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <StatusDot on ring />
        <div>
          <p style={{ margin: 0, fontSize: 14.5, fontWeight: 600 }}>Mac mini (living room)</p>
          <p style={{ margin: '3px 0 0', fontSize: 12.5, color: 'var(--mut)' }}>
            Online now · Apple M2 Pro · 32 GB
          </p>
        </div>
      </div>
    </div>
  );
}
