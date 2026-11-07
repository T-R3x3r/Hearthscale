import { useState } from 'react';
import {
  SettingsButton,
  GearGlyph,
  IconButton,
  InfoRow,
  Mono,
  ModelAvatar,
  ModelLibraryRow,
  ModelCapabilities,
  ModelMemory,
  ModelOffer,
  Modal,
  Notice,
  SettingsCard,
  SettingsSearch,
  SettingsSection,
  SettingsSelect,
  TrashGlyph,
  modelOfferRows,
  percentWords,
  sizeWords,
} from '@hearthscale/ui';
import {
  isAuxiliaryRole,
  isDraftRole,
  runtimeName,
  type CatalogModel,
  type InstallPlan,
  type ModelRecommendations,
  type ModelsFolder,
} from '@hearthscale/contract';
import { del, patch, post } from '../daemon.ts';
import { host as windowHost } from '../host.ts';
import { ModelImport } from '../ModelImport.tsx';
import { PlanInbox } from '../PlanInbox.tsx';
import {
  fitsWords,
  formatLabel,
  isTextRole,
  roleLabel,
  stateLabel,
  type RuntimeUpdate,
} from '../types.ts';

export function ModelsPage({
  models,
  recommendations,
  plans,
  updates,
  installedIds,
  pendingIds,
  importIds,
  linkedIds,
  visionModel,
  folder,
  onModelSettings,
  onRuntime,
  onChanged,
}: {
  models: CatalogModel[];
  /** What Hearthscale's api recommends for this computer. */
  recommendations: ModelRecommendations | undefined;
  plans: InstallPlan[];
  /** Each runtime family's newer build, by family. */
  updates: Record<string, RuntimeUpdate>;
  installedIds: string[];
  pendingIds: string[];
  importIds: string[];
  linkedIds: string[];
  visionModel: string | null;
  folder: ModelsFolder;
  onModelSettings: (id: string) => void;
  /** Opens the Runtime page, where a family's builds are chosen and added. */
  onRuntime: () => void;
  onChanged: () => void;
}) {
  const [importing, setImporting] = useState(false);
  const [remove, setRemove] = useState<CatalogModel | null>(null);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState('all');
  const [pending, setPending] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<{ id: string; message: string } | null>(null);
  const offer = modelOfferRows({ models, recommendations });
  const unseen = Object.entries(updates)
    .filter(([, update]) => update.unseen)
    .map(([kind, update]) => `${runtimeName(kind)} ${update.build}`);
  const installed = new Set(installedIds);
  const incomplete = new Set(pendingIds);
  const imports = new Set(importIds);
  const linked = new Set(linkedIds);
  const visionModels = models.filter(
    (model) =>
      model.capabilities.vision && (model.state === 'present' || model.state === 'resident'),
  );
  const visionRow = models.find((model) => model.id === visionModel);
  const library = models.filter(
    (model) =>
      installed.has(model.id) ||
      linked.has(model.id) ||
      incomplete.has(model.id) ||
      model.state === 'downloading' ||
      (!!model.reason && model.state === 'absent'),
  );
  const visible = library
    .filter(
      (model) =>
        (kind === 'all' || (kind === 'draft' ? isDraftRole(model.role) : model.role === kind)) &&
        `${model.label} ${model.id}`.toLowerCase().includes(query.toLowerCase()),
    )
    .sort((a, b) => Number(b.state === 'downloading') - Number(a.state === 'downloading'));
  const run = async (id: string, action: () => Promise<unknown>) => {
    setPending(id);
    setRefusal(null);
    try {
      await action();
      setRemove(null);
      onChanged();
    } catch (error) {
      setRefusal({ id, message: error instanceof Error ? error.message : String(error) });
    } finally {
      setPending(null);
    }
  };

  const quiet = !plans.some((plan) => plan.state === 'awaiting_approval') && unseen.length === 0;
  const offering = library.length === 0 && offer.length > 0;

  return (
    <>
      <PlanInbox plans={plans} onChanged={onChanged} />
      {unseen.length > 0 && (
        <Notice>
          {`Newer runtime builds are available: ${unseen.join(', ')}.`}
          <button type="button" className="hs-link" onClick={onRuntime}>
            Open Runtime
          </button>
        </Notice>
      )}
      {offering && (
        <>
          <SettingsSection first={quiet}>Recommended for this device</SettingsSection>
          <ModelOffer
            rows={offer}
            onDownload={(ids) =>
              void run(ids[0]!, () =>
                Promise.all(ids.map((id) => post('/local/models/pull', { catalogue: id }))),
              )
            }
          />
        </>
      )}
      <SettingsSection
        first={quiet && !offering}
        action={
          windowHost().remote === null && (
            <SettingsButton onClick={() => setImporting(true)}>Import model</SettingsButton>
          )
        }
      >
        My models
      </SettingsSection>
      {library.length > 0 && (
        <div className="hs-model-library-toolbar">
          <SettingsSearch value={query} placeholder="Search your models" onChange={setQuery} />
          <SettingsSelect
            label="Model type"
            value={kind}
            onPick={setKind}
            options={[
              { value: 'all', label: 'All models' },
              ...[
                ...new Set(
                  library.map((model) => (isDraftRole(model.role) ? 'draft' : model.role)),
                ),
              ].map((role) => ({
                value: role,
                label: role === 'draft' ? 'Draft weights' : roleLabel(role),
              })),
            ]}
          />
        </div>
      )}
      <SettingsCard>
        {visible.length === 0 && (
          <p className="hs-settings-note">
            {library.length > 0
              ? 'No models match this search.'
              : recommendations?.problem && offer.length === 0
                ? recommendations.problem
                : windowHost().remote === null
                  ? 'Your models appear here. Find one in Explore or import a local GGUF file.'
                  : 'Your models appear here. Find one in Explore.'}
          </p>
        )}
        {visible.map((model) => (
          <ModelLibraryRow
            key={model.id}
            name={model.label}
            mark={<ModelAvatar identity={model.identity} size={24} />}
            facts={
              <>
                <span>{roleLabel(model.role)}</span>
                <span>{model.quantization || formatLabel(model.format)}</span>
                {model.sizeBytes > 0 && <span>{sizeWords(model.sizeBytes)}</span>}
                {model.role === 'adapter' && model.state === 'present' && (
                  <span>Compatible with {fitsWords(model.fits, models)}</span>
                )}
                <ModelCapabilities capabilities={model.capabilities} />
                {model.memory && <ModelMemory plan={model.memory} />}
              </>
            }
            status={
              model.state === 'present'
                ? model.unused
                  ? 'Unused'
                  : undefined
                : model.state === 'absent' && incomplete.has(model.id)
                  ? model.reason
                    ? imports.has(model.id)
                      ? 'Import interrupted'
                      : 'Download interrupted'
                    : 'Paused'
                  : stateLabel(model, imports.has(model.id) ? 'import' : 'download')
            }
            {...(refusal?.id === model.id
              ? { error: refusal.message }
              : model.reason
                ? { error: model.reason }
                : {})}
            actions={
              <>
                {installed.has(model.id) && (
                  <IconButton
                    className="hs-model-hover-action"
                    aria-label={`${isAuxiliaryRole(model.role) ? 'Info' : 'Settings'} for ${model.label}`}
                    size="sm"
                    onClick={() => onModelSettings(model.id)}
                  >
                    <GearGlyph size={15} />
                  </IconButton>
                )}
                {(installed.has(model.id) ||
                  linked.has(model.id) ||
                  (incomplete.has(model.id) && model.state !== 'downloading')) && (
                  <IconButton
                    className="hs-model-hover-action"
                    aria-label={`Delete ${model.label}`}
                    size="sm"
                    disabled={pending !== null}
                    onClick={() => setRemove(model)}
                  >
                    <TrashGlyph size={15} />
                  </IconButton>
                )}
                {(model.state === 'present' || model.state === 'failed') &&
                  isTextRole(model.role) &&
                  !isAuxiliaryRole(model.role) && (
                    <SettingsButton
                      disabled={pending !== null}
                      onClick={() =>
                        void run(model.id, () => post('/local/models/load', { id: model.id }))
                      }
                    >
                      {pending === model.id
                        ? 'Loading…'
                        : model.state === 'failed'
                          ? 'Retry load'
                          : 'Load'}
                    </SettingsButton>
                  )}
                {model.state === 'unavailable' && installed.has(model.id) && (
                  <SettingsButton disabled={pending !== null} onClick={onRuntime}>
                    Choose a build
                  </SettingsButton>
                )}
                {model.newerBytes !== undefined &&
                  (model.state === 'present' || model.state === 'failed') && (
                    <SettingsButton
                      disabled={pending !== null}
                      tip={`${sizeWords(model.newerBytes)} will be downloaded.`}
                      onClick={() =>
                        void run(model.id, () =>
                          post('/local/models/pull', { catalogue: model.id, update: true }),
                        )
                      }
                    >
                      Update
                    </SettingsButton>
                  )}
                {model.state === 'resident' && (
                  <SettingsButton
                    disabled={pending !== null}
                    onClick={() =>
                      void run(model.id, () => post('/local/models/unload', { id: model.id }))
                    }
                  >
                    {pending === model.id ? 'Unloading…' : 'Unload'}
                  </SettingsButton>
                )}
                {model.state === 'absent' && (
                  <SettingsButton
                    disabled={pending !== null}
                    onClick={() =>
                      void run(model.id, () => post('/local/models/pull', { catalogue: model.id }))
                    }
                  >
                    {imports.has(model.id)
                      ? model.reason
                        ? 'Retry import'
                        : 'Resume import'
                      : model.reason
                        ? 'Retry download'
                        : 'Resume download'}
                  </SettingsButton>
                )}
                {model.state === 'downloading' && (
                  <SettingsButton
                    disabled={pending !== null}
                    onClick={() =>
                      void run(model.id, () => post('/local/models/cancel', { id: model.id }))
                    }
                  >
                    Cancel
                  </SettingsButton>
                )}
              </>
            }
          />
        ))}
      </SettingsCard>
      {(visionModels.length > 0 || visionModel !== null) && (
        <>
          <SettingsSection>Image understanding</SettingsSection>
          <SettingsCard>
            <InfoRow
              title="Describe images for text models"
              sub="Use a vision model when the selected chat model cannot see images."
              value={
                <SettingsSelect
                  label="Image description model"
                  value={visionModel ?? ''}
                  disabled={pending !== null}
                  options={[
                    { value: '', label: 'Automatic' },
                    ...visionModels.map((model) => ({ value: model.id, label: model.label })),
                    ...(visionModel && !visionModels.some((model) => model.id === visionModel)
                      ? [
                          {
                            value: visionModel,
                            label: visionRow ? visionRow.label : 'Unavailable model',
                            disabled: true,
                          },
                        ]
                      : []),
                  ]}
                  onPick={(id) =>
                    void run('vision-model', () =>
                      patch('/local/settings', { visionModel: id || null }),
                    )
                  }
                />
              }
            />
            {refusal?.id === 'vision-model' && (
              <p className="hs-settings-note hs-model-error" role="alert">
                {refusal.message}
              </p>
            )}
          </SettingsCard>
        </>
      )}
      <FolderCard folder={folder} onChanged={onChanged} />
      {importing && (
        <ModelImport
          onClose={() => setImporting(false)}
          onImported={() => {
            setQuery('');
            setKind('all');
            onChanged();
          }}
        />
      )}

      {remove && (
        <Modal
          title={`Delete ${remove.label}?`}
          onClose={() => {
            if (!pending) setRemove(null);
          }}
        >
          <p className="hs-settings-note">
            {linked.has(remove.id)
              ? "This removes the model from your library. The Server never changes or deletes the other app's file."
              : imports.has(remove.id)
                ? 'This removes the imported copies from your library. Your original files stay unchanged and can be imported again.'
                : 'This removes the downloaded files from this device. You can download the model again from Explore.'}
          </p>
          {refusal?.id === remove.id && (
            <p className="hs-settings-note hs-model-error" role="alert">
              {refusal.message}
            </p>
          )}
          <div className="hs-model-settings-footer">
            <SettingsButton disabled={pending !== null} onClick={() => setRemove(null)}>
              Cancel
            </SettingsButton>
            <SettingsButton
              disabled={pending !== null}
              onClick={() => void run(remove.id, () => del(`/local/models/${remove.id}`))}
            >
              {pending ? 'Deleting…' : 'Delete model'}
            </SettingsButton>
          </div>
        </Modal>
      )}
    </>
  );
}

