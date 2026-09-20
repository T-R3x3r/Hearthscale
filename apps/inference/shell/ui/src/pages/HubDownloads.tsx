import { useEffect, useState } from 'react';
import type { CatalogModel } from '@hearthscale/contract';
import {
  ModelDetails,
  ModelFit,
  InfoRow,
  SettingsButton,
  SettingsSelect,
  SettingsCard,
} from '@hearthscale/ui';
import { get, post } from '../daemon.ts';
import type { HubRelations } from '../hub-discovery.ts';
import {
  formatLabel,
  gb,
  isDraftRole,
  roleLabel,
  stateLabel,
  type Candidate,
  type Host,
  type Listing,
} from '../types.ts';

function preferredVariant(candidates: Candidate[]): string {
  const available = candidates.filter((candidate) => candidate.verifiable && !candidate.reason);
  const primary = available.filter((candidate) => !candidate.role.startsWith('draft-'));
  return (
    (
      primary.find((candidate) => /^(?:UD-)?Q4_K(?:_M)?$/i.test(candidate.quantization)) ??
      primary[0] ??
      available[0] ??
      candidates[0]
    )?.path ?? ''
  );
}

function fitAssets(candidate: Candidate, projector: string): { bytes: number; note?: string } {
  if (candidate.projectorOptions.length === 0) return { bytes: candidate.sizeBytes };
  const available = candidate.projectorOptions.filter((option) => option.verifiable);
  const chosen = available.find((option) => option.path === projector);
  if (chosen) return { bytes: candidate.sizeBytes + chosen.sizeBytes };
  if (available.length === 0) return { bytes: 0 };
  return {
    bytes: candidate.sizeBytes + Math.max(...available.map((option) => option.sizeBytes)),
    note: 'Includes the largest available vision projector until you choose one.',
  };
}

function componentFacts(components: string[]): { label: string; values: string[] }[] {
  const grouped = new Map<string, string[]>();
  for (const component of components) {
    const separator = component.indexOf(': ');
    const part = separator < 0 ? '' : component.slice(0, separator);
    const path = separator < 0 ? component : component.slice(separator + 2);
    const label =
      (
        {
          vae: 'VAE',
          llm: 'Text encoder',
          clip_l: 'CLIP L',
          clip_g: 'CLIP G',
          t5xxl: 'T5',
        } as Record<string, string>
      )[part] ??
      (part || 'Includes');
    grouped.set(label, [...(grouped.get(label) ?? []), path.split('/').at(-1) ?? path]);
  }
  return Array.from(grouped, ([label, values]) => ({ label, values }));
}

