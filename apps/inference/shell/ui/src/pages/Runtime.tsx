import { useState } from 'react';
import {
  InfoRow,
  IconButton,
  ModelRuntimeRow,
  SettingsButton,
  SettingsCard,
  SettingsInput,
  SettingsSection,
  SettingsSelect,
  TrashGlyph,
  percentWords,
  sizeWords,
} from '@hearthscale/ui';
import { del, get, patch, post } from '../daemon.ts';
import {
  accelerationName,
  buildLabel,
  formatLabel,
  roleLabel,
  runtimeName,
  type DaemonSettings,
  type EngineRow,
  type EngineSet,
  type Host,
} from '../types.ts';

const key = (engine: EngineRow) => `${engine.name}@${engine.build}`;

export function RuntimePage({
  host,
  engines,
  settings,
  onChanged,
}: {
  host: Host;
  engines: EngineSet;
  settings: DaemonSettings;
  onChanged: () => void;
}) {
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [defaults, setDefaults] = useState<Partial<DaemonSettings>>({});
  const [forkInput, setForkInput] = useState<Record<string, string>>({});
  const kinds = [...new Set(engines.engines.map((engine) => engine.engine))];
  const forksOf = (kind: string) => engines.forks[kind] ?? [];
  const isFork = (engine: EngineRow) => engine.repo !== engines.upstream[engine.engine];
  const run = async (id: string, action: () => Promise<unknown>) => {
    setPending(id);
    setFailure(null);
    setNotice(null);
    try {
      const body = await action();
      if (id === 'refresh') {
        const summary = body as { added: number; failures: { engine: string; error: string }[] };
        if (summary.failures.length)
          setFailure(summary.failures.map((entry) => `${entry.engine}: ${entry.error}`).join('\n'));
        else
          setNotice(
            summary.added
              ? `${summary.added} runtime builds added.`
              : 'Runtime catalogue is up to date.',
          );
      }
      if (id === 'defaults') setDefaults({});
      onChanged();
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error));
    } finally {
      setPending(null);
    }
  };
  return (
    <>
      <SettingsSection
        first
        action={
          <SettingsButton
            label={pending === 'refresh' ? 'Checking…' : 'Check for updates'}
            disabled={pending !== null}
            onClick={() => void run('refresh', () => post('/local/engines/refresh'))}
          />
        }
      >
        Runtimes
      </SettingsSection>
      <p className="hs-model-settings-note">
        Each runtime runs the tasks and model formats listed on its card. Choose an acceleration
        method and a build for this computer.
      </p>
      {failure && (
        <p className="hs-model-error" role="alert">
          {failure}
        </p>
      )}
      {notice && (
        <p className="hs-model-settings-note" role="status">
          {notice}
        </p>
      )}
      {kinds.map((kind) => {
        const rows = engines.engines.filter(
          (engine) =>
            engine.engine === kind &&
            (engine.installed || engine.status.state !== 'incompatiblePlatform'),
        );
        if (!rows.length) return null;
        const inProgress = rows.find((engine) => engine.installing || engine.installError);
        const installed = rows.find((engine) => engine.installed);
        const chosen = rows.some((engine) => key(engine) === picks[kind])
          ? picks[kind]!
          : inProgress
            ? key(inProgress)
            : (engines.selected[kind] ?? (installed ? key(installed) : ''));
        const current = rows.find((engine) => key(engine) === chosen);
        const frameworks = [...new Set(rows.map((engine) => engine.gpu.framework))];
        const available = current
          ? rows.filter((engine) => engine.gpu.framework === current.gpu.framework)
          : rows;
        const selected = current && chosen === engines.selected[kind];
        const installing = current?.installing;
        const wrongPlatform = current?.status.state === 'incompatiblePlatform';
        const name = runtimeName(kind);
        const metadata = current ?? rows[0]!;
        const pickBackend = (framework: string) => {
          const choices = rows.filter((engine) => engine.gpu.framework === framework);
          const selectedChoice = choices.find(
            (engine) =>
              key(engine) === engines.selected[kind] &&
              engine.status.state !== 'incompatiblePlatform',
          );
          const choice =
            selectedChoice ??
            choices.find((engine) => engine.status.state !== 'incompatiblePlatform') ??
            choices[0];
          if (choice) setPicks((value) => ({ ...value, [kind]: key(choice) }));
        };
        return (
          <ModelRuntimeRow
            key={kind}
            name={name}
            facts={[
              { label: 'Tasks', values: metadata.roles.map(roleLabel) },
              { label: 'Formats', values: metadata.formats.map(formatLabel) },
            ]}
            status={
              current
                ? installing
                  ? 'Installing'
                  : current.unused
                    ? `Unused, ${sizeWords(current.installedBytes)} on disk`
                    : selected && current.installed && current.status.state === 'compatible'
                      ? 'Active'
                      : current.installed
                        ? 'Installed'
                        : 'Available'
                : undefined
            }
            headerAction={
              current?.installed && !installing ? (
                <IconButton
                  size="sm"
                  aria-label={`Remove ${name} ${current.build}`}
                  disabled={pending !== null}
                  onClick={() =>
                    void run(chosen, () =>
                      post('/local/engines/remove', { engine: kind, name: chosen }),
                    )
                  }
                >
                  <TrashGlyph size={15} />
                </IconButton>
              ) : undefined
            }
            controls={[
              {
                label: 'Acceleration',
                content: (
                  <SettingsSelect
                    label={`${name} acceleration`}
                    disabled={pending !== null}
                    value={current?.gpu.framework ?? ''}
                    placeholder="Choose acceleration"
                    options={frameworks.map((framework) => ({
                      value: framework,
                      label: accelerationName(framework),
                    }))}
                    onPick={pickBackend}
                  />
                ),
              },
              {
                label: 'Build',
                content: (
                  <SettingsSelect
                    label={`${name} runtime build`}
                    disabled={pending !== null}
                    menuHeight={300}
                    value={chosen}
                    placeholder="Choose a build"
                    options={available.map((engine) => ({
                      value: key(engine),
                      label: buildLabel(engine),
                      disabled: engine.status.state === 'incompatiblePlatform' && !engine.installed,
                      sub: [
                        engine.status.state === 'incompatiblePlatform'
                          ? (engine.status.reason ?? 'Not compatible with this computer')
                          : key(engine) === engines.selected[kind] && engine.installed
                            ? 'Active'
                            : engine.installed
                              ? 'Installed'
                              : engine.engine === 'diffusers'
                                ? 'Download Python & CUDA packages'
                                : `Download ${sizeWords(engine.fetchBytes)}`,
                        isFork(engine) ? `from ${engine.repo}` : null,
                      ]
                        .filter(Boolean)
                        .join(', '),
                    }))}
                    onPick={(value) => setPicks((previous) => ({ ...previous, [kind]: value }))}
                  />
                ),
              },
            ]}
            actions={
              current &&
              (installing ||
                !current.installed ||
                !selected ||
                current.status.state !== 'compatible' ||
                current.installError) ? (
                <>
                  {current.installError && (
                    <span className="hs-model-error" role="alert">
                      {current.installError}
                    </span>
                  )}
                  {(wrongPlatform ||
                    (current.installed && current.status.state !== 'compatible')) && (
                    <span className="hs-model-error">
                      {current.status.reason ??
                        'This runtime is not compatible with this computer.'}
                    </span>
                  )}
                  {installing ? (
                    <span className="hs-model-runtime-progress" role="status">
                      <progress
                        value={installing.phase ? undefined : installing.receivedBytes}
                        max={Math.max(1, installing.totalBytes)}
                      />
                      {installing.phase ??
                        percentWords(installing.receivedBytes / Math.max(1, installing.totalBytes))}
                    </span>
                  ) : (
                    <>
                      {!current.installed && (
                        <SettingsButton
                          strong
                          label={
                            pending === chosen
                              ? 'Installing…'
                              : current.engine === 'diffusers'
                                ? 'Install Python & CUDA packages'
                                : `Install (${sizeWords(current.fetchBytes)})`
                          }
                          disabled={pending !== null || wrongPlatform}
                          onClick={() =>
                            void run(chosen, () => post('/local/engines/install', { name: chosen }))
                          }
                        />
                      )}
                      {current.installed && !selected && (
                        <SettingsButton
                          label={pending === chosen ? 'Switching…' : 'Use this build'}
                          disabled={pending !== null || current.status.state !== 'compatible'}
                          onClick={() =>
                            void run(chosen, () =>
                              post('/local/engines/select', { engine: kind, name: chosen }),
                            )
                          }
                        />
                      )}
                    </>
                  )}
                </>
              ) : undefined
            }
            footer={
              kind === 'diffusers' ? undefined : (
                <div className="hs-model-runtime-forks">
                  <span>Forks</span>
                  {forksOf(kind).map((repo) => (
                    <span key={repo} className="hs-model-runtime-fork">
                      {repo}
                      <IconButton
                        size="sm"
                        aria-label={`Remove fork ${repo}`}
                        disabled={pending !== null}
                        onClick={() =>
                          void run(`fork:${repo}`, () =>
                            del(`/local/engines/forks/${kind}/${repo}`),
                          )
                        }
                      >
                        <TrashGlyph size={15} />
                      </IconButton>
                    </span>
                  ))}
                  <span className="hs-model-runtime-fork">
                    <SettingsInput
                      aria-label={`${name} fork repository`}
                      placeholder="owner/name on GitHub"
                      value={forkInput[kind] ?? ''}
                      disabled={pending !== null}
                      onChange={(event) =>
                        setForkInput((previous) => ({ ...previous, [kind]: event.target.value }))
                      }
                    />
                    <SettingsButton
                      label={pending === `fork:${kind}` ? 'Reading…' : 'Add'}
                      disabled={pending !== null || !(forkInput[kind] ?? '').trim()}
                      onClick={() =>
                        void run(`fork:${kind}`, async () => {
                          const body = await post('/local/engines/forks', {
                            engine: kind,
                            repo: (forkInput[kind] ?? '').trim(),
                          });
                          setForkInput((previous) => ({ ...previous, [kind]: '' }));
                          return body;
                        })
                      }
                    />
                  </span>
                </div>
              )
            }
          />
        );
      })}
      <SettingsSection>Model defaults</SettingsSection>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void run('defaults', () => patch('/local/settings', defaults));
        }}
      >
        <SettingsCard>
          <InfoRow
            title="Unload idle models after"
            value={
              <SettingsSelect
                label="Idle model timeout"
                value={String(defaults.keepAliveSeconds ?? settings.keepAliveSeconds)}
                options={[
                  { value: '60', label: '1 minute' },
                  { value: '300', label: '5 minutes' },
                  { value: '600', label: '10 minutes' },
                  { value: '1800', label: '30 minutes' },
                  { value: '3600', label: '1 hour' },
                ]}
                onPick={(value) =>
                  setDefaults((current) => ({ ...current, keepAliveSeconds: Number(value) }))
                }
              />
            }
          />
          <InfoRow
            title="Minimum automatic context"
            help="The minimum context per request when the runtime fits a model into memory."
            value={
              <SettingsInput
                aria-label="Minimum automatic context"
                type="number"
                required
                min={1}
                step={1}
                value={defaults.fitMinContext ?? settings.fitMinContext}
                onChange={(event) =>
                  setDefaults((current) => ({
                    ...current,
                    fitMinContext:
                      event.target.value === '' ? undefined : Number(event.target.value),
                  }))
                }
              />
            }
          />
          {(
            [
              [
                'maxLoaded',
                'Models loaded at once',
                'Empty: as many as memory holds. With a number, idle models that are not kept loaded make room when it is reached.',
                1,
              ],
              [
                'reserveMib',
                'Graphics memory kept free (MiB)',
                'For other programs on each graphics card. Empty: 1,536 MiB on Windows and 1,024 MiB elsewhere; a Mac keeps system memory free instead.',
                0,
              ],
              [
                'deviceLimitMib',
                'Graphics memory for models (MiB)',
                'The most models may use on each graphics card. Empty: all but what is kept free.',
                1,
              ],
              [
                'systemLimitMib',
                'System memory for models (MiB)',
                'The most models may use of system memory. Empty: all but a tenth of it, and at least 2 GB, kept free.',
                1,
              ],
              [
                'cacheRamMib',
                'Prompt cache (MiB)',
                'The most memory a model may use to keep processed prompts. Empty: half of the system memory left once it is loaded.',
                0,
              ],
            ] as const
          ).map(([key, label, help, min]) => (
            <InfoRow
              key={key}
              title={label}
              help={help}
              value={
                <SettingsInput
                  aria-label={label}
                  type="number"
                  min={min}
                  step={1}
                  placeholder="Automatic"
                  value={(key in defaults ? defaults[key] : settings[key]) ?? ''}
                  onChange={(event) =>
                    setDefaults((current) => ({
                      ...current,
                      [key]: event.target.value === '' ? null : Number(event.target.value),
                    }))
                  }
                />
              }
            />
          ))}
          <InfoRow
            title="Run media and language models"
            help="Automatic gives each image or music job the memory it needs beside the language models, and makes room when there is not enough. One at a time unloads every language model before each job."
            value={
              <SettingsSelect
                label="Runtime concurrency"
                value={defaults.renderMode ?? settings.renderMode}
                options={[
                  { value: 'automatic', label: 'Automatic' },
                  { value: 'exclusive', label: 'One at a time' },
                ]}
                onPick={(value) => setDefaults((current) => ({ ...current, renderMode: value }))}
              />
            }
          />
          <p className="hs-settings-note">
            A new Models loaded at once or Minimum automatic context restarts the language runtime
            and unloads every language model.
          </p>
          <div className="hs-settings-actions hs-model-runtime-actions">
            <SettingsButton
              type="submit"
              disabled={pending !== null || Object.keys(defaults).length === 0}
            >
              {pending === 'defaults' ? 'Saving…' : 'Save defaults'}
            </SettingsButton>
          </div>
        </SettingsCard>
      </form>
      <SettingsSection
        action={
          <SettingsButton
            label={pending === 'survey' ? 'Checking…' : 'Refresh'}
            disabled={pending !== null}
            onClick={() => {
              setPending('survey');
              setFailure(null);
              void get('/local/survey')
                .then(onChanged)
                .catch((error: Error) => setFailure(error.message))
                .finally(() => setPending(null));
            }}
          />
        }
      >
        This computer
      </SettingsSection>
      <SettingsCard>
        <InfoRow title="Memory" value={sizeWords(host.memoryMib * 1024 * 1024)} />
        {host.devices.map((device) => (
          <InfoRow
            key={device.id}
            title={device.name}
            sub={`${sizeWords(device.freeMib * 1024 * 1024)} available`}
            value={sizeWords(device.totalMib * 1024 * 1024)}
          />
        ))}
        {host.devices.length === 0 && (
          <p className="hs-settings-note">
            No graphics processor was reported by the selected language runtime.
          </p>
        )}
      </SettingsCard>
    </>
  );
}
