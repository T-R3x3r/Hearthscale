import { Button, NetworkGlyph, DownloadGlyph, PencilGlyph, CloseGlyph } from '@hearthscale/ui';

const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' };

export function Primary() {
  return (
    <div style={row}>
      <Button variant="gold" icon={<NetworkGlyph />}>
        Pair a device
      </Button>
    </div>
  );
}

export function Variants() {
  return (
    <div style={row}>
      <Button variant="gold">Pair device</Button>
      <Button variant="outline">Rename</Button>
      <Button variant="ghost">Cancel</Button>
    </div>
  );
}

export function Sizes() {
  return (
    <div style={row}>
      <Button size="sm" variant="outline" icon={<PencilGlyph />}>
        Rename
      </Button>
      <Button size="md" variant="outline" icon={<CloseGlyph />}>
        Unpair
      </Button>
      <Button size="lg" variant="gold" icon={<DownloadGlyph />}>
        Download the client
      </Button>
    </div>
  );
}

export function FullWidth() {
  return (
    <div style={{ maxWidth: 380 }}>
      <Button variant="gold" size="lg" fullWidth icon={<NetworkGlyph />}>
        Pair device
      </Button>
    </div>
  );
}

export function Disabled() {
  return (
    <div style={row}>
      <Button variant="gold" disabled>
        Pairing…
      </Button>
      <Button variant="outline" disabled>
        Unpairing…
      </Button>
    </div>
  );
}
