import { eq, inArray, or, sql, type SQL } from 'drizzle-orm';
import { DEVICE_ID, USAGE_ID } from '@hearthscale/contract';
import { excludedDevice, modelPerformance as report, usageId, user } from '@hearthscale/db';
import { config } from '../config.js';
import { getDb } from '../db/client.js';
import { hogql, kept } from './read.js';
import { GPU_NAME, num, text } from './parts.js';

/** Each installation and Server that sent a device id, with the last one
 *  it sent. */
const DEVICE_OF = `SELECT distinct_id, argMax(properties.device_id, timestamp) AS device
  FROM events
  WHERE coalesce(properties.device_id, '') != ''
  GROUP BY distinct_id`;

/** The usage events of the installations and Servers whose device is
 *  known, each with its `device`: the id the event carries, else the one
 *  its installation or Server sent in another event. An installation or
 *  Server that never sent one is in none. */
const DEVICE_EVENTS = `SELECT e.uuid AS uuid,
    e.event AS event,
    e.timestamp AS timestamp,
    e.distinct_id AS distinct_id,
    e.properties AS properties,
    if(coalesce(e.properties.device_id, '') != '', e.properties.device_id, known.device) AS device
  FROM events AS e
  INNER JOIN (${DEVICE_OF}) AS known ON e.distinct_id = known.distinct_id`;

/** The events a page reads, by device, and the devices the figures leave
 *  out. */
export interface Scope {
  /** The usage events of every known device. */
  all: string;
  /** The usage events of the devices the figures count: every known one
   *  that is not left out. */
  counted: string;
  /** The devices an admin left out on the Devices page. */
  byHand: ReadonlySet<string>;
  /** The devices that ran signed in to an admin's account. */
  byAdmin: ReadonlySet<string>;
}

/** Ids of `DEVICE_ID` or `USAGE_ID` as a list of HogQL strings. */
export const quoted = (ids: Iterable<string>) => [...ids].map((id) => `'${id}'`).join(', ');

/** The usage ids of the admins' accounts. */
function adminUsageIds(): Promise<string[]> {
  const db = getDb()!;
  return kept('admin usage ids', async () => {
    const rows = await db
      .select({ id: usageId.id })
      .from(usageId)
      .innerJoin(user, eq(user.id, usageId.userId))
      .where(or(eq(user.role, 'admin'), inArray(sql`lower(${user.email})`, config.adminEmails)));
    return rows.map((row) => row.id).filter((id) => USAGE_ID.test(id));
  });
}

/** The scope of every page that counts devices, read again on each
 *  request so a device left out drops from the figures at once. */
export async function scope(): Promise<Scope> {
  const db = getDb()!;
  const [hand, admins] = await Promise.all([
    db.select({ id: excludedDevice.deviceId }).from(excludedDevice),
    adminUsageIds(),
  ]);
  const adminDevices =
    admins.length === 0
      ? []
      : await hogql(`SELECT DISTINCT device
          FROM (${DEVICE_EVENTS})
          WHERE properties.account_id IN (${quoted(admins)})`);
  const byHand = new Set(hand.map((row) => row.id).filter((id) => DEVICE_ID.test(id)));
  const byAdmin = new Set(adminDevices.map(([id]) => text(id)).filter((id) => DEVICE_ID.test(id)));
  const out = new Set([...byHand, ...byAdmin]);
  return {
    all: DEVICE_EVENTS,
    counted:
      out.size === 0 ? DEVICE_EVENTS : `${DEVICE_EVENTS} WHERE device NOT IN (${quoted(out)})`,
    byHand,
    byAdmin,
  };
}

/** The name of a performance report's graphics device with the most memory,
 *  '' for none. */
export const REPORT_GPU = sql`coalesce((select d->>'name' from jsonb_array_elements(${report.devices}) d
  order by (d->>'memoryGb')::int desc limit 1), '')`;

/** The memory of a performance report's graphics device with the most
 *  memory, in GB. */
export const REPORT_GPU_GB = sql`coalesce((select max((d->>'memoryGb')::int) from jsonb_array_elements(${report.devices}) d), 0)`;

/** Whether a row of the daily performance reports is one of a device the
 *  scope leaves out. A report names no device, so a row is left out when its
 *  processor, memory and largest graphics device are those the device's
 *  Server started with last. */
export async function leftOutReports(known: Scope): Promise<SQL> {
  const out = [...known.byHand, ...known.byAdmin];
  const hardware =
    out.length === 0
      ? []
      : await hogql(`SELECT
            argMax(properties.cpu, timestamp),
            argMax(toInt(properties.memory_gb), timestamp),
            argMax(${GPU_NAME}, timestamp)
          FROM (${known.all})
          WHERE event = 'server_started' AND device IN (${quoted(out)})
          GROUP BY device`);
  return hardware.length === 0
    ? sql`false`
    : sql`(coalesce(${report.cpu}, ''), ${report.memoryGb}, ${REPORT_GPU}) in (${sql.join(
        hardware.map(
          ([cpu, memory, gpu]) => sql`(${text(cpu)}, ${num(memory)}::int, ${text(gpu)})`,
        ),
        sql`, `,
      )})`;
}
