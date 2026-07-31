import { ThemeRoot, Card, PageTitle, Button, MonoLabel } from '@hearthscale/ui';

function Sample() {
  return (
    <Card>
      <PageTitle lead="Machines running the Hearthscale client answer your chats.">
        Your devices
      </PageTitle>
      <MonoLabel>Online · 2 models</MonoLabel>
      <div style={{ marginTop: 14 }}>
        <Button variant="gold">Pair a device</Button>
      </div>
    </Card>
  );
}

/** Pinned light — the palette the product opens with on a light system. */
export function Light() {
  return (
    <ThemeRoot theme="light" style={{ padding: 20, borderRadius: 12 }}>
      <Sample />
    </ThemeRoot>
  );
}

/** Pinned dark. Same components, same markup — only the root attribute moves. */
export function Dark() {
  return (
    <ThemeRoot theme="dark" style={{ padding: 20, borderRadius: 12 }}>
      <Sample />
    </ThemeRoot>
  );
}

/** The default: whatever the reader's OS is set to. */
export function System() {
  return (
    <ThemeRoot theme="system" style={{ padding: 20, borderRadius: 12 }}>
      <Sample />
    </ThemeRoot>
  );
}
