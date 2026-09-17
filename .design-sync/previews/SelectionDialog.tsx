import { ChatGlyph, ClockGlyph, MarketGlyph, SelectionDialog, TerminalGlyph } from '@hearthscale/ui';

// The modal list of things to pick, each with a switch, and one action that takes the picks. The
// dialog opens itself in the top layer, so the card is the whole viewport it centres in.

const stage: React.CSSProperties = {
  position: 'relative',
  width: '100%',
  height: 500,
  overflow: 'hidden',
  borderRadius: 12,
  background:
    'radial-gradient(320px 220px at 20% 10%, rgba(94,150,196,.22), transparent 70%), radial-gradient(300px 260px at 85% 90%, rgba(255,157,46,.16), transparent 70%), var(--bg)',
};

const apps = [
  { id: 'chat', name: 'Chat', icon: <ChatGlyph size={16} /> },
  { id: 'schedules', name: 'Schedules', icon: <ClockGlyph size={16} /> },
  { id: 'terminal', name: 'Terminal', icon: <TerminalGlyph size={16} /> },
  { id: 'marketplace', name: 'Marketplace', icon: <MarketGlyph size={16} /> },
];

/** Picking the apps a pack installs, two of them on. */
export function Apps() {
  return (
    <div className="hs-shell" style={stage}>
      <SelectionDialog
        title="Install from this pack?"
        description="Pick the apps to add. Each one appears in the sidebar once it is installed."
        options={apps}
        selected={['chat', 'schedules']}
        onChange={() => {}}
        action="Install 2 apps"
        onSubmit={() => {}}
        onCancel={() => {}}
      />
    </div>
  );
}

/** Saving, with the list locked, and the error a failed save leaves under it. */
export function Busy() {
  return (
    <div className="hs-shell" style={stage}>
      <SelectionDialog
        title="Install from this pack?"
        description="Pick the apps to add. Each one appears in the sidebar once it is installed."
        options={apps.slice(0, 2)}
        selected={['chat']}
        onChange={() => {}}
        action="Install 1 app"
        onSubmit={() => {}}
        onCancel={() => {}}
        busy
        error="The registry did not answer. Try again in a moment."
      />
    </div>
  );
}

/** Nothing to pick. */
export function Empty() {
  return (
    <div className="hs-shell" style={stage}>
      <SelectionDialog
        title="Add a connector"
        description="Connectors this app can use appear here."
        options={[]}
        selected={[]}
        onChange={() => {}}
        action="Add"
        onSubmit={() => {}}
        onCancel={() => {}}
        emptyMessage="No connector is installed yet. The Marketplace has them."
      />
    </div>
  );
}
