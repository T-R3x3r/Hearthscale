import { Button, ListRow, SettingsCard, TrashGlyph } from '@hearthscale/ui';

// A row of a list the page manages: a title and its line, and the actions on the row.

const stage: React.CSSProperties = {
  width: 480,
  padding: 18,
  borderRadius: 12,
  background: 'var(--win)',
  border: '1px solid var(--winb)',
  color: 'var(--text)',
};

/** Memory stores, each with its actions. */
export function Stores() {
  return (
    <div className="hs-shell" style={stage}>
      <SettingsCard>
        <ListRow
          title="Ash, Kitchen renovation"
          sub="4 notes"
          actions={
            <>
              <Button size="sm" onClick={() => {}}>
                Edit
              </Button>
              <Button size="sm" variant="danger" icon={<TrashGlyph size={13} />} onClick={() => {}}>
                Delete
              </Button>
            </>
          }
        />
        <ListRow title="Ash" sub="Your notes for every project" />
      </SettingsCard>
    </div>
  );
}
