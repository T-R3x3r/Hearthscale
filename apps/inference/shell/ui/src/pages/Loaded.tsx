import { useEffect, useRef, useState } from 'react';
import {
  SettingsButton,
  GearGlyph,
  IconButton,
  ModelLibraryRow,
  ModelCapabilities,
  SettingsCard,
  SettingsSection,
  Toggle,
  Tip,
} from '@hearthscale/ui';
import type { CatalogModel } from '@hearthscale/contract';
import { post } from '../daemon.ts';
import { ModelMark } from '../ModelMark.tsx';
import { countdown, renderLabel, tokens, type DaemonSettings, type RenderRow } from '../types.ts';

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
  const readAt = useRef(Date.now());
  useEffect(() => {
    readAt.current = Date.now();
  }, [models]);
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(timer);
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
      const response = await post(path, body);
      if (!response.ok) {
        const content = await response.text();
        let parsed;
        try {
          parsed = JSON.parse(content);
        } catch {
          parsed = null;
        }
        throw new Error(
          typeof parsed?.error?.message === 'string'
            ? parsed.error.message
            : content || `Request failed (${response.status}).`,
        );
      }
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
        {loaded.map((model) => (
          <ModelLibraryRow
            key={model.id}
            name={model.name}
            mark={<ModelMark model={model} size={24} />}
            facts={
              <>
                <span>{life(model)}</span>
                <ModelCapabilities capabilities={model.capabilities} />
                {model.instance && <span>{tokens(model.instance.contextLength)} context</span>}
                {!!model.instance?.tokensPerSecond && (
                  <span>{model.instance.tokensPerSecond.toFixed(1)} tokens/s</span>
                )}
              </>
            }
            {...(refused?.id === model.id ? { error: refused.message } : {})}
            actions={
              <>
                <IconButton
                  className="hs-model-hover-action"
                  aria-label={`Settings for ${model.name}`}
                  size="sm"
                  onClick={() => onModelSettings(model.id)}
                >
                  <GearGlyph size={15} />
                </IconButton>
                <span className="hs-tipwrap">
                  <Toggle
                    aria-label={`Keep ${model.name} loaded`}
                    checked={model.instance?.pinned ?? false}
                    disabled={pending !== null || model.state === 'loading'}
                    onChange={(pinned) =>
                      void run(model.id, `/local/models/${model.id}/pin`, { pinned })
                    }
                  />
                  <Tip title="Keep loaded" sub="Prevent automatic unloading when idle." />
                </span>
                <SettingsButton
                  disabled={pending !== null || model.state === 'loading'}
                  onClick={() => void run(model.id, '/local/models/unload', { id: model.id })}
                >
                  Unload
                </SettingsButton>
              </>
            }
          />
        ))}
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
                  mark={model ? <ModelMark model={model} size={24} /> : null}
                  facts={
                    <>
                      {model && <span>{model.name}</span>}
                      <span>{renderLabel(render)}</span>
                    </>
                  }
                  {...(refused?.id === render.jobId ? { error: refused.message } : {})}
                  actions={
                    <SettingsButton
                      disabled={pending !== null}
                      onClick={() =>
                        void run(render.jobId, `/control/renders/${render.jobId}/cancel`)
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
    </>
  );
}
