import { useEffect, useRef, useState } from 'react';
import {
  SettingsButton,
  GearGlyph,
  IconButton,
  InfoRow,
  Meter,
  ModelAvatar,
  ModelLibraryRow,
  ModelCapabilities,
  ModelMemory,
  SettingsCard,
  SettingsSection,
  Toggle,
  sizeWords,
  useFloatingTips,
} from '@hearthscale/ui';
import type { CatalogModel } from '@hearthscale/contract';
import { get, post } from '../daemon.ts';
import {
  countdown,
  isTextRole,
  RENDER_KIND_LABELS,
  renderLabel,
  tokens,
  type DaemonSettings,
  type MemoryView,
  type RenderRow,
} from '../types.ts';

const MIB = 1024 * 1024;

/** How often the memory view reads the Server again, in milliseconds. */
const MEMORY_EVERY_MS = 3000;

/** One graphics device or system memory: what models hold, what other
 *  programs use, what the Server keeps free, and what a new model could
 *  take now. */
function PoolRow({
  title,
  totalMib,
  freeMib,
  modelsMib,
  keptMib,
  headroomMib,
  runtimeView,
}: {
  title: string;
  totalMib: number;
  freeMib: number;
  modelsMib: number;
  keptMib: number;
  headroomMib: number;
  runtimeView?: boolean;
}) {
  const used = Math.max(0, totalMib - freeMib);
  const others = Math.max(0, used - modelsMib);
  return (
    <InfoRow
      title={title}
      sub={`${sizeWords(modelsMib * MIB)} for models, ${sizeWords(others * MIB)} other programs, ${sizeWords(keptMib * MIB)} kept free, ${sizeWords(headroomMib * MIB)} for a new model${runtimeView ? ', as the runtime reports it' : ''}`}
      value={
        <Meter
          value={totalMib > 0 ? used / totalMib : 0}
          label={`${title} in use`}
          {...(freeMib < keptMib && { tone: 'bad' as const })}
        />
      }
    />
  );
}

/** What a loaded model holds, in words. */
function holds(view: MemoryView | null, id: string): string | null {
  const model = view?.models.find((row) => row.id === id);
  if (!model) return null;
  const { claim } = model;
  const graphics = Object.values(claim.devices).reduce((sum, mib) => sum + mib, 0);
  const parts = [
    ...(graphics > 0 ? [`${sizeWords(graphics * MIB)} graphics memory`] : []),
    `${sizeWords(claim.hostMib * MIB)} system memory`,
    ...(claim.growthMib > 0 ? [`up to ${sizeWords(claim.growthMib * MIB)} more as it serves`] : []),
    ...(model.spilledMib > 0
      ? [`${sizeWords(model.spilledMib * MIB)} moved off the graphics card`]
      : []),
  ];
  return `${parts.join(', ')}${claim.measured ? '' : ', estimated'}`;
}

