import { useEffect, useState } from 'react';
import {
  isAuxiliaryRole,
  isDraftRole,
  runtimeName,
  type CatalogModel,
  type CompanionOption,
  type CompanionRole,
  type HubCandidate,
  type HubListing,
  type InstallPlan,
} from '@hearthscale/contract';
import {
  ModelDetails,
  ModelFit,
  InfoRow,
  SettingsButton,
  SettingsInput,
  SettingsSelect,
  SettingsCard,
  sizeWords,
  useFloatingTips,
  spaces,
} from '@hearthscale/ui';
import { get, post } from '../daemon.ts';
import type { HubRelations } from '../hub-discovery.ts';
import { InstallReview } from '../InstallReview.tsx';
import { fitsWords, formatLabel, roleLabel, stateLabel, type Host } from '../types.ts';

const OTHER = 'other';
const optionKey = (option: CompanionOption) =>
  option.installed
    ? `${option.installed.modelId}\n${option.installed.path}`
    : `${option.repo}\n${option.path}`;
const fileName = (path: string) => path.split('/').at(-1) ?? path;

/** The words of a licence that is not open for commercial use. */
const limitWords = (license: CompanionOption['license']) =>
  license && !license.commercial ? `${license.name} limits commercial use` : undefined;

/** A menu entry for a downloadable file: its size and a licence that limits it,
 *  or why it cannot be taken. */
function fileEntry(file: {
  sizeBytes: number;
  verifiable: boolean;
  installed?: CompanionOption['installed'];
  license?: CompanionOption['license'];
}) {
  return {
    sub: file.verifiable
      ? [file.installed ? 'Installed' : sizeWords(file.sizeBytes), limitWords(file.license)]
          .filter(Boolean)
          .join(', ')
      : 'No verifiable download is published',
    disabled: !file.verifiable,
  };
}

/** The companion a role takes unless the user chooses another: the first
 *  verifiable file, which the Server orders first for the candidate. */
const defaultCompanion = (options: CompanionOption[]) =>
  options.find((option) => option.verifiable);

function defaultCompanions(candidate: HubCandidate): Record<string, CompanionOption> {
  const chosen: Record<string, CompanionOption> = Object.fromEntries(
    [...candidate.requires, ...candidate.offers].flatMap((need) => {
      const chosen = defaultCompanion(need.options);
      return chosen ? [[need.role, chosen]] : [];
    }),
  );
  if (chosen.llm?.containsVision) delete chosen.llm_vision;
  return chosen;
}

/** A companion role's label inside a sentence. */
const inSentence = (label: string) =>
  /^[A-Z][a-z]/.test(label) ? label[0]!.toLowerCase() + label.slice(1) : label;

/** What a person does about a companion role no file was found for. */
const unfoundWords = (need: CompanionRole) =>
  need.gated
    ? missingTip(need)
    : `No ${inSentence(need.label)} was found for this model. Name a repository that holds one.`;

/** Why the download waits for a companion, and where it is chosen. */
function missingTip(need: CompanionRole): string {
  const label = inSentence(need.label);
  return need.gated
    ? `${need.gated} needs a Hugging Face sign-in. Add your access token with Hugging Face access token under the model list, or choose the ${label} below.`
    : `Choose the ${label} below to download this model.`;
}

