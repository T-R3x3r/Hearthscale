import { useEffect, useState } from 'react';
import { PageTitle, StatusDot } from '@hearthscale/ui';
import { listAdminDevices, type AdminDevice } from '../api.ts';
import { formatMemory, timeAgo } from '../format.ts';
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
  { key: 'device', label: 'Device', width: 'minmax(0,1.5fr)' },
  { key: 'presence', label: 'Presence', width: '150px' },
  { key: 'hardware', label: 'Hardware', width: 'minmax(0,1fr)' },
  { key: 'models', label: 'Models', width: 'minmax(0,1.3fr)' },
];

/** Every paired machine on the deployment, online first. */
export function DevicesSection() {
  const [devices, setDevices] = useState<AdminDevice[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void listAdminDevices().then((result) => {
      if (result.ok) setDevices(result.data.devices);
      else setError(result.error);
    });
  }, []);

  const heading = (
    <PageTitle lead="Every machine paired to this deployment, online first.">Devices</PageTitle>
  );

  if (error) {
    return (
      <>
        {heading}
        <ErrorNote>{error}</ErrorNote>
      </>
    );
  }
  if (devices === null) {
    return (
      <>
        {heading}
        <SectionMessage>Loading devices…</SectionMessage>
      </>
    );
  }
  if (devices.length === 0) {
    return (
      <>
        {heading}
        <SectionMessage>No devices have been paired yet.</SectionMessage>
      </>
    );
  }

  return (
    <>
      {heading}
      <Table columns={COLUMNS}>
        {devices.map((device, index) => (
          <TableRow key={device.id} divided={index > 0}>
            <Cell>
              <div className="flex min-w-0 items-center gap-2.5">
                <StatusDot on={device.online} ring={device.online} />
                <div className="min-w-0">
                  <div className="flex min-w-0 items-center gap-2">
                    <CellText>{device.name ?? 'Unnamed device'}</CellText>
                    {device.revokedAt && <Tag>Unpaired</Tag>}
                  </div>
                  <CellText tone="muted">{device.userEmail}</CellText>
                </div>
              </div>
            </Cell>

            <Cell title={`Paired ${formatMoment(device.createdAt)}`}>
              <CellText tone="faint">{presenceLine(device)}</CellText>
            </Cell>

            <Cell>
              <CellText tone="mono">
                {device.hardware
                  ? `${device.hardware.chip} · ${formatMemory(device.hardware.memoryBytes)}`
                  : 'Not reported'}
              </CellText>
            </Cell>

            <Cell title={device.models.map((model) => model.id).join(', ')}>
              <CellText tone="mono">
                {device.models.length > 0
                  ? device.models.map((model) => model.id).join(', ')
                  : 'No models reported'}
              </CellText>
            </Cell>
          </TableRow>
        ))}
      </Table>
    </>
  );
}

/**
 * Presence is a Postgres mirror the broker writes, so it can lag — show when,
 * not just whether. Hardware moved to its own column; this line is time only.
 */
function presenceLine(device: AdminDevice): string {
  if (device.revokedAt) return `Unpaired ${timeAgo(device.revokedAt)}`;
  if (device.online) return 'Online now';
  if (!device.lastSeenAt) return 'Never connected';
  return `Last seen ${timeAgo(device.lastSeenAt)}`;
}
