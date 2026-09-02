import { SettingsTitle } from '@hearthscale/ui';

/** The shell's shortcuts as the dispatcher binds them. */
export const KEY_ROWS = [
  { id: 'k-sidebar', action: 'Toggle sidebar', keys: 'Ctrl+B' },
  { id: 'k-panel', action: 'Toggle panel', keys: 'Ctrl+.' },
  { id: 'k-tab', action: 'New browser tab', keys: 'Ctrl+T' },
  { id: 'k-files', action: 'Open files panel', keys: 'Ctrl+P' },
  { id: 'k-settings', action: 'Open settings', keys: 'Ctrl+,' },
  { id: 'k-send', action: 'Send message', keys: 'Enter' },
  { id: 'k-newline', action: 'New line', keys: 'Shift+Enter' },
];

export function KeybindingsPage() {
  return (
    <>
      <SettingsTitle
        title="Keybindings"
        sub="Shortcuts across the shell. Apps can register their own."
      />
      {KEY_ROWS.map((k) => (
        <div
          key={k.id}
          className="hs-setrow"
          data-row={k.id}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            padding: '12px 2px',
            borderBottom: '1px solid var(--line)',
          }}
        >
          <span style={{ flex: 1, fontSize: 13.5, color: 'var(--text)' }}>{k.action}</span>
          <span
            style={{
              padding: '2px 7px',
              borderRadius: 6,
              background: 'var(--hov)',
              fontFamily: 'var(--font-mono)',
              fontSize: 11,
              color: 'var(--mut)',
              flex: 'none',
            }}
          >
            {k.keys}
          </span>
        </div>
      ))}
    </>
  );
}