function repoOf(text: string): string | null {
  const parts = text
    .trim()
    .replace(/^https?:\/\/huggingface\.co\//, '')
    .split('/')
    .filter(Boolean);
  return parts.length >= 2 && parts.every((part) => /^[\w.-]+$/.test(part))
    ? `${parts[0]}/${parts[1]}`
    : null;
}

/** One companion: a file found in the model's family, or the repository
 *  and file the user names instead; none for a role the model only
 *  offers. */
function CompanionPicker({
  role,
  label,
  options,
  optional = false,
  fallback,
  chosen,
  disabled,
  onPick,
}: {
  role: string;
  label: string;
  options: CompanionOption[];
  /** The model loads the role where a file is named, and runs without. */
  optional?: boolean;
  /** The found file the role goes back to when the user leaves the
   *  manual choice. */
  fallback: CompanionOption | undefined;
  chosen: CompanionOption | undefined;
  disabled: boolean;
  onPick: (chosen: CompanionOption | undefined) => void;
}) {
  const [other, setOther] = useState(options.length === 0);
  const [repoText, setRepoText] = useState('');
  const [files, setFiles] = useState<CompanionOption[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const repo = repoOf(repoText);
  const limit = limitWords(chosen?.license);
  const { hover, tip } = useFloatingTips()(role, limit);
  useEffect(() => {
    setFiles([]);
    setFailure(null);
    if (!repo) return;
    const controller = new AbortController();
    setBusy(true);
    void get<{ files: CompanionOption[] }>(
      `/local/discover/${repo}/files?role=${encodeURIComponent(role)}`,
      controller.signal,
    )
      .then((listing) => {
        if (!controller.signal.aborted) setFiles(listing.files);
      })
      .catch((error: Error) => {
        if (!controller.signal.aborted) setFailure(error.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [repo, role]);
  if (!other) {
    return (
      <div className="hs-model-download-controls" {...hover}>
        <span className="hs-model-companion-label">{label}</span>
        <SettingsSelect
          label={label}
          disabled={disabled}
          value={chosen ? optionKey(chosen) : ''}
          menuHeight={spaces(70)}
          note={limit && 'Limits commercial use'}
          options={[
            ...(optional ? [{ value: '', label: 'None' }] : []),
            ...options.map((option) => ({
              value: optionKey(option),
              label: `${fileName(option.path)} from ${option.repo}`,
              ...fileEntry(option),
            })),
            { value: OTHER, label: 'Another repository…' },
          ]}
          onPick={(value) => {
            if (value === OTHER) {
              setOther(true);
              onPick(undefined);
              return;
            }
            onPick(options.find((entry) => optionKey(entry) === value));
          }}
        />
        {tip}
      </div>
    );
  }
  return (
    <div className="hs-model-download-controls">
      <span className="hs-model-companion-label">{label}</span>
      <SettingsInput
        className="hs-model-companion-repo"
        aria-label={`${label} repository`}
        placeholder="Repository, such as owner/name"
        disabled={disabled}
        value={repoText}
        onChange={(event) => {
          setRepoText(event.target.value);
          onPick(undefined);
        }}
      />
      <SettingsSelect
        label={label}
        disabled={disabled || !repo || busy}
        value={chosen?.path ?? ''}
        menuHeight={spaces(70)}
        options={[
          {
            value: '',
            label: busy
              ? 'Reading the repository…'
              : repo
                ? 'Choose the file…'
                : 'Name a repository first',
          },
          ...files.map((file) => ({
            value: file.path,
            label: fileName(file.path),
            ...fileEntry(file),
          })),
        ]}
        onPick={(path) => onPick(files.find((entry) => entry.path === path))}
      />
      {options.length > 0 && (
        <SettingsButton
          label="Found files"
          disabled={disabled}
          onClick={() => {
            setOther(false);
            setRepoText('');
            onPick(fallback);
          }}
        />
      )}
      {failure && (
        <span className="hs-model-download-facts" role="alert">
          {failure}
        </span>
      )}
    </div>
  );
}

/** The variant a source opens at: the named file where it can be taken, else a
 *  Q4_K file, else the first file that can be taken. */
function preferredVariant(candidates: HubCandidate[], named: string | null): string {
  const available = candidates.filter((candidate) => candidate.verifiable && !candidate.reason);
  const primary = available.filter((candidate) => !isAuxiliaryRole(candidate.role));
  return (
    (
      available.find((candidate) => candidate.path === named) ??
      primary.find((candidate) => /^(?:UD-)?Q4_K(?:_M)?$/i.test(candidate.quantization)) ??
      primary[0] ??
      available.find((candidate) => candidate.fits?.length) ??
      available[0] ??
      candidates[0]
    )?.path ?? ''
  );
}

function fitAssets(
  candidate: HubCandidate,
  projector: string,
  companions: Record<string, CompanionOption>,
): { bytes: number; projectorBytes: number; note?: string } {
  const chosenBytes = [...candidate.requires, ...candidate.offers].reduce(
    (sum, need) => sum + (companions[need.role]?.sizeBytes ?? 0),
    0,
  );
  const withProjector = (projectorBytes: number) => ({
    bytes: candidate.sizeBytes + chosenBytes + projectorBytes,
    projectorBytes,
  });
  if (candidate.projectorOptions.length === 0) return withProjector(0);
  const available = candidate.projectorOptions.filter((option) => option.verifiable);
  const chosen = available.find((option) => option.path === projector);
  if (chosen) return withProjector(chosen.sizeBytes);
  if (available.length === 0) return { bytes: 0, projectorBytes: 0 };
  return {
    ...withProjector(Math.max(...available.map((option) => option.sizeBytes))),
    note: 'Includes the largest available vision projector until you choose one.',
  };
}

function componentFacts(
  components: { label: string; path: string }[],
): { label: string; values: string[] }[] {
  const grouped = new Map<string, string[]>();
  for (const { label, path } of components) {
    grouped.set(label, [...(grouped.get(label) ?? []), fileName(path)]);
  }
  return Array.from(grouped, ([label, values]) => ({ label, values }));
}

export function HubDownloads({
  original,
  file,
  quantizations,
  host,
  models,
  plans,
  installedIds,
  pendingIds,
  onChanged,
  onDownloadFailure,
}: {
  original: HubListing;
  /** The file of the original repository chosen first, where one is named. */
  file: string | null;
  quantizations: HubRelations;
  host: Host;
  models: CatalogModel[];
  plans: InstallPlan[];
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
  const [resolved, setResolved] = useState<HubListing | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [variant, setVariant] = useState('');
  const [projector, setProjector] = useState('');
  const [companions, setCompanions] = useState<Record<string, CompanionOption>>({});
  const [downloading, setDownloading] = useState(false);
  const [review, setReview] = useState<InstallPlan | null>(null);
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
      setVariant(preferredVariant(original.candidates, file));
    } else if (source !== null) {
      void get<HubListing>(`/local/discover/${source}`, controller.signal)
        .then((listing) => {
          if (controller.signal.aborted) return;
          setResolved(listing);
          setVariant(preferredVariant(listing.candidates, null));
        })
        .catch((error: Error) => {
          if (!controller.signal.aborted) setFailure(error.message);
        });
    }
    return () => controller.abort();
  }, [source, original, file, revision]);
  const downloadListing = resolved?.repo === source ? resolved : null;
  const selected = downloadListing?.candidates.find((candidate) => candidate.path === variant);
  useEffect(() => {
    setCompanions(selected ? defaultCompanions(selected) : {});
  }, [selected]);
  const needsProjector = !!selected?.projectorOptions.length;
  const selectedProjector = selected?.projectorOptions.find((option) => option.path === projector);
  const selectedId = needsProjector ? selectedProjector?.id : selected?.id;
  const missingCompanion = selected?.requires.find((need) => !companions[need.role]?.verifiable);
  const model = models.find((entry) => entry.id === selectedId);
  const installed = !!selectedId && installedIds.includes(selectedId);
  const incomplete = !!selectedId && pendingIds.includes(selectedId);
  const queued = model?.state === 'downloading';
  const plan = plans.find((entry) => entry.model.id === selectedId && entry.state !== 'expired');
  const runtimeMissing =
    !!selected && !host.engines.some((engine) => engine.name === selected.engine);
  const approve = (prepared: InstallPlan) =>
    post(`/local/plans/${prepared.digest}/approve`)
      .then(onChanged)
      .catch((error: Error) => onDownloadFailure(error.message));
  const sources = [
    original.model,
    ...quantizations.rows.filter((row) => row.repo !== original.repo),
  ];
  return (
    <SettingsCard>
      <InfoRow
        title="Download source"
        value={
          <SettingsSelect
            label="Download source"
            value={source ?? ''}
            disabled={downloading || sources.length < 2}
            menuHeight={spaces(80)}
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
              ? 'Choose another source above. The files and required components of a source are checked before a download is offered.'
              : quantizations.busy
                ? 'Checking for separately published quantizations…'
                : 'No recognized layout or declared quantization is available through the current runtime adapters.'
          }
          value={null}
        />
      )}
      {selected?.role === 'adapter' && (
        <InfoRow title="Compatible with" value={fitsWords(selected.fits, models)} />
      )}
      {selected && (
        <div className="hs-model-download">
          <div className="hs-model-download-controls">
            <SettingsSelect
              label="Download variant"
              disabled={downloading}
              value={variant}
              menuHeight={spaces(80)}
              options={downloadListing!.candidates.map((candidate) => ({
                value: candidate.path,
                label: [
                  isAuxiliaryRole(candidate.role) ? roleLabel(candidate.role) : null,
                  formatLabel(candidate.format),
                  candidate.quantization,
                  sizeWords(candidate.sizeBytes),
                ]
                  .filter(Boolean)
                  .join(', '),
                sub: candidate.path,
                trailing: !isAuxiliaryRole(candidate.role) && (
                  <ModelFit
                    {...fitAssets(candidate, projector, companions)}
                    role={candidate.role}
                    computer={host.computer}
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
                (needsProjector && !selectedProjector?.verifiable) ||
                !!missingCompanion
              }
              tip={missingCompanion && missingTip(missingCompanion)}
              onClick={() => {
                setDownloading(true);
                void post<InstallPlan>('/local/plans/prepare', {
                  hf: {
                    repo: downloadListing!.repo,
                    file: selected.path,
                    ...(selectedProjector ? { projector: selectedProjector.path } : {}),
                    companions: [...selected.requires, ...selected.offers]
                      .filter((need) => companions[need.role])
                      .map((need) => ({
                        role: need.role,
                        repo: companions[need.role]!.repo,
                        file: companions[need.role]!.path,
                        ...(companions[need.role]!.installed && {
                          installed: companions[need.role]!.installed,
                        }),
                      })),
                  },
                })
                  .then((prepared) => {
                    if (prepared.install || prepared.select) setReview(prepared);
                    else return approve(prepared);
                  })
                  .catch((error: Error) => onDownloadFailure(error.message))
                  .finally(() => setDownloading(false));
              }}
            >
              {downloading
                ? 'Preparing…'
                : installed
                  ? 'Installed'
                  : queued
                    ? stateLabel(model)
                    : incomplete
                      ? model?.reason
                        ? 'Retry download'
                        : 'Resume download'
                      : runtimeMissing
                        ? 'Install runtime and download'
                        : 'Download'}
            </SettingsButton>
          </div>
          {needsProjector && (
            <div className="hs-model-download-controls">
              <SettingsSelect
                label="Vision projector"
                disabled={downloading}
                value={projector}
                menuHeight={spaces(70)}
                options={[
                  { value: '', label: 'Choose a vision projector…' },
                  ...selected.projectorOptions.map((option) => ({
                    value: option.path,
                    label: fileName(option.path),
                    ...fileEntry(option),
                    trailing: (
                      <ModelFit
                        bytes={selected.sizeBytes + option.sizeBytes}
                        projectorBytes={option.sizeBytes}
                        role={selected.role}
                        computer={host.computer}
                        acceleratorRequired={selected.engine === 'diffusers'}
                        variant="icon"
                      />
                    ),
                  })),
                ]}
                onPick={setProjector}
              />
            </div>
          )}
          {[
            ...(missingCompanion ? [missingCompanion] : []),
            ...[...selected.requires, ...selected.offers].filter(
              (need) => need !== missingCompanion,
            ),
          ]
            .filter((need) => need.role !== 'llm_vision' || !companions.llm?.containsVision)
            .map((need) => (
              <CompanionPicker
                key={`${selected.path}:${need.role}`}
                role={need.role}
                label={need.label}
                options={need.options}
                optional={selected.offers.includes(need)}
                fallback={defaultCompanion(need.options)}
                chosen={companions[need.role]}
                disabled={downloading}
                onPick={(chosen) =>
                  setCompanions((current) => {
                    const next = { ...current };
                    if (chosen) next[need.role] = chosen;
                    else delete next[need.role];
                    if (need.role === 'llm') {
                      if (chosen?.containsVision) delete next.llm_vision;
                      else {
                        const vision = selected.offers.find((offer) => offer.role === 'llm_vision');
                        const companion = vision && defaultCompanion(vision.options);
                        if (companion) next.llm_vision = companion;
                      }
                    }
                    return next;
                  })
                }
              />
            ))}
          {!isAuxiliaryRole(selected.role) && (
            <ModelFit
              {...fitAssets(selected, projector, companions)}
              role={selected.role}
              computer={host.computer}
              acceleratorRequired={selected.engine === 'diffusers'}
            />
          )}
          <ModelDetails
            variant="compact"
            facts={[
              { label: 'Use', values: [roleLabel(model?.role ?? selected.role)] },
              { label: 'Runtime', values: [runtimeName(selected.engine)] },
            ]}
            secondary={componentFacts([
              ...selected.components,
              ...[...selected.requires, ...selected.offers]
                .filter((need) => companions[need.role])
                .map((need) => ({ label: need.label, path: companions[need.role]!.path })),
              ...(selectedProjector
                ? [{ label: 'Vision projector', path: selectedProjector.path }]
                : []),
            ])}
          />
          {[
            selectedProjector
              ? `${sizeWords(selected.sizeBytes + selectedProjector.sizeBytes)} with projector`
              : needsProjector
                ? 'Choose a compatible vision projector to download'
                : selected.projector
                  ? 'Includes vision projector'
                  : null,
            isDraftRole(selected.role)
              ? 'Auxiliary weights for a compatible model’s speculative decoding'
              : null,
            queued ? 'View progress in My models' : null,
            plan?.state === 'installing' && plan.install
              ? `Installing ${runtimeName(plan.runtime.engine)} ${plan.runtime.build} beside the download.`
              : null,
            selected.reason ??
              (!selected.verifiable ? 'No verifiable download is published' : null),
            ...selected.requires
              .filter((need) => need.options.length === 0 && !companions[need.role])
              .map(unfoundWords),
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
          {!installed && plan?.state === 'failed' && (
            <div className="hs-model-download-controls">
              <p className="hs-model-error" role="alert">
                {plan.reason}
              </p>
              <SettingsButton disabled={downloading} onClick={() => void approve(plan)}>
                Retry
              </SettingsButton>
            </div>
          )}
        </div>
      )}
      {review && (
        <InstallReview
          plan={review}
          host={host}
          onClose={() => setReview(null)}
          onApproved={onChanged}
        />
      )}
    </SettingsCard>
  );
}
