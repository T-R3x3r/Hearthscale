import { desc, eq, sql } from 'drizzle-orm';
import { marketEntry, marketRating, marketScan, user, type MarketState } from '@hearthscale/db';
import type { MarketEntry } from '@hearthscale/contract';
import {
  Bento,
  BentoTile,
  DashboardActions,
  DashboardSaid,
  Figures,
  MarketMark,
  kindLabel,
  type DashboardAction,
} from '@hearthscale/ui/server';
import { missingPostHogQuery } from '../config.js';
import { getDb } from '../db/client.js';
import type { PublishedEntry } from '../market/scan.js';
import { hogql, Unread } from './read.js';
import { count, DAYS, Daily, decimal, LAST_30_DAYS, num, Table, text, type Page } from './parts.js';

/** The installs and removals the client counts for a package from the
 *  Marketplace. */
const FROM_MARKET = `properties.source = 'desktop' AND properties.package_source = 'marketplace'`;

const STATES: Record<MarketState, string> = {
  listed: 'Listed',
  withheld: 'Withheld',
  archived: 'Archived by its publisher',
  removed: 'Removed',
};

/** What the dashboard says of an action it was sent back from. */
export interface Said {
  ok: boolean;
  words: string;
}

/**
 * The Marketplace: every listing with its state, its downloads, the
 * installs and removals the client counted, its rating and its last scan,
 * and what an admin may do with it: feature it, scan it again, remove it
 * or put it back.
 */
export async function marketplace(said?: Said): Promise<Page> {
  const db = getDb();
  if (!db) throw new Unread(503, 'The api has no database, so it has no listings to show.');
  const [rows, ratings, scans, usage] = await Promise.all([
    db
      .select({
        id: marketEntry.id,
        kind: marketEntry.kind,
        repo: marketEntry.repo,
        state: marketEntry.state,
        featured: marketEntry.featured,
        entry: marketEntry.entry,
        downloads: marketEntry.downloads,
        publisher: user.name,
        updatedAt: marketEntry.updatedAt,
      })
      .from(marketEntry)
      .leftJoin(user, eq(user.id, marketEntry.ownerUserId))
      .orderBy(marketEntry.id),
    db
      .select({
        id: marketRating.entryId,
        average: sql<string>`avg(${marketRating.stars})`,
        count: sql<number>`count(*)::int`,
      })
      .from(marketRating)
      .groupBy(marketRating.entryId),
    db
      .selectDistinctOn([marketScan.entryId], {
        id: marketScan.entryId,
        version: marketScan.version,
        passed: marketScan.passed,
        at: marketScan.createdAt,
      })
      .from(marketScan)
      .orderBy(marketScan.entryId, desc(marketScan.createdAt)),
    readUsage(),
  ]);
  const { perPackage, perDay } = 'unread' in usage ? { perPackage: [], perDay: [] } : usage;
  const rated = new Map(ratings.map((r) => [r.id, r]));
  const scanned = new Map(scans.map((s) => [s.id, s]));
  const used = new Map(
    perPackage.map(([id, installed, removed]) => [text(id), [installed, removed]]),
  );
  const inState = (state: MarketState) => rows.filter((r) => r.state === state).length;
  const installs = perPackage.reduce((sum, [, installed]) => sum + num(installed), 0);
  const removals = perPackage.reduce((sum, [, , removed]) => sum + num(removed), 0);

  return {
    title: 'Marketplace',
    body: (
      <>
        {said && <DashboardSaid ok={said.ok}>{said.words}</DashboardSaid>}
        {'unread' in usage && <DashboardSaid ok={false}>{usage.unread}</DashboardSaid>}
        <Bento>
          <Figures
            figures={[
              { label: 'Listed', value: count(inState('listed')) },
              { label: 'Featured', value: count(rows.filter((r) => r.featured).length) },
              { label: 'Withheld', value: count(inState('withheld')) },
              { label: 'Archived', value: count(inState('archived')) },
              { label: 'Removed', value: count(inState('removed')) },
              {
                label: 'Downloads from GitHub',
                value: count(rows.reduce((sum, r) => sum + r.downloads, 0)),
                tip: 'How many times GitHub served the listings’ release assets, over every release',
              },
            ]}
          />
          <Daily
            title="Installs from the Marketplace per day"
            label="Installs from the Marketplace per day, last 30 days"
            rows={perDay}
            span={8}
          />
          <BentoTile title="Last 30 days" span={4}>
            <Figures
              figures={[
                { label: 'Installs', value: count(installs) },
                { label: 'Removals', value: count(removals) },
              ]}
            />
          </BentoTile>
          <Table
            title="Listings"
            label="Every listing with its state, its use, its rating, its last scan and its actions"
            columns={[
              { label: 'Listing' },
              { label: 'Publisher' },
              { label: 'State' },
              { label: 'Downloads', numeric: true },
              { label: 'Installs, 30 days', numeric: true },
              { label: 'Removals, 30 days', numeric: true },
              { label: 'Rating', numeric: true },
              { label: 'Last scan' },
              { label: 'Actions' },
            ]}
            rows={rows.map((row) => {
              const entry = row.entry as PublishedEntry | null;
              const rating = rated.get(row.id);
              const scan = scanned.get(row.id);
              const [installed, removed] = used.get(row.id) ?? [0, 0];
              return {
                key: row.id,
                cells: [
                  <span className="hs-dashboard-listing" id={`listing-${row.id}`}>
                    {entry && <MarketMark entry={entry as MarketEntry} size={32} />}
                    <span className="hs-dashboard-listing-name">
                      {entry?.name ?? row.id}
                      <small>
                        {kindLabel(row.kind)}, {entry ? `${row.id} ${entry.version}` : row.id}
                      </small>
                    </span>
                  </span>,
                  row.publisher ?? 'No account',
                  row.featured ? `${STATES[row.state]}, featured` : STATES[row.state],
                  count(row.downloads),
                  count(installed),
                  count(removed),
                  rating ? `${decimal(rating.average)} of ${count(rating.count)}` : 'None',
                  scan
                    ? `${scan.version}, ${scan.passed ? 'passed' : 'failed'}, ${scan.at.toISOString().slice(0, 10)}`
                    : 'None',
                  <DashboardActions actions={actionsOf(row, entry)} />,
                ],
              };
            })}
            empty="Nothing has been submitted to the Marketplace"
          />
        </Bento>
      </>
    ),
  };
}

