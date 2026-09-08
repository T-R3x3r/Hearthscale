import { SessionStatusGlyph } from '@hearthscale/ui';

// The mark in front of a session row. It is the shell's own drawing, not an icon: no role, so no
// drop-in set replaces it. The three layers cross-fade, so a state change never pops.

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
const cell: React.CSSProperties = { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 };
const caption: React.CSSProperties = {
  fontFamily: 'var(--font-mono)',
  fontSize: 9.5,
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  color: 'var(--dim)',
};

/** An empty ring at rest, a turning arc while a turn runs, a filled dot for a turn finished unseen. */
export function States() {
  return (
    <div className="hs-shell" style={stage}>
      {(['rest', 'working', 'unread'] as const).map((state) => (
        <div key={state} style={cell}>
          <SessionStatusGlyph state={state} size={14} />
          <span style={caption}>{state}</span>
        </div>
      ))}
    </div>
  );
}

/** On the session rows it leads, where the ring is dimmer than the title beside it. */
export function InTheList() {
  return (
    <div className="hs-shell" style={{ ...stage, flexDirection: 'column', alignItems: 'stretch', width: 250 }}>
      {[
        { state: 'rest', title: 'Vendor the interface font' },
        { state: 'working', title: 'Port the Cupertino theme' },
        { state: 'unread', title: 'Regenerate the colourways' },
      ].map((row) => (
        <div
          key={row.title}
          className="hs-sessrow hs-hovbox-ink hs-inkmut"
          style={{ display: 'flex', alignItems: 'center', gap: 8, height: 30, padding: '0 8px', fontSize: 'var(--fs-row)' }}
        >
          <SessionStatusGlyph state={row.state as 'rest' | 'working' | 'unread'} size={14} />
          {row.title}
        </div>
      ))}
    </div>
  );
}
