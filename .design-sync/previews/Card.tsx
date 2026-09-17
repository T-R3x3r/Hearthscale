import { Card, Button, NetworkGlyph } from '@hearthscale/ui';

/** The recessed prompt card that closes the devices page. */
export function Muted() {
  return (
    <div style={{ maxWidth: 620 }}>
      <Card tone="muted">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <p style={{ margin: 0, flex: 1, fontSize: 13.5, color: 'var(--mut)' }}>
            Install the Hearthscale client on the machine running your models, then pair it here.
            macOS and Windows.
          </p>
          <Button variant="gold" icon={<NetworkGlyph />}>
            Pair a device
          </Button>
        </div>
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
        <p style={{ margin: '6px 0 0', fontSize: 13.5, color: 'var(--mut)' }}>
          Prompts and replies travel between your browser and your own machine. Hearthscale relays
          them; it never stores the text of a conversation on someone else's hardware.
        </p>
      </Card>
    </div>
  );
}
