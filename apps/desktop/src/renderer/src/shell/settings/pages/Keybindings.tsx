/**
 * The shell's shortcuts, each rebindable in place: click the key, press a
 * combination, done. A clash blocks the save and offers one remedy inline.
 */
import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  Button,
  CloseGlyph,
  IconButton,
  InfoRow,
  Kbd,
  ListRow,
  SettingsCard,
  SettingsNote,
  SettingsSearch,
  SettingsSection,
  Tip,
} from '@hearthscale/ui';
import { useShell } from '../../context.ts';
import {
  COMPOSER_KEYS,
  bindingOf,
  commandList,
  comboFromEvent,
  displayCombo,
  modifiersOf,
  resetAllBindings,
  resetBinding,
  setBinding,
  useKeybindingOverrides,
} from '../../keybindings.ts';

export function KeybindingsPage() {
  const overrides = useKeybindingOverrides();
  const { apps } = useShell().platform;
  const commands = useMemo(() => commandList(apps), [apps]);
  const [filter, setFilter] = useState('');
  const [recording, setRecording] = useState<string | null>(null);
  const [held, setHeld] = useState<string[]>([]);
  const [clash, setClash] = useState<{ id: string; combo: string; other: string } | null>(null);

  // While a row records, every keydown belongs to it: modifiers alone
  // update the pill, the first other key commits, Escape cancels.
  useEffect(() => {
    if (!recording) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setRecording(null);
        setHeld([]);
        return;
      }
      const combo = comboFromEvent(e);
      if (!combo) {
        setHeld(modifiersOf(e));
        return;
      }
      const other = commands.find((c) => c.id !== recording && bindingOf(c.id) === combo);
      if (other) setClash({ id: recording, combo, other: other.id });
      else setBinding(recording, combo);
      setRecording(null);
      setHeld([]);
    };
    const onUp = (e: KeyboardEvent) => setHeld(modifiersOf(e));
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onUp, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onUp, true);
    };
  }, [recording, commands]);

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
          const isRecording = recording === c.id;
          const rowClash = clash?.id === c.id ? clash : null;
          return (
            <Fragment key={c.id}>
              <InfoRow
                id={`k-${c.id}`}
                title={c.title}
                value={
                  <span className="hs-key-control">
                    {c.id in overrides && !isRecording && (
                      <Button
                        variant="ghost"
                        onClick={() => {
                          resetBinding(c.id);
                          setClash(null);
                        }}
                      >
                        Reset
                      </Button>
                    )}
                    {isRecording ? (
                      <span className="hs-key-record">
                        {held.length ? <Kbd>{displayCombo(held.join('+'))}</Kbd> : 'Press keys…'}
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="hs-key-binding hs-tipwrap"
                        data-set={combo ? 'true' : 'false'}
                        onClick={() => {
                          setClash(null);
                          setRecording(c.id);
                        }}
                      >
                        {combo ? <Kbd>{displayCombo(combo)}</Kbd> : 'Not set'}
                        <Tip
                          style={{ top: 'calc(var(--space) * 7)', right: 0 }}
                          title="Press to change"
                        />
                      </button>
                    )}
                    {combo && !isRecording && (
                      <span className="hs-key-remove hs-tipwrap">
                        <IconButton
                          size="sm"
                          aria-label="Remove the shortcut"
                          onClick={() => {
                            setBinding(c.id, null);
                            setClash(null);
                          }}
                        >
                          <CloseGlyph size={12} />
                        </IconButton>
                        <Tip
                          style={{ top: 'calc(var(--space) * 6.5)', right: 0 }}
                          title="Remove the shortcut"
                        />
                      </span>
                    )}
                  </span>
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
