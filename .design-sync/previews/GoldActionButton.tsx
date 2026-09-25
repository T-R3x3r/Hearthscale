import { GoldActionButton, Notice, Label } from '@hearthscale/ui';

/** The remedy inside a notice: an action inside body copy, set as a link. */
export function InNotice() {
  return (
    <Notice>
      The relay connection dropped. Reconnecting automatically.
      <GoldActionButton onClick={() => {}}>Reconnect now</GoldActionButton>
    </Notice>
  );
}

export function AfterAFailedTurn() {
  return (
    <Notice>
      <Label>Timed out</Label>
      The model could not finish this response.
      <GoldActionButton onClick={() => {}}>Use prompt again</GoldActionButton>
    </Notice>
  );
}
