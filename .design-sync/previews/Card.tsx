import { Card, ListRow, StatusDot, Button, PairIcon, RenameIcon, UnpairIcon } from '@hearthscale/ui';

/** The recessed prompt card that closes the devices page. */
export function Muted() {
  return (
    <div style={{ maxWidth: 620 }}>
      <Card tone="muted">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <p style={{ margin: 0, flex: 1, fontSize: 13.5, color: 'var(--fg2)' }}>
            Install the Hearthscale client on the machine running your models, then pair it here.
            macOS and Windows.
          </p>
          <Button variant="gold" icon={<PairIcon />}>
            Pair a device
          </Button>
        </div>
      </Card>
    </div>
  );
}

/** Flush, holding rows — the devices list. */
export function WithRows() {
  return (
    <div style={{ maxWidth: 620 }}>
      <Card flush>
        <ListRow>
          <StatusDot on ring />
          <div style={{ flex: 1, minWidth: 180 }}>
            <p style={{ margin: 0, fontSize: 14.5, fontWeight: 600 }}>Mac mini (living room)</p>
            <p style={{ margin: '3px 0 0', fontSize: 12.5, color: 'var(--fg2)' }}>
              Online now · Apple M2 Pro · 32 GB
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <Button size="sm" icon={<RenameIcon />}>
              Rename
            </Button>
            <Button size="sm" icon={<UnpairIcon />}>
              Unpair
            </Button>
          </div>
        </ListRow>
        <ListRow divided>
          <StatusDot on={false} />
          <div style={{ flex: 1, minWidth: 180 }}>
            <p style={{ margin: 0, fontSize: 14.5, fontWeight: 600 }}>Studio desktop</p>
            <p style={{ margin: '3px 0 0', fontSize: 12.5, color: 'var(--fg2)' }}>
              Last seen 2 days ago
            </p>
          </div>
        </ListRow>
      </Card>
    </div>
  );
}

/** Padded, holding a form or prose. */
export function Panel() {
  return (
    <div style={{ maxWidth: 460 }}>
      <Card>
        <p style={{ margin: 0, fontSize: 14.5, fontWeight: 600 }}>Everything stays local</p>
        <p style={{ margin: '6px 0 0', fontSize: 13.5, color: 'var(--fg2)' }}>
          Prompts and replies travel between your browser and your own machine. Hearthscale relays
          them; it never stores the text of a conversation on someone else's hardware.
        </p>
      </Card>
    </div>
  );
}
