import { useEffect, useState } from 'react';
import {
  Chip,
  InfoRow,
  IconButton,
  ModelRuntimeRow,
  SettingsButton,
  SettingsCard,
  SettingsInput,
  SettingsSection,
  SettingsSelect,
  ToggleRow,
  TrashGlyph,
  percentWords,
  sizeWords,
  spaces,
} from '@hearthscale/ui';
import { runtimeName } from '@hearthscale/contract';
import { del, get, patch, post } from '../daemon.ts';
import { host as windowHost } from '../host.ts';
import {
  accelerationName,
  buildLabel,
  formatLabel,
  kindsOffWords,
  roleLabel,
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
  const [defaults, setDefaults] = useState<Partial<DaemonSettings>>({});
  const allMemory = defaults.allMemory ?? settings.allMemory;
  const [forkInput, setForkInput] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const kinds = [...new Set(engines.engines.map((engine) => engine.engine))];
  const forksOf = (kind: string) => engines.forks[kind] ?? [];
  const isFork = (engine: EngineRow) => engine.repo !== engines.upstream[engine.engine];
  const unseen = Object.values(engines.updates).some((update) => update.unseen);
  // The page shows every newer build on its card, so its notices are seen.
  useEffect(() => {
    if (unseen) void post('/local/engines/updates/seen').then(onChanged);
  }, [unseen, onChanged]);
  const run = async (id: string, action: () => Promise<unknown>) => {
    setPending(id);
    setFailure(null);
    try {
      const body = await action();
      if (id.startsWith('check:')) {
        const summary = body as { failures: { engine: string; error: string }[] };
        if (summary.failures.length)
          setFailure(summary.failures.map((entry) => `${entry.engine}: ${entry.error}`).join('\n'));
        else setChecked((value) => ({ ...value, [id.slice('check:'.length)]: true }));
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
      <SettingsSection first>Runtimes</SettingsSection>
      <p className="hs-model-settings-note">
        Each runtime runs the tasks and model formats listed on its card. Choose an acceleration
        method and a build for this device.
      </p>
      {engines.kindsOff && engines.kindsOff.length > 0 && (
        <p className="hs-model-settings-note">{kindsOffWords(engines.kindsOff)}</p>
      )}
      {failure && (
        <p className="hs-model-error" role="alert">
          {failure}
        </p>
      )}
      {engines.upgradable && (
        <SettingsCard>
          <ToggleRow
            title="Install faster builds automatically"
            help="Faster builds for this graphics card, such as CUDA builds for NVIDIA, download in the background after setup and replace the builds in use. They are larger downloads. A build you choose on a runtime's card stays."
            on={settings.upgradeRuntimes}
            {...(pending === null && {
              onFlip: () =>
                void run('upgrade', () =>
                  patch('/local/settings', { upgradeRuntimes: !settings.upgradeRuntimes }),
                ),
            })}
          />
        </SettingsCard>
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
        const update = engines.updates[kind];
        const under = engines.switches[kind];
        const newer = update && rows.find((engine) => key(engine) === update.to);
        const checkable = kind in engines.upstream;
        const attention =
          current &&
          (installing ||
            !current.installed ||
            !selected ||
            current.status.state !== 'compatible' ||
            current.installError);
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
              <>
                {update && (
                  <Chip tone="info" title="Newer than the build in use">
                    {`${update.build} available`}
                  </Chip>
                )}
                {current?.installed && !installing && (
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
                )}
              </>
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
                    menuHeight={spaces(75)}
                    value={chosen}
                    placeholder="Choose a build"
                    options={available.map((engine) => ({
                      value: key(engine),
                      label: buildLabel(engine),
                      disabled: engine.status.state === 'incompatiblePlatform' && !engine.installed,
                      sub: [
                        engine.status.state === 'incompatiblePlatform'
                          ? (engine.status.reason ?? 'Not compatible with this device')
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
              attention || update || checkable ? (
                <>
                  {update?.error && (
                    <span className="hs-model-error" role="alert">
                      {update.error}
                    </span>
                  )}
                  {checked[kind] && !update && (
                    <span className="hs-model-settings-note" role="status">
                      No newer build
                    </span>
                  )}
                  {attention && current.installError && (
                    <span className="hs-model-error" role="alert">
                      {current.installError}
                    </span>
                  )}
                  {attention &&
                    (wrongPlatform ||
                      (current.installed && current.status.state !== 'compatible')) && (
                      <span className="hs-model-error">
                        {current.status.reason ??
                          'This runtime is not compatible with this device.'}
                      </span>
                    )}
                  {installing ? (
                    <>
                      <span className="hs-model-runtime-progress" role="status">
                        <progress
                          value={installing.phase ? undefined : installing.receivedBytes}
                          max={Math.max(1, installing.totalBytes)}
                        />
                        {installing.phase ??
                          percentWords(
                            installing.receivedBytes / Math.max(1, installing.totalBytes),
                          )}
                      </span>
                      {under && !under.switching && (
                        <SettingsButton
                          label={
                            pending === `cancel:${kind}`
                              ? 'Cancelling…'
                              : under.update
                                ? 'Cancel update'
                                : 'Cancel install'
                          }
                          disabled={pending !== null}
                          onClick={() =>
                            void run(`cancel:${kind}`, () =>
                              post('/local/engines/cancel', { engine: kind }),
                            )
                          }
                        />
                      )}
                    </>
                  ) : (
                    <>
                      {checkable && (
                        <SettingsButton
                          label={pending === `check:${kind}` ? 'Checking…' : 'Check for updates'}
                          disabled={pending !== null || !!under}
                          onClick={() =>
                            void run(`check:${kind}`, () =>
                              post('/local/engines/refresh', { engine: kind }),
                            )
                          }
                        />
                      )}
                      {update && !under && newer && (
                        <SettingsButton
                          strong
                          label={
                            pending === `update:${kind}`
                              ? 'Installing…'
                              : newer.installed
                                ? `Install ${update.build}`
                                : `Install ${update.build} (${sizeWords(newer.fetchBytes)})`
                          }
                          disabled={pending !== null}
                          onClick={() =>
                            void run(`update:${kind}`, () =>
                              post('/local/engines/update', { engine: kind }),
                            )
                          }
                        />
                      )}
                      {attention && (!selected || !current.installed) && (
                        <SettingsButton
                          strong
                          label={
                            pending === chosen
                              ? 'Installing…'
                              : current.installed
                                ? 'Use this build'
                                : current.engine === 'diffusers'
                                  ? 'Install Python & CUDA packages'
                                  : `Install (${sizeWords(current.fetchBytes)})`
                          }
                          disabled={
                            pending !== null ||
                            wrongPlatform ||
                            (current.installed && current.status.state !== 'compatible')
                          }
                          onClick={() =>
                            void run(chosen, () => post('/local/engines/install', { name: chosen }))
                          }
                        />
                      )}
                    </>
                  )}
                </>
              ) : undefined
            }
            footer={
              kind === 'diffusers' ||
              (windowHost().remote && forksOf(kind).length === 0) ? undefined : (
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
                  {!windowHost().remote && (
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
                  )}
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
            help="The minimum context per request when memory is fitted automatically."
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
          <ToggleRow
            title="Use all memory"
            help="Keeps no memory free and refuses no model for what other programs hold. The device may get slow, and a model larger than it can hold fails as it loads."
            on={allMemory}
            onFlip={() => setDefaults((current) => ({ ...current, allMemory: !allMemory }))}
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
                'For other programs on each graphics card. Empty: 512 MiB; a Mac keeps system memory free instead.',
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
                'The most models may use of system memory. Empty: all but 1 GB kept free.',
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
                  disabled={allMemory && key !== 'maxLoaded' && key !== 'cacheRamMib'}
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
            help="Automatic gives each image, video or music job the memory it needs beside the language models, and makes room when there is not enough. One at a time unloads every language model before each job."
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
        This device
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