/** Where the models live, and the move to another folder: Change picks a
 *  folder in the system's dialog and the Server moves every model there. */
function FolderCard({ folder, onChanged }: { folder: ModelsFolder; onChanged: () => void }) {
  const [choosing, setChoosing] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const change = async () => {
    setChoosing(true);
    setRefusal(null);
    try {
      const path = await windowHost().pickModelsFolder();
      if (path) {
        await post('/local/models/folder', { path });
        onChanged();
      }
    } catch (error) {
      setRefusal(error instanceof Error ? error.message : String(error));
    } finally {
      setChoosing(false);
    }
  };
  const moving = folder.moving;
  const problem = refusal ?? folder.error;
  return (
    <>
      <SettingsSection>Models folder</SettingsSection>
      <SettingsCard>
        <InfoRow
          title={<Mono>{folder.path}</Mono>}
          help="Downloads and imports go here. Change moves every model to the folder you choose; nothing loads, runs or downloads until the move ends."
          value={
            windowHost().remote === null && (
              <SettingsButton
                label={choosing ? 'Choosing…' : 'Change'}
                disabled={choosing || moving !== null}
                onClick={() => void change()}
              />
            )
          }
        />
        {moving && (
          <InfoRow
            title={
              <>
                Moving to <Mono>{moving.to}</Mono>
              </>
            }
            value={
              <span className="hs-model-runtime-progress" role="status">
                <progress value={moving.movedBytes} max={Math.max(1, moving.totalBytes)} />
                {percentWords(moving.movedBytes / Math.max(1, moving.totalBytes))}
              </span>
            }
          />
        )}
        {problem && (
          <p className="hs-settings-note hs-model-error" role="alert">
            {problem}
          </p>
        )}
      </SettingsCard>
    </>
  );
}
