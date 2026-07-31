import { GoldLink, Notice, StatusDot } from '@hearthscale/ui';

/** Inside body copy, where it belongs — never as a standalone button. */
export function InNotice() {
  return (
    <Notice>
      <StatusDot size={7} on={false} />
      No device is paired yet.
      <GoldLink href="/pair">Pair one</GoldLink>
    </Notice>
  );
}

export function Standalone() {
  return (
    <p style={{ margin: 0, fontSize: 13, color: 'var(--fg2)' }}>
      Models run on your own hardware. <GoldLink href="/devices">View devices</GoldLink>
    </p>
  );
}
