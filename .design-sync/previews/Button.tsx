import { Button, CloseGlyph, DownloadGlyph, NetworkGlyph, PencilGlyph, TrashGlyph } from '@hearthscale/ui';

const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' };

/** The one main action of a view. */
export function Primary() {
  return (
    <div className="hs-shell" style={row}>
      <Button variant="primary" icon={<NetworkGlyph />}>
        Pair a device
      </Button>
    </div>
  );
}

export function Variants() {
  return (
    <div className="hs-shell" style={row}>
      <Button variant="primary">Save</Button>
      <Button variant="secondary">Rename</Button>
      <Button variant="ghost">Cancel</Button>
      <Button variant="danger" icon={<TrashGlyph />}>
        Delete
      </Button>
    </div>
  );
}

export function Sizes() {
  return (
    <div className="hs-shell" style={row}>
      <Button size="sm" icon={<PencilGlyph />}>
        Rename
      </Button>
      <Button size="md" icon={<CloseGlyph />}>
        Unpair
      </Button>
      <Button size="lg" variant="primary" icon={<DownloadGlyph />}>
        Download the client
      </Button>
    </div>
  );
}

export function FullWidth() {
  return (
    <div className="hs-shell" style={{ maxWidth: 380 }}>
      <Button variant="primary" size="lg" fullWidth icon={<NetworkGlyph />}>
        Pair device
      </Button>
    </div>
  );
}

export function Disabled() {
  return (
    <div className="hs-shell" style={row}>
      <Button variant="primary" disabled>
        Pairing…
      </Button>
      <Button disabled>Unpairing…</Button>
    </div>
  );
}