export function LoadedPage({
  models,
  renders,
  settings,
  onModelSettings,
  onChanged,
}: {
  models: CatalogModel[];
  renders: RenderRow[];
  settings: DaemonSettings;
  onModelSettings: (id: string) => void;
  onChanged: () => void;
}) {
  const [refused, setRefused] = useState<{ id: string; message: string } | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const tips = useFloatingTips();
  const readAt = useRef(Date.now());
  useEffect(() => {
    readAt.current = Date.now();
  }, [models]);
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  const [memory, setMemory] = useState<MemoryView | null>(null);
  useEffect(() => {
    let live = true;
    const read = () =>
      void get<MemoryView>('/local/memory')
        .then((view) => live && setMemory(view))
        .catch(() => {});
    read();
    const timer = setInterval(read, MEMORY_EVERY_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);

  const loaded = models.filter((model) => model.state === 'resident' || model.state === 'loading');
  const life = (model: CatalogModel): string => {
    const instance = model.instance;
    if (!instance) return 'Starting…';
    if (instance.idleSeconds === null) return 'In use';
    if (instance.pinned) return 'Kept loaded';
    const idle = instance.idleSeconds + (Date.now() - readAt.current) / 1000;
    return `Unloads in ${countdown(settings.keepAliveSeconds - idle)}`;
  };
  const run = async (id: string, path: string, body?: unknown) => {
    setPending(id);
    setRefused(null);
    try {
      await post(path, body);
      onChanged();
    } catch (error) {
      setRefused({ id, message: error instanceof Error ? error.message : String(error) });
    } finally {
      setPending(null);
    }
  };

  return (
    <>
      <SettingsSection first>Loaded models</SettingsSection>
      <SettingsCard>
        {loaded.length === 0 && (
          <p className="hs-settings-note">
            Nothing is loaded. Choose Load in My models, or let a request load its model on demand.
          </p>
        )}
        {loaded.map((model) => {
          const keep = tips(model.id, 'Keep loaded', {
            sub: 'Prevent automatic unloading when idle.',
          });
          return (
            <ModelLibraryRow
              key={model.id}
              name={model.label}
              mark={<ModelAvatar identity={model.identity} size={24} />}
              facts={
                <>
                  <span>{life(model)}</span>
                  <ModelCapabilities capabilities={model.capabilities} />
                  {model.instance?.contextLength !== undefined && (
                    <span>{tokens(model.instance.contextLength)} context per request</span>
                  )}
                  {!!model.instance?.tokensPerSecond && (
                    <span>{model.instance.tokensPerSecond.toFixed(1)} tokens/s</span>
                  )}
                  {holds(memory, model.id) && <span>{holds(memory, model.id)}</span>}
                </>
              }
              {...(refused?.id === model.id ? { error: refused.message } : {})}
              actions={
                <>
                  <IconButton
                    className="hs-model-hover-action"
                    aria-label={`Settings for ${model.label}`}
                    size="sm"
                    onClick={() => onModelSettings(model.id)}
                  >
                    <GearGlyph size={15} />
                  </IconButton>
                  {isTextRole(model.role) && (
                    <span {...keep.hover}>
                      <Toggle
                        aria-label={`Keep ${model.label} loaded`}
                        checked={model.instance?.pinned ?? false}
                        disabled={pending !== null || model.state === 'loading'}
                        onChange={(pinned) =>
                          void run(model.id, `/local/models/${model.id}/pin`, { pinned })
                        }
                      />
                      {keep.tip}
                    </span>
                  )}
                  <SettingsButton
                    disabled={pending !== null || model.state === 'loading'}
                    onClick={() => void run(model.id, '/local/models/unload', { id: model.id })}
                  >
                    Unload
                  </SettingsButton>
                </>
              }
            />
          );
        })}
      </SettingsCard>
      {renders.length > 0 && (
        <>
          <SettingsSection>Media jobs</SettingsSection>
          <SettingsCard>
            {renders.map((render) => {
              const model = models.find((candidate) => candidate.id === render.model);
              return (
                <ModelLibraryRow
                  key={render.jobId}
                  name={render.prompt}
                  mark={model ? <ModelAvatar identity={model.identity} size={24} /> : null}
                  facts={
                    <>
                      <span>{RENDER_KIND_LABELS[render.kind]}</span>
                      {model && <span>{model.label}</span>}
                      <span>{renderLabel(render)}</span>
                      {render.memory && <ModelMemory plan={render.memory} />}
                    </>
                  }
                  {...(refused?.id === render.jobId ? { error: refused.message } : {})}
                  actions={
                    <SettingsButton
                      disabled={pending !== null}
                      onClick={() =>
                        void run(render.jobId, `/local/renders/${render.jobId}/cancel`)
                      }
                    >
                      Cancel
                    </SettingsButton>
                  }
                />
              );
            })}
          </SettingsCard>
        </>
      )}
      {memory && (
        <>
          <SettingsSection>Memory</SettingsSection>
          <SettingsCard>
            {memory.devices.map((device) => (
              <PoolRow
                key={device.id}
                title={device.name}
                totalMib={device.totalMib}
                freeMib={device.freeMib}
                modelsMib={memory.models.reduce(
                  (sum, model) => sum + (model.claim.devices[device.id] ?? 0),
                  0,
                )}
                keptMib={device.unified ? 0 : memory.reserveMib}
                headroomMib={memory.headroom.devices[device.id] ?? 0}
                runtimeView={device.source === 'runtime'}
              />
            ))}
            <PoolRow
              title="System memory"
              totalMib={memory.system.totalMib}
              freeMib={memory.system.availableMib}
              modelsMib={memory.models.reduce((sum, model) => sum + model.claim.hostMib, 0)}
              keptMib={memory.systemReserveMib}
              headroomMib={memory.headroom.systemMib}
            />
          </SettingsCard>
          <SettingsSection>Memory decisions</SettingsSection>
          <SettingsCard>
            {memory.decisions.length === 0 && (
              <p className="hs-settings-note">Nothing had to make room since the Server started.</p>
            )}
            {[...memory.decisions].reverse().map((decision) => (
              <InfoRow
                key={`${decision.at}:${decision.text}`}
                title={decision.text}
                value={new Date(decision.at * 1000).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              />
            ))}
          </SettingsCard>
        </>
      )}
    </>
  );
}
