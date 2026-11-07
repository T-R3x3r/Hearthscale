/**
 * The rows of an app's Models card: one kind's model in its picker, and where a
 * model on this computer runs. Its picker holds the downloads and the asks of a
 * paired Server, for every kind.
 */
import { useEffect, useState, type ReactNode } from 'react';
import type {
  AppRecord,
  DiscoverTask,
  HubRepository,
  ModelCard,
  ModelKind,
  ModelSettingsDocument,
  ProviderSummary,
} from '@hearthscale/contract';
import {
  InfoRow,
  ModelHardwareRows,
  ModelPicker,
  SettingControls,
  SettingsNote,
  modelKindWords,
  type ModelPickerKind,
} from '@hearthscale/ui';
import { client } from '../../platform.ts';
import { problemWords } from '../words.ts';

/** A model an app recommends, with the word that shows beside it. */
export interface RecommendedModel {
  repo: string;
  word: string;
}

/** What an app recommends among a search's models, the one it recommends most
 *  first; nothing where its manifest names no tool for the kind, or where the app
 *  runs no code. */
export async function recommendedBy(
  app: AppRecord,
  kind: ModelKind,
  languages: string[],
  rows: HubRepository[],
): Promise<RecommendedModel[]> {
  const stopped = app.state !== 'enabled' || !app.available;
  if (stopped || !app.manifest.models?.[kind]?.recommend) return [];
  const answer = await client.apps.recommendedModels(app.id, kind, {
    languages,
    models: rows.map(({ repo, speech }) => ({ repo, speech })),
  });
  return (answer.structured as { recommended?: RecommendedModel[] } | undefined)?.recommended ?? [];
}

export interface ModelRowProps {
  entry: ModelPickerKind;
  /** Why no model can run, where none can. */
  reason: string | undefined;
  providers: ProviderSummary[];
  downloads: Record<string, number>;
  asked: string[];
  onPick: (card: string) => void;
  onDefault: (() => void) | undefined;
  onDownload: (card: string) => void;
}

export function ModelRow({
  entry,
  reason,
  providers,
  downloads,
  asked,
  onPick,
  onDefault,
  onDownload,
  title = modelKindWords(entry.kind),
  action,
  onExplore = (task) => window.hearthscale.showServer({ explore: task }),
}: ModelRowProps & {
  title?: string;
  action?: ReactNode;
  onExplore?: (task: DiscoverTask) => void;
}) {
  return (
    <InfoRow
      id={`model-${entry.kind}`}
      title={title}
      {...(reason && { sub: reason })}
      value={
        <SettingControls>
          {action}
          <ModelPicker
            kinds={[entry]}
            providers={providers}
            downloads={downloads}
            asked={asked}
            onPick={(_kind, picked) => onPick(picked)}
            {...(onDefault && { onDefault })}
            onDownload={onDownload}
            onExplore={onExplore}
          />
        </SettingControls>
      }
    />
  );
}

/** Where a model on this computer runs and how long it stays loaded, where its
 *  Server lets a person choose. */
export function ModelHardware({ card }: { card: ModelCard }) {
  const model = card.id.slice(card.provider.length + 1);
  const [document, setDocument] = useState<ModelSettingsDocument | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    void client.models.deviceSettings(model).then(setDocument, () => setDocument(null));
  }, [model]);
  if (!document?.hardware || document.unavailableSettings['audio.hardware']) return null;
  const change = (field: 'hardware' | 'unloadSeconds', value: string | number | undefined) => {
    const { [field]: _old, ...rest } = document.overrides.audio ?? {};
    setNotice(null);
    void client.models
      .setDeviceSettings(model, {
        ...document.overrides,
        audio: { ...rest, ...(value !== undefined && { [field]: value }) },
      })
      .then(setDocument, (e: unknown) => setNotice(problemWords(e)));
  };
  return (
    <>
      <ModelHardwareRows
        hardware={document.overrides.audio?.hardware}
        unloadSeconds={document.overrides.audio?.unloadSeconds}
        devices={document.hardware}
        onHardware={(value) => change('hardware', value)}
        onUnload={(value) => change('unloadSeconds', value)}
      />
      {notice && <SettingsNote tone="bad">{notice}</SettingsNote>}
    </>
  );
}