/** The installs and removals per package and the installs per day, or
 *  why they could not be read: the listings show without them. */
async function readUsage(): Promise<
  { perPackage: unknown[][]; perDay: unknown[][] } | { unread: string }
> {
  const missing = missingPostHogQuery();
  if (missing.length > 0) {
    return {
      unread: `Installs are not shown until ${missing.join(', ')} ${missing.length === 1 ? 'is' : 'are'} set.`,
    };
  }
  try {
    const [perPackage, perDay] = await Promise.all([
      hogql(`SELECT properties.package_id,
          countIf(event = 'package_installed'),
          countIf(event = 'package_removed')
        FROM events
        WHERE ${FROM_MARKET} AND ${LAST_30_DAYS}
          AND event IN ('package_installed', 'package_removed')
        GROUP BY properties.package_id`),
      hogql(`SELECT toDate(timestamp) AS day, count()
        FROM events
        WHERE ${FROM_MARKET} AND event = 'package_installed' AND ${DAYS}
        GROUP BY day`),
    ]);
    return { perPackage, perDay };
  } catch (error) {
    if (error instanceof Unread) return { unread: `Installs are not shown: ${error.message}.` };
    throw error;
  }
}

/** What an admin may do with a listing in its state. */
function actionsOf(
  row: { id: string; state: MarketState; featured: boolean },
  entry: PublishedEntry | null,
): DashboardAction[] {
  const at = (verb: string) => `/marketplace/${encodeURIComponent(row.id)}/${verb}`;
  if (row.state === 'removed') return [{ label: 'Restore', action: at('restore') }];
  const actions: DashboardAction[] = [];
  if (row.featured) {
    actions.push({ label: 'Unfeature', action: at('unfeature') });
  } else if (row.state === 'listed') {
    actions.push({
      label: 'Feature',
      action: at('feature'),
      ...(entry?.cover === undefined && {
        disabled: 'Its repository needs cover.webp, cover.png or cover.jpg at the release tag',
      }),
    });
  }
  actions.push({ label: 'Scan again', action: at('scan') });
  actions.push({ label: 'Remove', action: at('remove'), opens: true });
  return actions;
}
