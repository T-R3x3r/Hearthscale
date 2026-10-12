import { Figures } from '@hearthscale/ui/server';
import { hogql } from './read.js';
import {
  DAYS,
  Daily,
  INSTALLATIONS,
  LAST_30_DAYS,
  Section,
  Table,
  count,
  named,
  text,
  type Page,
} from './parts.js';

/** Each visit of the last 30 days, a visit being one session of the
 *  site's script, with what its first page view tells of where it came
 *  from. */
const VISITS = `SELECT properties.$session_id AS visit,
    argMin(properties.$referring_domain, timestamp) AS referrer,
    argMin(properties.utm_source, timestamp) AS utm_source,
    argMin(properties.utm_campaign, timestamp) AS utm_campaign
  FROM events
  WHERE event = '$pageview' AND ${LAST_30_DAYS}
  GROUP BY visit`;

/** The site's visitors and where they come from, the clicks it counts,
 *  and the sign-ups, beside the new installations, which a download click
 *  is not. */
export async function website(): Promise<Page> {
  const [
    [views = []],
    perDay,
    [actions = []],
    [installations = []],
    signUps,
    pages,
    referrers,
    campaigns,
    countries,
    files,
    entries,
  ] = await Promise.all([
    hogql(`SELECT count(DISTINCT distinct_id), count(DISTINCT properties.$session_id), count(DISTINCT uuid)
      FROM events
      WHERE event = '$pageview' AND ${LAST_30_DAYS}`),
    hogql(`SELECT toDate(timestamp) AS day, count(DISTINCT distinct_id)
      FROM events
      WHERE event = '$pageview' AND ${DAYS}
      GROUP BY day`),
    hogql(`SELECT
        uniqExactIf(uuid, event = 'download_clicked'),
        uniqExactIf(uuid, event = 'marketplace_open_clicked'),
        uniqExactIf(uuid, event = 'account_created')
      FROM events
      WHERE event IN ('download_clicked', 'marketplace_open_clicked', 'account_created')
        AND ${LAST_30_DAYS}`),
    hogql(INSTALLATIONS),
    hogql(`SELECT toDate(timestamp) AS day, count(DISTINCT uuid)
      FROM events
      WHERE event = 'account_created' AND ${DAYS}
      GROUP BY day`),
    hogql(`SELECT properties.$pathname AS page, count(DISTINCT uuid) AS views, count(DISTINCT distinct_id)
      FROM events
      WHERE event = '$pageview' AND ${LAST_30_DAYS}
      GROUP BY page
      ORDER BY views DESC, page
      LIMIT 20`),
    hogql(`SELECT referrer, count() AS visits
      FROM (${VISITS})
      GROUP BY referrer
      ORDER BY visits DESC, referrer
      LIMIT 20`),
    hogql(`SELECT utm_source, utm_campaign, count() AS visits
      FROM (${VISITS})
      WHERE coalesce(utm_source, '') != ''
      GROUP BY utm_source, utm_campaign
      ORDER BY visits DESC, utm_source, utm_campaign
      LIMIT 20`),
    hogql(`SELECT properties.$geoip_country_code AS country, count(DISTINCT distinct_id) AS visitors
      FROM events
      WHERE event = '$pageview' AND ${LAST_30_DAYS}
      GROUP BY country
      ORDER BY visitors DESC, country
      LIMIT 20`),
    hogql(`SELECT properties.file AS file, count(DISTINCT uuid) AS clicks, count(DISTINCT distinct_id)
      FROM events
      WHERE event = 'download_clicked' AND ${LAST_30_DAYS}
      GROUP BY file
      ORDER BY clicks DESC, file
      LIMIT 20`),
    hogql(`SELECT properties.entry_id AS entry, count(DISTINCT uuid) AS clicks, count(DISTINCT distinct_id)
      FROM events
      WHERE event = 'marketplace_open_clicked' AND ${LAST_30_DAYS}
      GROUP BY entry
      ORDER BY clicks DESC, entry
      LIMIT 20`),
  ]);

  return {
    title: 'Website',
    body: (
      <>
        <Section title="Visits, last 30 days" first>
          <Figures
            figures={[
              { label: 'Visitors', value: count(views[0]) },
              { label: 'Visits', value: count(views[1]) },
              { label: 'Page views', value: count(views[2]) },
            ]}
          />
        </Section>
        <Section title="Visitors per day">
          <Daily label="Visitors per day, last 30 days" rows={perDay} />
        </Section>
        <Section title="Clicks, sign-ups and installations, last 30 days">
          <Figures
            figures={[
              { label: 'Download clicks', value: count(actions[0]) },
              { label: 'Marketplace open clicks', value: count(actions[1]) },
              { label: 'Sign-ups', value: count(actions[2]) },
              { label: 'New installations', value: count(installations[1]) },
            ]}
          />
        </Section>
        <Section title="Sign-ups per day">
          <Daily label="Sign-ups per day, last 30 days" rows={signUps} />
        </Section>
        <Section title="Pages, last 30 days">
          <Table
            label="Pages by views"
            columns={[
              { label: 'Page' },
              { label: 'Views', numeric: true },
              { label: 'Visitors', numeric: true },
            ]}
            rows={pages.map(([page, n, visitors]) => ({
              key: text(page),
              cells: [named(page, 'Unknown'), count(n), count(visitors)],
            }))}
            empty="Nobody viewed a page in the last 30 days"
          />
        </Section>
        <Section title="Sources, last 30 days">
          <Table
            label="Visits by the site that sent them"
            columns={[{ label: 'Came from' }, { label: 'Visits', numeric: true }]}
            rows={referrers.map(([referrer, n]) => ({
              key: text(referrer),
              cells: [
                text(referrer) === '$direct' ? 'No referrer' : named(referrer, 'Unknown'),
                count(n),
              ],
            }))}
            empty="Nobody visited in the last 30 days"
          />
        </Section>
        <Section title="Campaigns, last 30 days">
          <Table
            label="Visits by campaign source and name"
            columns={[
              { label: 'Source' },
              { label: 'Campaign' },
              { label: 'Visits', numeric: true },
            ]}
            rows={campaigns.map(([source, campaign, n]) => ({
              key: `${text(source)} ${text(campaign)}`,
              cells: [text(source), text(campaign), count(n)],
            }))}
            empty="No visit came with a campaign in the last 30 days"
          />
        </Section>
        <Section title="Countries, last 30 days">
          <Table
            label="Visitors by country"
            columns={[{ label: 'Country' }, { label: 'Visitors', numeric: true }]}
            rows={countries.map(([country, n]) => ({
              key: text(country),
              cells: [named(country, 'Unknown'), count(n)],
            }))}
            empty="Nobody visited in the last 30 days"
          />
        </Section>
        <Section title="Download clicks, last 30 days">
          <Table
            label="Download clicks by file"
            columns={[
              { label: 'File' },
              { label: 'Clicks', numeric: true },
              { label: 'Visitors', numeric: true },
            ]}
            rows={files.map(([file, clicks, visitors]) => ({
              key: text(file),
              cells: [named(file, 'Unknown'), count(clicks), count(visitors)],
            }))}
            empty="Nobody clicked a download in the last 30 days"
          />
        </Section>
        <Section title="Marketplace open clicks, last 30 days">
          <Table
            label="Clicks that open a Marketplace entry in Hearthscale, by entry"
            columns={[
              { label: 'Entry' },
              { label: 'Clicks', numeric: true },
              { label: 'Visitors', numeric: true },
            ]}
            rows={entries.map(([entry, clicks, visitors]) => ({
              key: text(entry),
              cells: [named(entry, 'Unknown'), count(clicks), count(visitors)],
            }))}
            empty="Nobody opened a Marketplace entry from the site in the last 30 days"
          />
        </Section>
      </>
    ),
  };
}
