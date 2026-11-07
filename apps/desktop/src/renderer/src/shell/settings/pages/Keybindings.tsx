/**
 * The shell's shortcuts, each rebindable in place: click the key, press a
 * combination, done. A clash blocks the save and offers one remedy inline. Each
 * app's hotkeys follow under the app's name, the same keys its page shows.
 */
import { Fragment, useMemo, useState } from 'react';
import {
  Button,
  InfoRow,
  KeyRecorder,
  Kbd,
  ListRow,
  SettingsCard,
  SettingsNote,
  SettingsSearch,
  SettingsSection,
} from '@hearthscale/ui';
import { useShell } from '../../context.ts';
import {
  COMPOSER_KEYS,
  bindingOf,
  commandList,
  comboFromEvent,
  comboFromPointer,
  displayCombo,
  modifiersOf,
  resetAllBindings,
  resetBinding,
  setBinding,
  useKeybindingOverrides,
} from '../../keybindings.ts';
import { keysShown } from '../../triggers.ts';
import { HotkeyRow } from '../HotkeyRow.tsx';

/** A hotkey's name as a row's title: `push_to_talk` reads `Push to talk`. */
const hotkeyTitle = (name: string) => {
  const words = name.replace(/[-_]+/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};

export function KeybindingsPage() {
  const overrides = useKeybindingOverrides();
  const { platform, triggers } = useShell();
  const { apps } = platform;
  const commands = useMemo(() => commandList(apps), [apps]);
  const [filter, setFilter] = useState('');
  const [clash, setClash] = useState<{ id: string; combo: string; other: string } | null>(null);

  const record = (id: string, combo: string) => {
    const other = commands.find((c) => c.id !== id && bindingOf(c.id) === combo);
    if (other) setClash({ id, combo, other: other.id });
    else setBinding(id, combo);
  };

  const q = filter.trim().toLowerCase();
  const rows = commands.filter((c) => {
    if (!q) return true;
    const combo = bindingOf(c.id, overrides);
    return (
      c.title.toLowerCase().includes(q) ||
      (combo ? displayCombo(combo).toLowerCase().includes(q) : false)
    );
  });
  const changed = Object.keys(overrides).length > 0;
  const hotkeys = triggers.states.filter((state) => {
    if (state.trigger.kind !== 'hotkey') return false;
    const appName = apps.find((a) => a.id === state.app)?.manifest.name ?? state.app;
    return [appName, hotkeyTitle(state.trigger.name), state.keys ? keysShown(state.keys) : '']
      .join('\n')
      .toLowerCase()
      .includes(q);
  });
  const appsWithKeys = apps.filter((a) => hotkeys.some((state) => state.app === a.id));

  return (
    <>
      <SettingsSection
        first
        action={
          <>
            <SettingsSearch value={filter} placeholder="Filter shortcuts" onChange={setFilter} />
            {changed && <Button onClick={resetAllBindings}>Reset all to defaults</Button>}
          </>
        }
      >
        Keybindings
      </SettingsSection>
      <SettingsCard>
        {rows.map((c) => {
          const combo = bindingOf(c.id, overrides);
          const rowClash = clash?.id === c.id ? clash : null;
          return (
            <Fragment key={c.id}>
              <InfoRow
                id={`k-${c.id}`}
                title={c.title}
                value={
                  <KeyRecorder
                    keys={combo ? displayCombo(combo) : null}
                    read={(e) => ({
                      combo: comboFromEvent(e),
                      held: displayCombo(modifiersOf(e).join('+')),
                    })}
                    readPointer={comboFromPointer}
                    onRecord={(recorded) => record(c.id, recorded)}
                    onStart={() => setClash(null)}
                    {...(c.id in overrides && {
                      onReset: () => {
                        resetBinding(c.id);
                        setClash(null);
                      },
                    })}
                    onRemove={() => {
                      setBinding(c.id, null);
                      setClash(null);
                    }}
                  />
                }
              />
              {rowClash && (
                <ListRow
                  title={
                    <span className="hs-key-clash">
                      {displayCombo(rowClash.combo)} is already used by{' '}
                      {commands.find((x) => x.id === rowClash.other)?.title ?? rowClash.other}.
                    </span>
                  }
                  actions={
                    <>
                      <Button
                        onClick={() => {
                          setBinding(rowClash.other, null);
                          setBinding(rowClash.id, rowClash.combo);
                          setClash(null);
                        }}
                      >
                        Use here instead
                      </Button>
                      <Button variant="ghost" onClick={() => setClash(null)}>
                        Keep
                      </Button>
                    </>
                  }
                />
              )}
            </Fragment>
          );
        })}
      </SettingsCard>
      {appsWithKeys.map((a) => (
        <Fragment key={a.id}>
          <SettingsSection>{a.manifest.name}</SettingsSection>
          <SettingsCard>
            {hotkeys
              .filter((state) => state.app === a.id)
              .map((state) => (
                <HotkeyRow
                  key={state.trigger.name}
                  state={state}
                  title={hotkeyTitle(state.trigger.name)}
                />
              ))}
          </SettingsCard>
        </Fragment>
      ))}
      <SettingsSection>Composer</SettingsSection>
      <SettingsCard>
        <InfoRow id="composer-send" title="Send message" value={<Kbd>{COMPOSER_KEYS.send}</Kbd>} />
        <InfoRow
          id="composer-newline"
          title="New line"
          value={<Kbd>{COMPOSER_KEYS.newline}</Kbd>}
        />
        <SettingsNote>
          Stored in keybindings.json in the shared folder. A change made there by hand applies at
          the next launch.
        </SettingsNote>
      </SettingsCard>
    </>
  );
}
