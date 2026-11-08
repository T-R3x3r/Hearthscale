/**
 * The Sensors page: the one switch that stops every capture and action, the
 * system rule for the keyboard where the system has one, what apps capture or
 * do now, what each computer can serve and why not or only in part, and the log
 * of every use, newest first.
 */
import { useEffect, useState } from 'react';
import type { AppRecord, SensorLogEntry } from '@hearthscale/contract';
import {
  Button,
  InfoRow,
  ListRow,
  SettingsCard,
  SettingsNote,
  SettingsSection,
  ToggleRow,
} from '@hearthscale/ui';
import { client } from '../../../platform.ts';
import { useShell } from '../../context.ts';
import { problemWords, SENSOR_ACTS, SENSOR_TITLES, SENSOR_USES } from '../../words.ts';

const WHEN = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

export function SensorsPage({ apps }: { apps: AppRecord[] }) {
  const { state } = useShell().sensors;
  const [log, setLog] = useState<SensorLogEntry[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const [keyboardRule, setKeyboardRule] = useState<boolean | null>(null);
  const [removing, setRemoving] = useState(false);
  const nameOf = (id: string) => apps.find((a) => a.id === id)?.manifest.name ?? id;

  useEffect(() => {
    void client.sensors.log().then(setLog, (e: unknown) => setFailure(problemWords(e)));
  }, [state]);

  useEffect(() => {
    void window.hearthscale.keyboardRule.installed().then(setKeyboardRule);
  }, []);

  const removeRule = () => {
    setRemoving(true);
    window.hearthscale.keyboardRule
      .remove()
      .then(
        () => setFailure(null),
        (e: unknown) => setFailure(problemWords(e)),
      )
      .then(() => window.hearthscale.keyboardRule.installed())
      .then(setKeyboardRule)
      .finally(() => setRemoving(false));
  };

  const flip = () => {
    if (!state) return;
    void client.sensors.setStopped(!state.stopped).then(
      () => setFailure(null),
      (e: unknown) => setFailure(problemWords(e)),
    );
  };

  return (
    <>
      <SettingsSection first>Sensors and actions</SettingsSection>
      <SettingsCard>
        <ToggleRow
          id="stop-all"
          title="Stop all sensors and actions"
          help="Ends every capture, watch and action at once, and refuses new ones until you switch it off."
          on={state?.stopped ?? false}
          {...(state && { onFlip: flip })}
        />
        {keyboardRule && (
          <InfoRow
            id="keyboard-access"
            title="Keyboard access"
            help="Held hotkeys and keys that apps press need a system rule that lets your programs read the keyboard and send keys. Removing it asks for your password."
            value={
              <Button onClick={removeRule} disabled={removing}>
                Remove
              </Button>
            }
          />
        )}
      </SettingsCard>
      {failure && <SettingsNote tone="bad">{failure}</SettingsNote>}

      <SettingsSection>In use</SettingsSection>
      <SettingsCard>
        {state && state.active.length > 0 ? (
          state.active.map((use) => (
            <InfoRow
              key={use.id}
              title={`${nameOf(use.app)} ${SENSOR_USES[use.sensor]}`}
              value={WHEN.format(new Date(use.since))}
            />
          ))
        ) : (
          <ListRow title="Nothing captures or acts now" />
        )}
      </SettingsCard>

      {state?.computers.map((computer) => (
        <div key={computer.attachment}>
          <SettingsSection>{computer.name}</SettingsSection>
          <SettingsCard>
            {computer.abilities.map((ability) => (
              <InfoRow
                key={ability.sensor}
                title={SENSOR_TITLES[ability.sensor]}
                {...(ability.reason && { help: ability.reason })}
                value={
                  !ability.available
                    ? 'Not available'
                    : ability.reason
                      ? 'Partly available'
                      : 'Available'
                }
              />
            ))}
          </SettingsCard>
        </div>
      ))}

      <SettingsSection>Log</SettingsSection>
      <SettingsCard>
        {log.length > 0 ? (
          [...log]
            .reverse()
            .map((entry, i) => (
              <InfoRow
                key={`${entry.at}-${i}`}
                title={`${nameOf(entry.app)}: ${SENSOR_TITLES[entry.sensor]} ${SENSOR_ACTS[entry.act]}`}
                {...(entry.detail && { help: entry.detail })}
                value={WHEN.format(new Date(entry.at))}
              />
            ))
        ) : (
          <ListRow title="No app has used a sensor or an action" />
        )}
      </SettingsCard>
    </>
  );
}
