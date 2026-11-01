import { desc, eq, sql } from 'drizzle-orm';
import { Bento, DashboardActions } from '@hearthscale/ui/server';
import type { InstallReport, InstallSystem, LibraryState } from '@hearthscale/contract';
import { installReport } from '@hearthscale/db';
import { getDb } from '../db/client.js';
import { Table, count, type Page } from './parts.js';

/** How many reports the list shows, the newest first. */
const NEWEST = 100;

/** How many failures the grouped list shows, the most frequent first. */
const PROBLEMS = 30;

const PRODUCTS: Record<InstallReport['product'], string> = {
  hearthscale: 'Hearthscale',
  server: 'Hearthscale Server',
};

const SMART_APP_CONTROL: Record<NonNullable<InstallSystem['smartAppControl']> | 'absent', string> =
  {
    on: 'On',
    evaluation: 'Evaluation',
    off: 'Off',
    absent: 'Not on this Windows',
  };

const LIBRARY_STATES: Record<LibraryState, string> = {
  '64-bit': '64-bit',
  '32-bit': '32-bit',
  arm64: 'Arm64',
  damaged: 'Damaged',
  missing: 'Missing',
};

/** A time to the minute, in UTC: "2026-10-31 14:03 UTC". */
const minute = (at: Date): string => `${at.toISOString().slice(0, 16).replace('T', ' ')} UTC`;

const mebibytes = (value: number): string => `${count(value)} MiB`;

const yesNo = (value: boolean): string => (value ? 'Yes' : 'No');

/** The two columns of a table of named facts. */
const FACTS = [{ label: 'Fact' }, { label: 'Value' }];

/** Rows of a table of named facts, from pairs of a name and its value. */
const facts = (pairs: [string, string][]) =>
  pairs.map(([fact, value]) => ({ key: fact, cells: [fact, value] }));

/** The reports of failed installations: the failures grouped by their
 *  stage and sentence, the most frequent first, then the newest reports,
 *  each with the address of the whole report. */
export async function installReports(): Promise<Page> {
  const db = getDb()!;
  const problems = await db
    .select({
      stage: installReport.stage,
      message: installReport.message,
      reports: sql<number>`count(*)::int`,
      last: sql`max(${installReport.receivedAt})`.mapWith(installReport.receivedAt),
      newest: sql<string>`(array_agg(${installReport.id} order by ${installReport.receivedAt} desc))[1]`,
    })
    .from(installReport)
    .groupBy(installReport.stage, installReport.message)
    .orderBy(sql`count(*) desc`, sql`max(${installReport.receivedAt}) desc`)
    .limit(PROBLEMS);
  const rows = await db
    .select({
      id: installReport.id,
      receivedAt: installReport.receivedAt,
      product: installReport.product,
      installer: installReport.installer,
      stage: installReport.stage,
      message: installReport.message,
    })
    .from(installReport)
    .orderBy(desc(installReport.receivedAt))
    .limit(NEWEST);

  return {
    title: 'Install reports',
    body: (
      <Bento>
        <Table
          title="Problems"
          label={`The ${PROBLEMS} most frequent failures, each a stage and its sentence`}
          columns={[
            { label: 'Reports' },
            { label: 'Last received' },
            { label: 'Stage' },
            { label: 'Message' },
            { label: 'Actions' },
          ]}
          rows={problems.map((problem) => ({
            key: problem.newest,
            cells: [
              count(problem.reports),
              minute(problem.last),
              problem.stage,
              problem.message,
              <DashboardActions
                actions={[
                  { label: 'Newest', action: `/install-reports/${problem.newest}`, opens: true },
                ]}
              />,
            ],
          }))}
          empty="No failed installation has been reported"
        />
        <Table
          title="Newest reports"
          label={`The newest ${NEWEST} reports of failed installations`}
          columns={[
            { label: 'Received' },
            { label: 'Product' },
            { label: 'Installer' },
            { label: 'Stage' },
            { label: 'Message' },
            { label: 'Actions' },
          ]}
          rows={rows.map((row) => ({
            key: row.id,
            cells: [
              minute(row.receivedAt),
              PRODUCTS[row.product],
              row.installer,
              row.stage,
              row.message,
              <DashboardActions
                actions={[{ label: 'Details', action: `/install-reports/${row.id}`, opens: true }]}
              />,
            ],
          }))}
          empty="No failed installation has been reported"
        />
      </Bento>
    ),
  };
}

