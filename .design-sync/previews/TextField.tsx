import { TextField, Card, Button, NetworkGlyph } from '@hearthscale/ui';

/** The pairing code: mono, wide-tracked, uppercased as it is typed. */
export function CodeField() {
  return (
    <div style={{ maxWidth: 420 }}>
      <TextField
        label="Pairing code"
        appearance="code"
        defaultValue="7GX-K4P"
        autoComplete="off"
        spellCheck={false}
      />
    </div>
  );
}

export function Default() {
  return (
    <div style={{ maxWidth: 420 }}>
      <TextField
        label="Name"
        labelNote="(optional)"
        placeholder="Mac mini (living room)"
        maxLength={120}
      />
    </div>
  );
}

export function WithHint() {
  return (
    <div style={{ maxWidth: 420 }}>
      <TextField
        label="Device name"
        placeholder="Studio desktop"
        hint="Shown in the sidebar and the device picker. You can change it later."
      />
    </div>
  );
}

/** The whole pair form — how the two fields and the submit sit together. */
export function InForm() {
  return (
    <div style={{ maxWidth: 460 }}>
      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <TextField label="Pairing code" appearance="code" defaultValue="7GX-K4P" />
          <TextField label="Name" labelNote="(optional)" placeholder="Mac mini (living room)" />
          <Button variant="gold" size="lg" fullWidth icon={<NetworkGlyph />}>
            Pair device
          </Button>
        </div>
      </Card>
    </div>
  );
}
