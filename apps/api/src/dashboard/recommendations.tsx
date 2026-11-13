import { asc } from 'drizzle-orm';
import { modelOffer, modelPart } from '@hearthscale/db';
import {
  Bento,
  BentoTile,
  Button,
  DashboardActions,
  DashboardSaid,
  Figures,
  type DashboardAction,
} from '@hearthscale/ui/server';
import { getDb } from '../db/client.js';
import { newerFirstData, partKey, readRanking, readRefresh } from '../models/store.js';
import type { Said } from './marketplace.js';
import { count, Table, type Page } from './parts.js';
import { Unread } from './read.js';

/** The memory of a row or a file, in GB, as a person reads it. */
const gigabytes = (mib: number): string => `${(mib / 1024).toFixed(0)} GB`;

const sizeOf = (bytes: number): string => `${(bytes / 1e9).toFixed(1)} GB`;

/** What an admin may change on a row, and taking the first data's row where
 *  that is newer. */
function actionsOf(
  row: { id: string; pin: number | null; hidden: boolean; origin: string },
  newer: boolean,
) {
  const at = (verb: string) => `/recommended-models/${encodeURIComponent(row.id)}/${verb}`;
  const actions: DashboardAction[] = [
    row.pin === null
      ? { label: 'Pin first', action: at('pin') }
      : { label: 'Unpin', action: at('unpin') },
    row.hidden ? { label: 'Show', action: at('show') } : { label: 'Hide', action: at('hide') },
    { label: 'Licence', action: at('licence') },
  ];
  if (row.origin === 'data') actions.push({ label: 'Delete', action: at('delete') });
  if (newer) actions.push({ label: 'Take first data', action: at('first-data') });
  return actions;
}

/**
 * The models a Server may be offered, kind by kind in the order the ranking
 * reads them, and what an admin changes there: a pin, a row hidden, a floor of
 * graphics memory, a licence, the speed floor and a row added by hand. Below them,
 * the usual parts of each model family. A row, a part or the ranking an admin
 * changed shows where the first data holds a newer version of it.
 */
