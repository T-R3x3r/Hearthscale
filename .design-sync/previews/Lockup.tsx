import { Lockup } from '@hearthscale/ui';

const caption: React.CSSProperties = {
  marginTop: 10,
  fontSize: 10,
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  color: 'var(--dim)',
  fontFamily: 'var(--font-mono)',
};

export function Default() {
  return (
    <div>
      <Lockup />
      <p style={caption}>Sidebar header — the only sanctioned pairing</p>
    </div>
  );
}

/** Collapsed rail: the wordmark drops, the mark keeps its box and x-position. */
export function MarkOnly() {
  return (
    <div style={{ width: 58, background: 'var(--glass)', paddingBlock: 12, borderRadius: 8 }}>
      <Lockup markOnly />
    </div>
  );
}

/** In place, on the sidebar surface it actually sits on. */
export function InSidebar() {
  return (
    <div style={{ width: 280, background: 'var(--glass)', paddingBlock: 12, borderRadius: 8 }}>
      <Lockup />
    </div>
  );
}