export function HubDownloads({
  original,
  quantizations,
  host,
  models,
  installedIds,
  pendingIds,
  onChanged,
  onDownloadFailure,
}: {
  original: Listing;
  quantizations: HubRelations;
  host: Host;
  models: CatalogModel[];
  installedIds: string[];
  pendingIds: string[];
  onChanged: () => void;
  onDownloadFailure: (message: string) => void;
}) {
  const [source, setSource] = useState<string | null>(
    original.candidates.some((candidate) => candidate.verifiable && !candidate.reason)
      ? original.repo
      : null,
  );
  const [resolved, setResolved] = useState<Listing | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [variant, setVariant] = useState('');
  const [projector, setProjector] = useState('');
  const [downloading, setDownloading] = useState(false);
  useEffect(() => {
    if (source === null && !quantizations.busy) {
      setSource(
        quantizations.rows.find(
          (model) =>
            model.formats.includes('gguf') &&
            model.identity.repository === original.model.identity.repository,
        )?.repo ?? original.repo,
      );
    }
  }, [
    source,
    original.repo,
    original.model.identity.repository,
    quantizations.busy,
    quantizations.rows,
  ]);
  useEffect(() => {
    const controller = new AbortController();
    setResolved(null);
    setFailure(null);
    setVariant('');
    setProjector('');
    if (source === original.repo) {
      setResolved(original);
      setVariant(preferredVariant(original.candidates));
    } else if (source !== null) {
      void get<Listing>(`/local/discover/${source}`, controller.signal)
        .then((listing) => {
          if (controller.signal.aborted) return;
          setResolved(listing);
          setVariant(preferredVariant(listing.candidates));
        })
        .catch((error: Error) => {
          if (!controller.signal.aborted) setFailure(error.message);
        });
    }
    return () => controller.abort();
  }, [source, original, revision]);
  const downloadListing = resolved?.repo === source ? resolved : null;
  const selected = downloadListing?.candidates.find((candidate) => candidate.path === variant);
  const needsProjector = !!selected?.projectorOptions.length;
  const selectedProjector = selected?.projectorOptions.find((option) => option.path === projector);
  const selectedId = needsProjector ? selectedProjector?.id : selected?.id;
  const model = models.find((entry) => entry.id === selectedId);
  const installed = !!selectedId && installedIds.includes(selectedId);
  const incomplete = !!selectedId && pendingIds.includes(selectedId);
  const queued = model?.state === 'downloading';
  const sources = [
    original.model,
    ...quantizations.rows.filter((row) => row.repo !== original.repo),
  ];
  const request = async (path: string, body: unknown) => {
    const response = await post(path, body);
    if (!response.ok) {
      const content = await response.json().catch(() => null);
      throw new Error(
        String(content?.error?.message ?? `The request failed (${response.status}).`),
      );
    }
  };
  return (
    <SettingsCard>
      <InfoRow
        title="Download source"
        value={
          <SettingsSelect
            label="Download source"
            value={source ?? ''}
            disabled={downloading || sources.length < 2}
            menuHeight={320}
            options={[
              ...(source === null
                ? [{ value: '', label: 'Finding download sources…', disabled: true }]
                : []),
              ...sources.map((row) => ({
                value: row.repo,
                label: row.repo === original.repo ? 'Original repository' : row.repo,
                sub:
                  row.repo === original.repo ? row.repo : row.formats.map(formatLabel).join(', '),
              })),
            ]}
            onPick={setSource}
          />
        }
      />
      {quantizations.error && (
        <InfoRow
          title="Could not read converted downloads"
          sub={quantizations.error}
          value={
            <SettingsButton
              label="Retry sources"
              disabled={quantizations.busy || downloading}
              onClick={quantizations.retry}
            />
          }
        />
      )}
      {quantizations.next && (
        <InfoRow
          title="More converted sources are available"
          value={
            <SettingsButton
              label={quantizations.busy ? 'Loading…' : 'Show more sources'}
              disabled={quantizations.busy || downloading}
              onClick={() => void quantizations.more()}
            />
          }
        />
      )}
      {!downloadListing && !failure && (
        <InfoRow
          title={source ? 'Checking the selected download source…' : 'Finding download sources…'}
          value={null}
        />
      )}
      {failure && (
        <InfoRow
          title="This download source could not be read"
          sub={failure}
          value={<SettingsButton label="Retry" onClick={() => setRevision((value) => value + 1)} />}
        />
      )}
      {downloadListing && downloadListing.candidates.length === 0 && (
        <InfoRow
          title="No supported download in this repository"
          sub={
            sources.length > 1
              ? 'Choose another source above. Server checks its files and required components before offering a download.'
              : quantizations.busy
                ? 'Checking for separately published quantizations…'
                : 'No recognized layout or declared quantization is available through the current runtime adapters.'
          }
          value={null}
        />
      )}
      {selected && (
        <div className="hs-model-download">
          <div className="hs-model-download-controls">
            <SettingsSelect
              label="Download variant"
              disabled={downloading}
              value={variant}
              menuHeight={320}
              options={downloadListing!.candidates.map((candidate) => ({
                value: candidate.path,
                label: [
                  candidate.role.startsWith('draft-') ? roleLabel(candidate.role) : null,
                  formatLabel(candidate.format),
                  candidate.quantization,
                  gb(candidate.sizeBytes),
                ]
                  .filter(Boolean)
                  .join(', '),
                sub: candidate.path,
                trailing: (
                  <ModelFit
                    {...fitAssets(candidate, projector)}
                    memoryMib={host.memoryMib}
                    devices={host.devices}
                    acceleratorRequired={candidate.engine === 'diffusers'}
                    variant="icon"
                  />
                ),
                disabled: !candidate.verifiable || !!candidate.reason,
              }))}
              onPick={(value) => {
                setVariant(value);
                setProjector('');
              }}
            />
            <SettingsButton
              disabled={
                downloading ||
                installed ||
                queued ||
                !selected.verifiable ||
                !!selected.reason ||
                (needsProjector && !selectedProjector?.verifiable)
              }
              onClick={() => {
                setDownloading(true);
                void request('/local/models/pull', {
                  hf: {
                    repo: downloadListing!.repo,
                    file: selected.path,
                    ...(selectedProjector ? { projector: selectedProjector.path } : {}),
                  },
                })
                  .then(onChanged)
                  .catch((error: Error) => onDownloadFailure(error.message))
                  .finally(() => setDownloading(false));
              }}
            >
              {downloading
                ? 'Starting…'
                : installed
                  ? 'Installed'
                  : queued
                    ? stateLabel(model)
                    : incomplete
                      ? model?.reason
                        ? 'Retry download'
                        : 'Resume download'
                      : 'Download'}
            </SettingsButton>
          </div>
          {needsProjector && (
            <div className="hs-model-download-controls">
              <SettingsSelect
                label="Vision projector"
                disabled={downloading}
                value={projector}
                menuHeight={280}
                options={[
                  { value: '', label: 'Choose a vision projector…' },
                  ...selected.projectorOptions.map((option) => ({
                    value: option.path,
                    label: option.path.split('/').at(-1) ?? option.path,
                    sub: option.verifiable
                      ? gb(option.sizeBytes)
                      : 'No verifiable download is published',
                    trailing: (
                      <ModelFit
                        bytes={selected.sizeBytes + option.sizeBytes}
                        memoryMib={host.memoryMib}
                        devices={host.devices}
                        acceleratorRequired={selected.engine === 'diffusers'}
                        variant="icon"
                      />
                    ),
                    disabled: !option.verifiable,
                  })),
                ]}
                onPick={setProjector}
              />
            </div>
          )}
          <ModelFit
            {...fitAssets(selected, projector)}
            memoryMib={host.memoryMib}
            devices={host.devices}
            acceleratorRequired={selected.engine === 'diffusers'}
          />
          <ModelDetails
            variant="compact"
            facts={[
              { label: 'Use', values: [roleLabel(selected.role)] },
              { label: 'Runtime', values: [selected.engine] },
            ]}
            secondary={componentFacts([
              ...selected.components,
              ...(selectedProjector ? [`Vision projector: ${selectedProjector.path}`] : []),
            ])}
          />
          {[
            selectedProjector
              ? `${gb(selected.sizeBytes + selectedProjector.sizeBytes)} with projector`
              : needsProjector
                ? 'Choose a compatible vision projector to download'
                : selected.projector
                  ? 'Includes vision projector'
                  : null,
            isDraftRole(selected.role)
              ? 'Auxiliary weights for a compatible model’s speculative decoding'
              : null,
            queued ? 'View progress in My models' : null,
            selected.reason ??
              (!selected.verifiable ? 'No verifiable download is published' : null),
          ]
            .filter(Boolean)
            .map((message) => (
              <p className="hs-model-download-facts" key={message}>
                {message}
              </p>
            ))}
          {!installed && model?.reason && (
            <p className="hs-model-error" role="alert">
              {model.reason}
            </p>
          )}
        </div>
      )}
    </SettingsCard>
  );
}
