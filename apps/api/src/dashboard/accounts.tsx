import { count as rowCount, countDistinct, desc, sql } from 'drizzle-orm';
import { Bento, Figures } from '@hearthscale/ui/server';
import { linkedDevice, liveLink, user } from '@hearthscale/db';
import { getDb } from '../db/client.js';
import { hogql, kept } from './read.js';
import { Daily, LAST_30_DAYS, Table, count, named, text, type Page } from './parts.js';
import { scope } from './scope.js';

const KINDS: Record<string, string> = { platform: 'Desktop', inference: 'Server' };

const METHODS: Record<string, string> = {
  email: 'Email code',
  google: 'Google',
  github: 'GitHub',
  huggingface: 'Hugging Face',
  passkey: 'Passkey',
};

/** The accounts from the database, and their sign-ins and desktop use
 *  from the usage events. */
export async function accounts(): Promise<Page> {
  const db = getDb()!;
  const { counted } = await scope();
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
    kept('accounts with a linked device', () =>
      db
        .select({ accounts: countDistinct(linkedDevice.userId) })
        .from(linkedDevice)
        .where(liveLink),
    ),
    kept('linked devices by kind', () =>
      db
        .select({
          kind: linkedDevice.kind,
          devices: rowCount(),
          accounts: countDistinct(linkedDevice.userId),
        })
        .from(linkedDevice)
        .where(liveLink)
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
      FROM (${counted})
      WHERE properties.source = 'desktop' AND coalesce(properties.account_id, '') != '' AND ${LAST_30_DAYS}`),
  ]);

  return {
    title: 'Accounts',
    body: (
      <Bento>
        <Figures
          figures={[
            { label: 'Accounts', value: count(totals?.accounts) },
            { label: 'New in 30 days', value: count(totals?.recent) },
            { label: 'With a linked device', value: count(linked?.accounts) },
            { label: 'Used on a desktop in 30 days', value: count(desktop[0]) },
          ]}
        />
        <Daily
          title="New accounts per day"
          label="New accounts per day, last 30 days"
          rows={perDay.map((row) => [row.day, row.accounts])}
          span={8}
          tall
        />
        <Table
          title="Linked devices"
          span={4}
          label="Linked devices by kind"
          columns={[
            { label: 'Kind' },
            { label: 'Devices', numeric: true },
            { label: 'Accounts', numeric: true },
          ]}
          rows={devices.map((row) => ({
            key: row.kind,
            cells: [KINDS[row.kind] ?? row.kind, count(row.devices), count(row.accounts)],
          }))}
          empty="No device is linked to an account"
        />
        <Table
          title="Sign-ins, last 30 days"
          span={4}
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
      </Bento>
    ),
  };
}
