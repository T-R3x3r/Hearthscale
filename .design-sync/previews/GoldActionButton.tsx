import { GoldActionButton, Notice, MonoLabel, StatusDot } from '@hearthscale/ui';

/** The remedy inside a notice: same gradient treatment as GoldLink, but an action. */
export function InNotice() {
  return (
    <Notice>
      <StatusDot size={7} on={false} />
      The relay connection dropped. Reconnecting automatically.
      <GoldActionButton onClick={() => {}}>Reconnect now</GoldActionButton>
    </Notice>
  );
}

export function AfterAFailedTurn() {
  return (
    <Notice>
      <MonoLabel>Timed out</MonoLabel>
      The model could not finish this response.
      <GoldActionButton onClick={() => {}}>Use prompt again</GoldActionButton>
    </Notice>
  );
}
