/**
 * Loaded: what holds the device right now. Each resident model states the
 * context the engine allocated, the engine's own tokens per second, the
 * settings it was loaded with and how long it has left before the
 * keep-alive takes it. Stop never forces: a model a request is streaming
 * through answers with the refusal instead of killing that stream. Any
 * render holding the device is a row here too.
 */
import { useEffect, useRef, useState } from 'react';
import { InfoRow, SettingsButton, SettingsSection, Toggle } from '@hearthscale/ui';
import type { CatalogModel } from '@hearthscale/contract';
import { post } from '../daemon.ts';
import { ModelMark } from '../ModelMark.tsx';
import { StateDot } from '../StateDot.tsx';
import { countdown, renderLabel, tokens, type DaemonSettings, type RenderRow } from '../types.ts';

/** What a loaded instance says about itself. */
function instanceFacts(m: CatalogModel): string {
  const i = m.instance;
  if (!i) return '';
  const parts = [`${tokens(i.contextLength)} tokens allocated`];
  if (i.tokensPerSecond) parts.push(`${i.tokensPerSecond.toFixed(1)} tokens/s`);
  if (i.gpuOffload !== undefined) parts.push(`GPU offload ${i.gpuOffload}`);
  if (i.flashAttention !== undefined) {
    parts.push(`flash attention ${i.flashAttention ? 'on' : 'off'}`);
  }
  return parts.join(' · ');
}

export function LoadedPage({
  models,
  renders,
  settings,
}: {
  models: CatalogModel[];
  renders: RenderRow[];
  settings: DaemonSettings;
}) {
  const [refused, setRefused] = useState<{ id: string; message: string } | null>(null);
  // The daemon states the idle seconds at each read of the catalogue; the
  // seconds since that read carry the countdown between them.
  const readAt = useRef(Date.now());
  useEffect(() => {
    readAt.current = Date.now();
  }, [models]);
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  const loaded = models.filter((m) => m.state === 'resident' || m.state === 'loading');

  const life = (m: CatalogModel): string => {
    const i = m.instance;
    if (!i) return 'starting…';
    if (i.pinned) return 'pinned — it stays';
    if (i.idleSeconds === null) return 'answering a request';
    const idle = i.idleSeconds + (Date.now() - readAt.current) / 1000;
    return `unloads in ${countdown(settings.keepAliveSeconds - idle)}`;
  };

  return (
    <>
      <SettingsSection first>Loaded models</SettingsSection>
      {loaded.length === 0 && (
        <InfoRow
          title="Nothing is loaded."
          sub="A model loads when a request names it, or from Start on My models."
          value={null}
        />
      )}
      {loaded.map((m) => (
        <InfoRow
          key={m.id}
          id={m.id}
          title={
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <StateDot state={m.state} />
              <ModelMark model={m} />
              {m.name}
            </span>
          }
          sub={refused?.id === m.id ? refused.message : `${life(m)} · ${instanceFacts(m)}`}
          value={
            <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Toggle
                aria-label={`Keep ${m.name} loaded`}
                checked={m.instance?.pinned ?? false}
                onChange={(pinned) => void post(`/local/models/${m.id}/pin`, { pinned })}
              />
              <SettingsButton
                label="Stop"
                onClick={() =>
                  void post('/local/models/unload', { id: m.id }).then(async (r) => {
                    if (r.ok || r.status === 204) return setRefused(null);
                    const body = await r.json().catch(() => null);
                    setRefused({ id: m.id, message: String(body?.error?.message ?? r.status) });
                  })
                }
              />
            </span>
          }
        />
      ))}

      {renders.length > 0 && (
        <>
          <SettingsSection>Renders</SettingsSection>
          {renders.map((r) => (
            <InfoRow
              key={r.jobId}
              title={r.prompt}
              sub={`${r.model} · ${renderLabel(r)}`}
              value={
                <SettingsButton
                  label="Cancel"
                  onClick={() => void post(`/control/renders/${r.jobId}/cancel`)}
                />
              }
            />
          ))}
        </>
      )}
    </>
  );
}
