import { AppIcon, LinkRow, SettingsCard } from '@hearthscale/ui';

// A row that opens a page of its own: a mark, a title and its line, a state, and a chevron.

const stage: React.CSSProperties = {
  width: 480,
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
};

/** A list of connectors, one of them with no picture of its own. */
export function Connectors() {
  return (
    <div className="hs-shell" style={stage}>
      <SettingsCard>
        <LinkRow
          mark={<AppIcon src={null} role="connector" size={28} />}
          title="Scratch Echo"
          sub="Repeats what it is given."
          value="Connected"
          onOpen={() => {}}
        />
        <LinkRow
          mark={<AppIcon src={null} role="connector" size={28} />}
          title="Calendar"
          sub="Reads and writes your calendar."
          value="Not signed in"
          onOpen={() => {}}
        />
      </SettingsCard>
    </div>
  );
}
