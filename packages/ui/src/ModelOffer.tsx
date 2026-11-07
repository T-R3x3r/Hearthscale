import { useState } from 'react';
import type { CatalogModel, ModelCatalog } from '@hearthscale/contract';
import { Button } from './Button.js';
import { ModelAvatar } from './ModelAvatar.js';
import { SettingsCard, ToggleRow } from './settings.js';
import { percentWords, sizeWords } from './chat/tool-words.js';

/** One model of a first install's offer. */
export interface ModelOfferRow {
  model: CatalogModel;
  /** The offer ticks it. */
  ticked: boolean;
}

const HELD = new Set<CatalogModel['state']>(['present', 'loading', 'resident']);

/** The rows of a first install's offer, a model that fills two roles once. */
export function modelOfferRows(
  catalog: Pick<ModelCatalog, 'models' | 'recommendations'>,
): ModelOfferRow[] {
  const rows: ModelOfferRow[] = [];
  for (const offer of catalog.recommendations?.firstInstall ?? []) {
    const model = catalog.models.find((row) => row.id === offer.id);
    if (model && !rows.some((row) => row.model.id === model.id)) {
      rows.push({ model, ticked: offer.ticked });
    }
  }
  return rows;
}

/** Whether a person may still answer an offer: nothing of it is on the way. */
export const modelOfferOpen = (rows: ModelOfferRow[]): boolean =>
  rows.some(({ model }) => !HELD.has(model.state)) &&
  !rows.some(({ model }) => model.state === 'downloading');

/** A licence that limits commercial use, as an offer's row names it. */
const limitingLicense = (model: CatalogModel): string | undefined =>
  model.license && !model.license.commercial ? model.license.name : undefined;

/**
 * The models a first install offers this computer, each with its size and a
 * licence that limits commercial use. A press downloads the ones ticked. While a
 * download runs, the rows show how far it has come.
 * @category Models
 */
export function ModelOffer({
  rows,
  onDownload,
  onSkip,
}: {
  rows: ModelOfferRow[];
  onDownload: (ids: string[]) => void;
  onSkip?: () => void;
}) {
  const [chosen, setChosen] = useState(
    () => new Set(rows.filter(({ ticked }) => ticked).map(({ model }) => model.id)),
  );
  const open = modelOfferOpen(rows);
  const flip = (id: string) =>
    setChosen((held) => {
      const next = new Set(held);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const wanted = rows.filter(({ model }) => chosen.has(model.id) && !HELD.has(model.state));
  return (
    <>
      <SettingsCard>
        {rows.map(({ model }) => {
          const license = limitingLicense(model);
          const received = model.progress?.totalBytes
            ? model.progress.receivedBytes / model.progress.totalBytes
            : 0;
          return (
            <ToggleRow
              key={model.id}
              mark={<ModelAvatar identity={model.identity} size={24} />}
              title={model.label}
              {...(license && { help: `${license} limits commercial use` })}
              on={HELD.has(model.state) || chosen.has(model.id)}
              {...(open && !HELD.has(model.state) && { onFlip: () => flip(model.id) })}
              actions={
                <>
                  {license && <span>{license}</span>}
                  <span>
                    {model.state === 'downloading'
                      ? `Downloading, ${percentWords(received)}`
                      : HELD.has(model.state)
                        ? 'On this computer'
                        : sizeWords(model.sizeBytes)}
                  </span>
                </>
              }
            />
          );
        })}
      </SettingsCard>
      {open && (
        <div className="hs-model-offer-actions">
          {onSkip && <Button onClick={onSkip}>Not now</Button>}
          <Button
            variant="primary"
            disabled={wanted.length === 0}
            onClick={() => onDownload(wanted.map(({ model }) => model.id))}
          >
            Download
          </Button>
        </div>
      )}
    </>
  );
}
