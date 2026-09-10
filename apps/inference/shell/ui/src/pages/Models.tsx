/**
 * My models: the library on this device, whatever put it there — a row per
 * model with what the file states about itself, where it sits on disk, its
 * load settings behind the gear, and Delete. The one control that sets the
 * model which describes pictures sits at the foot, because a setting
 * nothing can reach is a setting nobody has.
 */
import { useState } from 'react';
import {
  GearGlyph,
  IconButton,
  InfoRow,
  MonoLabel,
  SettingsButton,
  SettingsSection,
  SettingsSelect,
  SettingsTitle,
  TrashGlyph,
} from '@hearthscale/ui';
import type { CatalogModel } from '@hearthscale/contract';
import { del, patch, post } from '../daemon.ts';
import { LoadDefaults } from '../LoadDefaults.tsx';
import { ModelMark } from '../ModelMark.tsx';
import { StateDot } from '../StateDot.tsx';
import { gb, params, stateLabel, tokens } from '../types.ts';

/** What the row says about the file itself, in one line. */
function facts(m: CatalogModel, modelsDir: string): string {
  const parts = [m.id.split('/')[0], m.quantization || m.format];
  if (m.sizeBytes) parts.push(gb(m.sizeBytes));
  if (m.params) parts.push(params(m.params));
  if (m.maxContextLength) parts.push(`${tokens(m.maxContextLength)} tokens`);
  if (m.capabilities.tools) parts.push('tools');
  if (m.capabilities.vision) parts.push('sees images');
  const sep = modelsDir.includes('\\') ? '\\' : '/';
  parts.push([modelsDir, ...m.id.split('/')].join(sep));
  return parts.join(' · ');
}

export function ModelsPage({
  models,
  visionModel,
  modelsDir,
  onChanged,
}: {
  models: CatalogModel[];
  visionModel: string | null;
  modelsDir: string;
  onChanged: () => void;
}) {
  const [gear, setGear] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<{ id: string; message: string } | null>(null);
  const geared = models.find((m) => m.id === gear);

  const refuse = async (id: string, response: Response) => {
    if (response.ok || response.status === 204) {
      setRefusal(null);
      onChanged();
      return;
    }
    const body = await response.json().catch(() => null);
    setRefusal({ id, message: String(body?.error?.message ?? response.status) });
  };

  return (
    <>
      <SettingsTitle title="My models" />
      {models.length === 0 && <InfoRow title="No model is on this device yet." value={null} />}
      {models.map((m) => (
        <InfoRow
          key={m.id}
          id={m.id}
          title={
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <StateDot state={m.state} />
              <ModelMark model={m} />
              {m.name}
              <MonoLabel size={10}>{m.role}</MonoLabel>
            </span>
          }
          sub={
            refusal?.id === m.id
              ? refusal.message
              : m.reason
                ? `${stateLabel(m)} — ${m.reason}`
                : `${stateLabel(m)} · ${facts(m, modelsDir)}`
          }
          value={
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {(m.state === 'present' || m.state === 'resident') && (
                <IconButton
                  aria-label={`Load settings for ${m.name}`}
                  size="sm"
                  variant="ghost"
                  onClick={() => setGear(m.id)}
                >
                  <GearGlyph size={14} />
                </IconButton>
              )}
              {m.state === 'present' && m.role !== 'image' && (
                <SettingsButton
                  label="Start"
                  onClick={() =>
                    void post('/local/models/load', { id: m.id }).then((r) => refuse(m.id, r))
                  }
                />
              )}
              {(m.state === 'absent' || m.state === 'failed') && (
                <SettingsButton
                  label="Download"
                  strong
                  onClick={() =>
                    void post('/local/models/pull', { catalogue: m.id }).then((r) =>
                      refuse(m.id, r),
                    )
                  }
                />
              )}
              {m.state === 'downloading' && (
                <SettingsButton
                  label="Cancel"
                  onClick={() =>
                    void post('/local/models/cancel', { id: m.id }).then((r) => refuse(m.id, r))
                  }
                />
              )}
              {(m.state === 'present' || m.state === 'resident') && (
                <SettingsButton
                  label={confirmed === m.id ? 'Delete for good?' : 'Delete'}
                  danger
                  icon={<TrashGlyph size={13} />}
                  onClick={() => {
                    if (confirmed !== m.id) {
                      setConfirmed(m.id);
                      return;
                    }
                    setConfirmed(null);
                    void del(`/local/models/${m.id}`).then((r) => refuse(m.id, r));
                  }}
                />
              )}
            </span>
          }
        />
      ))}

      <SettingsSection>Pictures</SettingsSection>
      <InfoRow
        id="vision-model"
        title="Describes pictures"
        sub="What reads a picture for a chat model that cannot see one. With None, a picture reaches such a model as a stated gap."
        value={
          <SettingsSelect
            value={visionModel ?? ''}
            options={[
              { value: '', label: 'None' },
              ...models
                .filter((m) => m.role === 'vision')
                .map((m) => ({ value: m.id, label: m.name })),
            ]}
            onPick={(id) =>
              void patch('/local/settings', { visionModel: id || null }).then(onChanged)
            }
          />
        }
      />

      {geared && <LoadDefaults model={geared} onClose={() => setGear(null)} />}
    </>
  );
}
