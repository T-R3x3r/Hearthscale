import { ProjectGlyph } from '@hearthscale/ui';

// A project folder in the sidebar — four Remix Icon (https://remixicon.com/) folders under one
// component: open or closed, holding sessions or empty.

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

/** The four faces: fill while the project holds sessions, line while it is empty. */
export function States() {
  return (
    <div className="hs-shell" style={stage}>
      {[
        { open: false, empty: false, label: 'closed' },
        { open: true, empty: false, label: 'open' },
        { open: false, empty: true, label: 'closed · empty' },
        { open: true, empty: true, label: 'open · empty' },
      ].map((state) => (
        <div key={state.label} style={cell}>
          <ProjectGlyph open={state.open} empty={state.empty} size={16} />
          <span style={caption}>{state.label}</span>
        </div>
      ))}
    </div>
  );
}

/** On the sidebar's project row, where it takes the row's muted ink. */
export function InTheSidebar() {
  return (
    <div className="hs-shell" style={{ ...stage, flexDirection: 'column', alignItems: 'stretch', width: 240 }}>
      <div
        className="hs-projrow hs-hovbox-ink hs-inkmut"
        style={{ display: 'flex', alignItems: 'center', gap: 8, height: 28, padding: '0 8px', fontSize: 'var(--fs-row)' }}
      >
        <ProjectGlyph open={false} empty={false} size={15} />
        Hearthscale
      </div>
      <div
        className="hs-projrow hs-hovbox-ink hs-inkmut"
        style={{ display: 'flex', alignItems: 'center', gap: 8, height: 28, padding: '0 8px', fontSize: 'var(--fs-row)' }}
      >
        <ProjectGlyph open empty size={15} />
        Scratch
      </div>
    </div>
  );
}
