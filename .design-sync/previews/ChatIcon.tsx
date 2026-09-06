import { ChatIcon, CHAT_ICON_NAMES } from '@hearthscale/ui';

// The transcript's activity marks — Remix Icon (https://remixicon.com/) line variants, one per role.

const stage: React.CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'flex-end',
  gap: 18,
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--mut)',
};
const cell: React.CSSProperties = { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, width: 64 };
const caption: React.CSSProperties = {
  fontFamily: 'var(--font-mono)',
  fontSize: 9.5,
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  color: 'var(--dim)',
};

/** Every role at the transcript's 16px, in the muted ink a tool line wears. */
export function Vocabulary() {
  return (
    <div className="hs-shell" style={stage}>
      {CHAT_ICON_NAMES.map((name) => (
        <div key={name} style={cell}>
          <ChatIcon name={name} />
          <span style={caption}>{name}</span>
        </div>
      ))}
    </div>
  );
}
