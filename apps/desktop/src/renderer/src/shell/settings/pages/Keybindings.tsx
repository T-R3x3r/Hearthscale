/**
 * The shell's shortcuts, each rebindable in place: click the chip, press a
 * combination, done. A clash blocks the save and offers one remedy inline.
 */
import { useEffect, useState } from 'react';
import { InfoRow, SearchGlyph, SectionTitle, SettingsButton, SettingsTitle } from '@hearthscale/ui';
import {
  bindingOf,
  COMMANDS,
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
      const other = COMMANDS.find((c) => c.id !== recording && bindingOf(c.id) === combo);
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
  }, [recording]);

  const q = filter.trim().toLowerCase();
  const rows = COMMANDS.filter((c) => {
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
      <SettingsTitle
        title="Keybindings"
        sub="Shortcuts across the shell. Click a key to change it; a change applies at once."
      />
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '2px 0 6px' }}>
        <span
          className="hs-url"
          style={{
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            gap: 7,
            height: 30,
            padding: '0 10px',
            borderRadius: 8,
            border: '1px solid var(--tipline)',
            boxSizing: 'border-box',
            flex: 1,
            maxWidth: 360,
          }}
        >
          <SearchGlyph size={12} style={{ color: 'var(--dim)' }} />
          <input
            className="hs-in hs-urlin"
            placeholder="Filter shortcuts"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          <span className="hs-urlph hs-ph-icon">Filter shortcuts</span>
        </span>
        <span style={{ flex: 1 }} />
        {changed && <SettingsButton label="Reset all to defaults" onClick={resetAllBindings} />}
      </div>
      {rows.map((c) => {
        const combo = bindingOf(c.id, overrides);
        const isRecording = recording === c.id;
        const differs = c.id in overrides;
        const rowClash = clash?.id === c.id ? clash : null;
        return (
          <div
            key={c.id}
            className="hs-setrow"
            data-row={`k-${c.id}`}
            style={{
              display: 'flex',
              flexDirection: 'column',
              borderBottom: '1px solid var(--line)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 2px' }}>
              <span style={{ flex: 1, fontSize: 13.5, color: 'var(--text)' }}>{c.title}</span>
              {differs && !isRecording && (
                <span
                  className="hs-hovink"
                  onClick={() => {
                    resetBinding(c.id);
                    setClash(null);
                  }}
                  style={{ fontSize: 12, color: 'var(--mut)', cursor: 'pointer' }}
                >
                  Reset
                </span>
              )}
              {isRecording ? (
                <span
                  style={{
                    padding: '3px 9px',
                    borderRadius: 6,
                    background: 'var(--barbg)',
                    outline: '1px solid var(--mut)',
                    fontFamily: 'var(--font-mono)',
                    fontSize: 11,
                    color: 'var(--text)',
                    minWidth: 92,
                    textAlign: 'center',
                  }}
                >
                  {held.length ? `${displayCombo(held.join('+'))}…` : 'Press keys…'}
                </span>
              ) : (
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span
                    onClick={() => {
                      setClash(null);
                      setRecording(c.id);
                    }}
                    title="Click to change"
                    style={{
                      padding: '3px 9px',
                      borderRadius: 6,
                      background: combo ? 'var(--hov)' : undefined,
                      border: combo ? '1px solid transparent' : '1px dashed var(--cardb)',
                      fontFamily: 'var(--font-mono)',
                      fontSize: 11,
                      color: combo ? 'var(--mut)' : 'var(--dim)',
                      cursor: 'pointer',
                      userSelect: 'none',
                    }}
                  >
                    {combo ? displayCombo(combo) : 'Not set'}
                  </span>
                  {combo && (
                    <span
                      className="hs-hovink"
                      title="Unbind"
                      onClick={() => {
                        setBinding(c.id, null);
                        setClash(null);
                      }}
                      style={{
                        display: 'grid',
                        placeItems: 'center',
                        width: 18,
                        height: 18,
                        fontSize: 12,
                        color: 'var(--dim)',
                        cursor: 'pointer',
                        userSelect: 'none',
                      }}
                    >
                      ×
                    </span>
                  )}
                </span>
              )}
            </div>
            {rowClash && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '0 2px 10px',
                  fontSize: 12,
                  color: 'var(--warn)',
                }}
              >
                <span>
                  {displayCombo(rowClash.combo)} is already used by{' '}
                  {COMMANDS.find((x) => x.id === rowClash.other)?.title ?? rowClash.other}.
                </span>
                <span
                  className="hs-hovink"
                  onClick={() => {
                    setBinding(rowClash.other, null);
                    setBinding(rowClash.id, rowClash.combo);
                    setClash(null);
                  }}
                  style={{ color: 'var(--text)', cursor: 'pointer', textDecoration: 'underline' }}
                >
                  Use here instead
                </span>
                <span
                  className="hs-hovink"
                  onClick={() => setClash(null)}
                  style={{ color: 'var(--mut)', cursor: 'pointer' }}
                >
                  Keep
                </span>
              </div>
            )}
          </div>
        );
      })}
      <SectionTitle>Composer</SectionTitle>
      <InfoRow title="Send message" sub="A newline needs the modifier" value="Enter" />
      <InfoRow title="New line" sub="Inside the message" value="Shift+Enter" />
      <span style={{ fontSize: 12, color: 'var(--dim)', marginTop: 14 }}>
        Stored in keybindings.json in the shared folder. A change made there by hand applies at the
        next launch.
      </span>
    </>
  );
}
