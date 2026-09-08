import { UiIcon } from '@hearthscale/ui';

// The interface's marks by role. Every place the UI names a topic draws through this table, so a
// topic wears one mark everywhere and a drop-in icon set replaces all of them at once. The
// transcript's tool marks are a second vocabulary and are not here.

const stage: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(4, 1fr)',
  gap: 18,
  width: 440,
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

const ROLES = [
  'general',
  'appearance',
  'keybindings',
  'providers',
  'connectors',
  'integrations',
  'skills',
  'permissions',
  'schedules',
  'about',
  'archive',
  'sessions',
  'publishes',
  'app',
  'plugin',
  'marketplace',
] as const;

/** Every role, at the nav row's size. */
export function Roles() {
  return (
    <div className="hs-shell" style={stage}>
      {ROLES.map((name) => (
        <div key={name} style={cell}>
          <UiIcon name={name} size={16} />
          <span style={caption}>{name}</span>
        </div>
      ))}
    </div>
  );
}

/** The four sizes the shell draws a role at: a nav row, the collapsed rail, a grant group's head,
 *  and an app page's plate. An app that ships its own icon takes exactly these. */
export function Sizes() {
  return (
    <div className="hs-shell" style={{ ...stage, gridTemplateColumns: 'repeat(4, 1fr)', alignItems: 'end' }}>
      {[14, 16, 18, 34].map((size) => (
        <div key={size} style={cell}>
          <UiIcon name="app" size={size} />
          <span style={caption}>{size}px</span>
        </div>
      ))}
    </div>
  );
}
