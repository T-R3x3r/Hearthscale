import { Button, Card, InfoRow, NetworkGlyph } from '@hearthscale/ui';

/** The raised surface a group of rows sits on. */
export function Solid() {
  return (
    <div className="hs-shell" style={{ maxWidth: 520 }}>
      <Card>
        <InfoRow title="Version" value="0.1.0" />
        <InfoRow title="Check for updates" sub="Looks once a day" value={<Button>Check now</Button>} />
      </Card>
    </div>
  );
}

/** The translucent surface over the shell's frost. */
export function Glass() {
  return (
    <div className="hs-shell" style={{ maxWidth: 520 }}>
      <Card variant="glass">
        <InfoRow
          title="Pair a device"
          sub="Install Hearthscale on the machine that runs your models."
          value={
            <Button variant="primary" icon={<NetworkGlyph />}>
              Pair
            </Button>
          }
        />
      </Card>
    </div>
  );
}

/** The opaque surface a person answers before work goes on. */
export function Gate() {
  return (
    <div className="hs-shell" style={{ maxWidth: 420 }}>
      <Card variant="gate">
        <InfoRow title="The platform stopped" sub="Hearthscale can start it again." value={<Button variant="primary">Restart</Button>} />
      </Card>
    </div>
  );
}