/** One report of a failed installation in full, or null when no report
 *  has the id. */
export async function installReportDetails(id: string): Promise<Page | null> {
  const [row] = await getDb()!
    .select({ receivedAt: installReport.receivedAt, report: installReport.report })
    .from(installReport)
    .where(eq(installReport.id, id));
  if (!row) return null;
  const { report } = row;
  const { system } = report;

  return {
    title: 'Install report',
    body: (
      <Bento>
        <Table
          title="Report"
          span={6}
          label="What failed"
          columns={FACTS}
          rows={facts([
            ['Received', minute(row.receivedAt)],
            ['Product', PRODUCTS[report.product]],
            ['Installer', report.installer],
            ['Release', report.release ?? 'Not read'],
            ['Stage', report.stage],
            ['Message', report.message],
          ])}
          empty=""
        />
        <Table
          title="System"
          span={6}
          label="The system of the computer"
          columns={FACTS}
          rows={facts([
            ['Windows', system.windows],
            ['Architecture', system.arch],
            ['Processor', system.cpu],
            ['Memory', mebibytes(system.memoryMib)],
            ['Free disk', system.freeDiskMib === null ? 'Not read' : mebibytes(system.freeDiskMib)],
            ['Visual C++ runtime', report.vcRuntime ?? 'None registered'],
            ['Code page', String(system.codePage)],
            ['Profile folder in ASCII', yesNo(system.profileAscii)],
            ['Antivirus', system.antivirus.join(', ') || 'None listed'],
            ['Smart App Control', SMART_APP_CONTROL[system.smartAppControl ?? 'absent']],
            ['Proxy', yesNo(system.proxy)],
            ['Run as administrator', yesNo(system.elevated)],
          ])}
          empty=""
        />
        <Table
          title="Graphics devices"
          label="The graphics devices of the computer"
          columns={[{ label: 'Device' }, { label: 'Driver' }]}
          rows={system.gpus.map((gpu, index) => ({
            key: String(index),
            cells: [gpu.name, gpu.driver ?? 'Not given'],
          }))}
          empty="No graphics device"
        />
        <Table
          title="Libraries"
          label="Each library file in the Windows system folder and in folders of the system path"
          columns={[{ label: 'Library' }, { label: 'Folder' }, { label: 'State' }]}
          rows={report.libraries.flatMap((library, index) => [
            {
              key: `${index}`,
              cells: [library.name, 'System32', LIBRARY_STATES[library.system32]],
            },
            ...library.path.map((found, at) => ({
              key: `${index} ${at}`,
              cells: [library.name, found.folder, LIBRARY_STATES[found.state]],
            })),
          ])}
          empty="No library was read"
        />
        <Table
          title="Runtimes"
          label="The runtimes as the Server stated them"
          columns={[
            { label: 'Runtime' },
            { label: 'Build' },
            { label: 'Selected' },
            { label: 'Installed' },
            { label: 'State' },
            { label: 'Reason' },
            { label: 'Install error' },
          ]}
          rows={report.runtimes.map((runtime, index) => ({
            key: String(index),
            cells: [
              runtime.name,
              runtime.build,
              yesNo(runtime.selected),
              yesNo(runtime.installed),
              runtime.state,
              runtime.reason ?? '',
              runtime.installError ?? '',
            ],
          }))}
          empty="No Server answered"
        />
      </Bento>
    ),
  };
}
