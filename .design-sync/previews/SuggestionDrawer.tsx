import { SuggestionDrawer } from '@hearthscale/ui';

// An agent's proposal of something to install, as a drawer on the composer's top edge.

const stage: React.CSSProperties = {
  width: 520,
  display: 'flex',
  flexDirection: 'column',
  gap: 24,
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
};

const noop = () => undefined;

/** Offered, installing, and what the install answered. */
export function States() {
  return (
    <div className="hs-shell" style={stage}>
      <SuggestionDrawer name="Scratch Note" busy={false} onInstall={noop} onDismiss={noop} />
      <SuggestionDrawer name="Scratch Note" busy onInstall={noop} onDismiss={noop} />
      <SuggestionDrawer
        name="Scratch Note"
        note="Scratch Note could not be installed: the catalogue did not answer."
        busy={false}
        onInstall={noop}
        onDismiss={noop}
      />
    </div>
  );
}
