import { count as rowCount, countDistinct, desc, isNull, sql } from 'drizzle-orm';
import { Figures } from '@hearthscale/ui/server';
import { linkedDevice, user } from '@hearthscale/db';
import { getDb } from '../db/client.js';
import { hogql, kept } from './read.js';
import { Daily, LAST_30_DAYS, Section, Table, count, named, text, type Page } from './parts.js';

const KINDS: Record<string, string> = { platform: 'Desktop', inference: 'Server' };

const METHODS: Record<string, string> = {
  email: 'Email code',
  google: 'Google',
  github: 'GitHub',
  huggingface: 'Hugging Face',
};

/** The accounts from the database, and their sign-ins and desktop use
 *  from the usage events. */
export async function accounts(): Promise<Page> {
  const db = getDb()!;
  const day = sql<string>`to_char(${user.createdAt} at time zone 'UTC', 'YYYY-MM-DD')`;
  const [[totals], [linked], devices, perDay, methods, [desktop = []]] = await Promise.all([
    kept('accounts', () =>
      db
        .select({
          accounts: rowCount(),
          recent: sql<number>`count(*) filter (where ${user.createdAt} > now() - interval '30 days')`,
        })
        .from(user),
    ),
    kept('accounts with a linked computer', () =>
      db
        .select({ accounts: countDistinct(linkedDevice.userId) })
        .from(linkedDevice)
        .where(isNull(linkedDevice.revokedAt)),
    ),
    kept('linked computers by kind', () =>
      db
        .select({
          kind: linkedDevice.kind,
          devices: rowCount(),
          accounts: countDistinct(linkedDevice.userId),
        })
        .from(linkedDevice)
        .where(isNull(linkedDevice.revokedAt))
        .groupBy(linkedDevice.kind)
        .orderBy(desc(linkedDevice.kind)),
    ),
    kept('new accounts per day', () =>
      db
        .select({ day, accounts: rowCount() })
        .from(user)
        .where(
          sql`${user.createdAt} >= (date_trunc('day', now() at time zone 'UTC') - interval '29 days') at time zone 'UTC'`,
        )
        .groupBy(day),
    ),
    hogql(`SELECT properties.method AS method, count(DISTINCT uuid) AS sign_ins, count(DISTINCT distinct_id)
      FROM events
      WHERE event = 'signed_in' AND ${LAST_30_DAYS}
      GROUP BY method
      ORDER BY sign_ins DESC, method`),
    hogql(`SELECT count(DISTINCT properties.account_id)
      FROM events
      WHERE properties.source = 'desktop' AND coalesce(properties.account_id, '') != '' AND ${LAST_30_DAYS}`),
  ]);

  return {
    title: 'Accounts',
    body: (
      <>
        <Section title="Accounts" first>
          <Figures
            figures={[
              { label: 'Accounts', value: count(totals?.accounts) },
              { label: 'New in 30 days', value: count(totals?.recent) },
              { label: 'With a linked computer', value: count(linked?.accounts) },
              { label: 'Used on a desktop in 30 days', value: count(desktop[0]) },
            ]}
          />
        </Section>
        <Section title="New accounts per day">
          <Daily
            label="New accounts per day, last 30 days"
            rows={perDay.map((row) => [row.day, row.accounts])}
          />
        </Section>
        <Section title="Linked computers">
          <Table
            label="Linked computers by kind"
            columns={[
              { label: 'Kind' },
              { label: 'Computers', numeric: true },
              { label: 'Accounts', numeric: true },
            ]}
            rows={devices.map((row) => ({
              key: row.kind,
              cells: [KINDS[row.kind] ?? row.kind, count(row.devices), count(row.accounts)],
            }))}
            empty="No computer is linked to an account"
          />
        </Section>
        <Section title="Sign-ins, last 30 days">
          <Table
            label="Sign-ins by method"
            columns={[
              { label: 'Method' },
              { label: 'Sign-ins', numeric: true },
              { label: 'Accounts', numeric: true },
            ]}
            rows={methods.map(([method, signIns, n]) => ({
              key: text(method),
              cells: [METHODS[text(method)] ?? named(method, 'Unknown'), count(signIns), count(n)],
            }))}
            empty="Nobody signed in in the last 30 days"
          />
        </Section>
      </>
    ),
  };
}
