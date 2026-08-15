import { useEffect, useState } from 'react';
import { PageTitle } from '@hearthscale/ui';
import { listAdminActivity, type AdminActivityRow } from '../api.ts';
import { timeAgo } from '../format.ts';
import {
  Cell,
  CellText,
  ErrorNote,
  SectionMessage,
  Table,
  TableRow,
  Tag,
  formatMoment,
  type TableColumn,
} from './parts.tsx';

const COLUMNS: TableColumn[] = [
  { key: 'account', label: 'Account', width: 'minmax(0,1.4fr)' },
  { key: 'target', label: 'Model · device', width: 'minmax(0,1.5fr)' },
  { key: 'messages', label: 'Messages', width: '86px', numeric: true },
  { key: 'failed', label: 'Failed', width: '70px', numeric: true },
  { key: 'updated', label: 'Updated', width: '124px' },
];

/**
 * The conversation feed, newest first.
 *
 * A row is a shape — who, which model, which device, how many turns, how many
 * failed — and never a title or a message. That boundary is enforced by the
 * API (`apps/api/src/routes/admin.ts`); do not add a field here that would
 * need it relaxed.
 */
export function ActivitySection() {
  const [rows, setRows] = useState<AdminActivityRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void listAdminActivity().then((result) => {
      if (result.ok) setRows(result.data.conversations);
      else setError(result.error);
    });
  }, []);

  const heading = (
    <PageTitle lead="Conversations by size and outcome only — titles and message contents are never read by this console.">
      Activity
    </PageTitle>
  );

  if (error) {
    return (
      <>
        {heading}
        <ErrorNote>{error}</ErrorNote>
      </>
    );
  }
  if (rows === null) {
    return (
      <>
        {heading}
        <SectionMessage>Loading activity…</SectionMessage>
      </>
    );
  }
  if (rows.length === 0) {
    return (
      <>
        {heading}
        <SectionMessage>Nobody has started a chat yet.</SectionMessage>
      </>
    );
  }

  return (
    <>
      {heading}
      <Table columns={COLUMNS}>
        {rows.map((row, index) => (
          <TableRow key={row.id} divided={index > 0}>
            <Cell>
              <div className="flex min-w-0 items-center gap-2">
                <CellText>{row.userEmail}</CellText>
                {row.archived && <Tag>Archived</Tag>}
              </div>
            </Cell>

            <Cell>
              <CellText tone="mono">
                {row.model}
                {row.deviceName ? ` · ${row.deviceName}` : ' · device removed'}
              </CellText>
            </Cell>

            <Cell numeric>
              <CellText>{row.messages}</CellText>
            </Cell>

            <Cell numeric>
              <CellText tone={row.errors > 0 ? 'primary' : 'faint'}>{row.errors}</CellText>
            </Cell>

            <Cell title={`Started ${formatMoment(row.createdAt)}`}>
              <CellText tone="faint">{timeAgo(row.updatedAt)}</CellText>
            </Cell>
          </TableRow>
        ))}
      </Table>
    </>
  );
}
