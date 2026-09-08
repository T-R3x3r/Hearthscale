/**
 * Runtime: the engines this install holds — each one's build, the root it
 * lives in and what the survey says about it — the selection per engine
 * kind, the optional packs, and the hardware the selected engine can see.
 * There is no update control here: an engine moves with the app version.
 */
import { InfoRow, SettingsButton, SettingsSection, SettingsTitle } from '@hearthscale/ui';
import { get, post } from '../daemon.ts';
import { gb, type EngineRow, type EngineSet, type Host } from '../types.ts';

const key = (e: EngineRow) => `${e.name}@${e.build}`;

export function RuntimePage({ host, engines }: { host: Host; engines: EngineSet }) {
  const kinds = [...new Set(engines.engines.map((e) => e.engine))];
  return (
    <>
      <SettingsTitle title="Runtime" />
      {kinds.map((kind, i) => {
        const rows = engines.engines.filter((e) => e.engine === kind);
        const selected = rows.find((e) => key(e) === engines.selected[kind]);
        const compatible = rows.filter(
          (e) => e.installed && e.status.state === 'compatible' && e !== selected,
        );
        return (
          <div key={kind}>
            <SettingsSection first={i === 0}>{kind}</SettingsSection>
            {selected && selected.status.state !== 'compatible' && (
              <InfoRow
                title={`The selected engine ${selected.name} cannot run here: ${selected.status.state}${
                  selected.status.reason ? ` — ${selected.status.reason}` : ''
                }.`}
                sub={
                  compatible.length > 0
                    ? `Compatible here: ${compatible.map((e) => e.name).join(', ')}.`
                    : 'No installed engine of this kind is compatible.'
                }
                value={null}
              />
            )}
            {rows.map((e) => (
              <InfoRow
                key={e.name}
                id={e.name}
                title={key(e) === engines.selected[kind] ? `${e.name} — selected` : e.name}
                sub={[
                  e.build,
                  e.root === 'bundle' ? 'in the app bundle' : 'in the data folder',
                  e.installed ? e.status.state : 'not installed',
                  ...(e.installed && e.status.reason ? [e.status.reason] : []),
                ].join(' · ')}
                value={
                  e.installing ? (
                    `${Math.round(
                      (100 * e.installing.receivedBytes) / Math.max(1, e.installing.totalBytes),
                    )}%`
                  ) : !e.installed && e.root === 'data' ? (
                    <SettingsButton
                      label="Install"
                      strong
                      onClick={() => void post('/local/engines/install', { name: e.name })}
                    />
                  ) : e.installed && key(e) !== engines.selected[kind] ? (
                    <SettingsButton
                      label="Select"
                      onClick={() =>
                        void post('/local/engines/select', { engine: kind, name: key(e) })
                      }
                    />
                  ) : null
                }
              />
            ))}
          </div>
        );
      })}

      <SettingsSection
        action={<SettingsButton label="Survey again" onClick={() => void get('/local/survey')} />}
      >
        This computer
      </SettingsSection>
      {host.devices.length === 0 && (
        <InfoRow
          title="No device answers the text engine."
          sub="The survey runs at start; run it again after a driver or hardware change."
          value={null}
        />
      )}
      {host.devices.map((d) => (
        <InfoRow
          key={d.id}
          title={d.name}
          sub={`${d.id} · ${gb(d.totalMib * 1024 * 1024)} in all · ${gb(d.freeMib * 1024 * 1024)} free at the survey`}
          value={null}
        />
      ))}
      <InfoRow
        title="Engine states"
        sub={host.engines
          .map((e) => `${e.name} ${e.version} ${e.state}${e.reason ? ` — ${e.reason}` : ''}`)
          .join(' · ')}
        value={null}
      />
    </>
  );
}