export async function recommendedModels(said?: Said): Promise<Page> {
  const db = getDb();
  if (!db) throw new Unread(503, 'The api has no database, so it has no models to show.');
  const [rows, ranking, refresh, parts, newer] = await Promise.all([
    db.select().from(modelOffer).orderBy(asc(modelOffer.kind), asc(modelOffer.id)),
    readRanking(),
    readRefresh(),
    db
      .select()
      .from(modelPart)
      .orderBy(asc(modelPart.family), asc(modelPart.role), asc(modelPart.rank)),
    newerFirstData(),
  ]);
  const kinds = [...new Set(rows.map((row) => row.kind))];
  const ordered = (kind: string) =>
    rows
      .filter((row) => row.kind === kind)
      .sort(
        (a, b) =>
          (a.pin ?? Infinity) - (b.pin ?? Infinity) ||
          (b.quality ?? -1) - (a.quality ?? -1) ||
          (b.released ?? '').localeCompare(a.released ?? ''),
      );
  return {
    title: 'Recommended models',
    body: (
      <>
        {said && <DashboardSaid ok={said.ok}>{said.words}</DashboardSaid>}
        {refresh?.failure && <DashboardSaid ok={false}>{refresh.failure}</DashboardSaid>}
        <Bento>
          <Figures
            figures={[
              { label: 'Models', value: count(rows.length) },
              { label: 'Hidden', value: count(rows.filter((row) => row.hidden).length) },
              { label: 'Listed by canirun.ai', value: count(refresh?.read ?? 0) },
              { label: 'Files read', value: count(refresh?.resolved ?? 0) },
              {
                label: 'Last refresh',
                value: refresh ? refresh.at.slice(0, 16).replace('T', ' ') : 'None',
              },
            ]}
          />
          <BentoTile title="Ranking">
            <div className="hs-dashboard-form">
              <form
                method="post"
                action="/recommended-models/floor"
                className="hs-dashboard-setting"
              >
                <label className="hs-dashboard-field">
                  Speed floor, tokens a second
                  <input
                    className="hs-input"
                    data-variant="number"
                    name="floor"
                    type="number"
                    min="0"
                    step="0.5"
                    defaultValue={ranking.floorTokensPerSecond}
                  />
                </label>
                <Button type="submit">Set</Button>
              </form>
              <form
                method="post"
                action="/recommended-models/context"
                className="hs-dashboard-setting"
              >
                <label
                  className="hs-dashboard-field"
                  title="The first turn of the shell's default app, as measured on a real run. Each Server checks its recommended chat models at this context, or at more where the platform asked more of it, and offers only those its own memory plan holds. Raise it when that turn grows."
                >
                  Context a chat model must hold, tokens
                  <input
                    className="hs-input"
                    data-variant="number"
                    name="context"
                    type="number"
                    min="1"
                    step="1"
                    defaultValue={ranking.contextTokens}
                  />
                </label>
                <Button type="submit">Set</Button>
              </form>
              {newer.ranking && (
                <form
                  method="post"
                  action="/recommended-models/ranking/first-data"
                  className="hs-dashboard-setting"
                >
                  <Button type="submit" title="The first data holds a newer ranking.">
                    Take first data
                  </Button>
                </form>
              )}
              <form
                method="post"
                action="/recommended-models/refresh"
                className="hs-dashboard-setting"
                data-end="true"
              >
                <Button type="submit">Refresh now</Button>
              </form>
            </div>
          </BentoTile>
          {kinds.map((kind) => (
            <Table
              key={kind}
              title={kind}
              label={`The ${kind} models in the order the ranking reads them`}
              columns={[
                { label: 'Model' },
                { label: 'Files' },
                { label: 'Quality', numeric: true },
                { label: 'Released' },
                { label: 'Licence' },
                { label: 'Least graphics memory' },
                { label: 'State' },
                { label: 'Actions' },
              ]}
              rows={ordered(kind).map((row) => ({
                key: row.id,
                cells: [
                  <span className="hs-dashboard-listing" id={`model-${row.id}`}>
                    <span className="hs-dashboard-listing-name">
                      {row.base.name}
                      <small>
                        {row.id}
                        {row.recipe ? `, from ${row.recipe.repo}` : ''}
                      </small>
                    </span>
                  </span>,
                  row.variants.length > 0
                    ? row.variants
                        .map(
                          (variant) =>
                            `${variant.quantization} ${sizeOf(
                              variant.files.reduce((sum, file) => sum + file.sizeBytes, 0),
                            )}`,
                        )
                        .join(', ')
                    : 'None read yet',
                  row.quality ?? 'None',
                  row.released ?? 'None',
                  row.licenseName
                    ? `${row.licenseName}${row.licenseCommercial ? '' : ', limits commercial use'}`
                    : 'None',
                  <form
                    method="post"
                    action={`/recommended-models/${encodeURIComponent(row.id)}/graphics`}
                    className="hs-dashboard-inline"
                  >
                    <input
                      className="hs-input hs-dashboard-short"
                      data-variant="text"
                      name="mib"
                      inputMode="numeric"
                      size={6}
                      aria-label={`The graphics memory ${row.base.name} needs, in MiB`}
                      defaultValue={row.graphicsFloorMib ?? ''}
                      title={
                        row.graphicsFloorMib === null ? 'No floor' : gigabytes(row.graphicsFloorMib)
                      }
                    />
                    <Button type="submit">Set</Button>
                  </form>,
                  [
                    row.pin !== null ? `Pinned ${row.pin}` : '',
                    row.hidden ? 'Hidden' : '',
                    newer.rows.has(row.id) ? 'Newer in the first data' : '',
                    row.problem ?? '',
                  ]
                    .filter(Boolean)
                    .join(', ') || 'Listed',
                  <DashboardActions actions={actionsOf(row, newer.rows.has(row.id))} />,
                ],
              }))}
              empty="No model"
            />
          ))}
          <BentoTile title="Add a model">
            <form method="post" action="/recommended-models/add" className="hs-dashboard-form">
              <label className="hs-dashboard-field">
                Kind
                <input
                  className="hs-input"
                  data-variant="text"
                  name="kind"
                  required
                  defaultValue="chat"
                />
              </label>
              <label className="hs-dashboard-field">
                Runtime
                <input
                  className="hs-input"
                  data-variant="text"
                  name="runtime"
                  defaultValue="llama.cpp"
                />
              </label>
              <label className="hs-dashboard-field">
                Name <input className="hs-input" data-variant="text" name="name" required />
              </label>
              <label className="hs-dashboard-field">
                Hugging Face repository
                <input
                  className="hs-input"
                  data-variant="text"
                  name="repo"
                  required
                  placeholder="owner/name"
                />
              </label>
              <label className="hs-dashboard-field">
                Quantizations
                <input
                  className="hs-input"
                  data-variant="text"
                  name="quants"
                  placeholder="Q4_K_M, Q5_K_M"
                />
              </label>
              <label className="hs-dashboard-field">
                Projector file <input className="hs-input" data-variant="text" name="projector" />
              </label>
              <label className="hs-dashboard-field">
                Billions of parameters
                <input
                  className="hs-input"
                  data-variant="number"
                  name="params"
                  type="number"
                  min="0"
                  step="0.1"
                />
              </label>
              <label className="hs-dashboard-field">
                Licence <input className="hs-input" data-variant="text" name="licence" />
              </label>
              <label className="hs-dashboard-check">
                <input name="limited" type="checkbox" /> Limits commercial use
              </label>
              <Button type="submit">Add</Button>
            </form>
          </BentoTile>
          <Table
            title="Usual parts"
            label="The files each model family usually loads, in the order a Server offers them"
            columns={[
              { label: 'Family' },
              { label: 'Role' },
              { label: 'File' },
              { label: 'Size', numeric: true },
              { label: 'Revision' },
              { label: 'Licence' },
              { label: 'Actions' },
            ]}
            rows={parts.map((part) => ({
              key: String(part.id),
              cells: [
                part.family,
                part.role,
                <span className="hs-dashboard-listing">
                  <span className="hs-dashboard-listing-name">
                    {part.path}
                    <small>{part.repo}</small>
                  </span>
                </span>,
                sizeOf(part.sizeBytes),
                part.revision.slice(0, 8),
                part.licenseName
                  ? `${part.licenseName}${part.licenseCommercial ? '' : ', limits commercial use'}`
                  : 'None stated',
                <DashboardActions
                  actions={[
                    { label: 'Up', action: `/recommended-models/parts/${part.id}/up` },
                    { label: 'Licence', action: `/recommended-models/parts/${part.id}/licence` },
                    { label: 'Delete', action: `/recommended-models/parts/${part.id}/delete` },
                    ...(newer.parts.has(partKey(part))
                      ? [
                          {
                            label: 'Take first data',
                            action: `/recommended-models/parts/${part.id}/first-data`,
                          },
                        ]
                      : []),
                  ]}
                />,
              ],
            }))}
            empty="No part"
          />
          <BentoTile title="Add a usual part">
            <form
              method="post"
              action="/recommended-models/parts/add"
              className="hs-dashboard-form"
            >
              <label className="hs-dashboard-field">
                Family <input className="hs-input" data-variant="text" name="family" required />
              </label>
              <label className="hs-dashboard-field">
                Role <input className="hs-input" data-variant="text" name="role" required />
              </label>
              <label className="hs-dashboard-field">
                Hugging Face repository
                <input
                  className="hs-input"
                  data-variant="text"
                  name="repo"
                  required
                  placeholder="owner/name"
                />
              </label>
              <label className="hs-dashboard-field">
                File <input className="hs-input" data-variant="text" name="file" required />
              </label>
              <label className="hs-dashboard-field">
                Licence, where the repository states another
                <input className="hs-input" data-variant="text" name="licence" />
              </label>
              <label className="hs-dashboard-check">
                <input name="limited" type="checkbox" /> Limits commercial use
              </label>
              <Button type="submit">Add</Button>
            </form>
          </BentoTile>
          {(refresh?.unresolved.length ?? 0) > 0 && (
            <Table
              title="Not offered from canirun.ai"
              label="The models of canirun.ai the refresh made no row of, with why"
              columns={[{ label: 'Model' }, { label: 'Why' }]}
              rows={refresh!.unresolved.map((entry) => ({
                key: entry.id,
                cells: [entry.id, entry.words],
              }))}
              empty="None"
            />
          )}
        </Bento>
      </>
    ),
  };
}
