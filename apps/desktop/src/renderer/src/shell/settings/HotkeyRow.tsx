/**
 * The keys of an app's hotkey, which the person records in place. The row says why
 * keys were refused, so the answer shows beside the press wherever the page is
 * scrolled to.
 */
import { useRef, useState } from 'react';
import { InfoRow, KeyRecorder, SettingsNote, StatusWord } from '@hearthscale/ui';
import { client } from '../../platform.ts';
import { useShell } from '../context.ts';
import { acceleratorOf, keysShown, keysTogether, mouseButtonOf } from '../triggers.ts';
import { problemWords } from '../words.ts';

type TriggerStates = ReturnType<typeof useShell>['triggers']['states'];

/** A hotkey's name as a row's title: `push_to_talk` reads `Push to talk`. */
export const hotkeyTitle = (name: string) => {
  const words = name.replace(/[-_]+/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};

export function HotkeyRow({ state }: { state: TriggerStates[number] }) {
  const { platform, triggers } = useShell();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const took = useRef(false);
  const { app, trigger, takenBy, keys } = state;
  const setKeys = (next: string | null) => {
    setBusy(true);
    setRefused(null);
    client.triggers
      .setKeys(app, trigger.name, next)
      .catch((e: unknown) => setRefused(problemWords(e)))
      .finally(() => setBusy(false));
  };
  const holder = platform.apps.find((a) => a.id === takenBy)?.manifest.name ?? takenBy;
  const reason = takenBy
    ? `${holder} holds these keys.`
    : keys
      ? triggers.unregistered[`${app}/${trigger.name}`]
      : 'Set keys to use this hotkey.';
  const declared = trigger.kind === 'hotkey' ? trigger.keys : undefined;
  return (
    <>
      <InfoRow
        title={hotkeyTitle(trigger.name)}
        {...(reason && { help: reason })}
        value={
          <KeyRecorder
            keys={keys ? keysShown(keys) : null}
            read={acceleratorOf}
            readPointer={mouseButtonOf}
            together={keysTogether}
            onRecord={(combo) => {
              took.current = true;
              setKeys(combo);
            }}
            onStart={() => {
              took.current = false;
              setRefused(null);
              void window.hearthscale.triggers.suspend(true, false);
            }}
            onEnd={() => void window.hearthscale.triggers.suspend(false, took.current)}
            {...(keys !== declared && { onReset: () => setKeys(null) })}
            {...(reason && { status: <StatusWord tone="warn">Not active</StatusWord> })}
            disabled={busy}
          />
        }
      />
      {refused && <SettingsNote tone="bad">{refused}</SettingsNote>}
    </>
  );
}
