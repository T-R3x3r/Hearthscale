import { desc, eq } from 'drizzle-orm';
import { Bento, DashboardActions } from '@hearthscale/ui/server';
import type { InstallReport, LibraryState } from '@hearthscale/contract';
import { installReport } from '@hearthscale/db';
import { getDb } from '../db/client.js';
import { Table, count, type Page } from './parts.js';

/** How many reports the list shows, the newest first. */
const NEWEST = 100;

const PRODUCTS: Record<InstallReport['product'], string> = {
  hearthscale: 'Hearthscale',
  server: 'Hearthscale Server',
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

/** The newest reports of failed installations, each with what failed and
 *  the address of the whole report. */
export async function installReports(): Promise<Page> {
  const rows = await getDb()!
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
