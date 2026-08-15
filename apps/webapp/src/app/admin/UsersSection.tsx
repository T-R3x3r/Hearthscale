import { useCallback, useEffect, useState } from 'react';
import { Avatar, Button, PageTitle, StatusDot } from '@hearthscale/ui';
import { listAdminUsers, setUserRole, type AdminUser } from '../api.ts';
import { timeAgo } from '../format.ts';
import { useAdminContext } from './AdminShell.tsx';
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
  { key: 'account', label: 'Account', width: 'minmax(0,2.2fr)' },
  { key: 'devices', label: 'Devices', width: '78px', numeric: true },
  { key: 'chats', label: 'Chats', width: '64px', numeric: true },
  { key: 'messages', label: 'Messages', width: '82px', numeric: true },
  { key: 'active', label: 'Last active', width: '124px' },
  { key: 'access', label: 'Access', width: '132px' },
];

/** Accounts, what each one has paired, and how much they have used it. */
export function UsersSection() {
  const { selfEmail } = useAdminContext();
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async (search: string) => {
    const result = await listAdminUsers(search);
    if (result.ok) {
      setUsers(result.data.users);
      setError(null);
    } else {
      setError(result.error);
      setUsers((current) => current ?? []);
    }
  }, []);

  // Debounced so typing a search does not fire a request per keystroke.
  useEffect(() => {
    const timer = setTimeout(() => void load(query), query === '' ? 0 : 250);
    return () => clearTimeout(timer);
  }, [load, query]);

  const changeRole = async (row: AdminUser) => {
    const next = row.role === 'admin' ? 'user' : 'admin';
    if (
      next === 'user' &&
      !confirm(`Remove admin access from ${row.email}? They lose the admin area immediately.`)
    ) {
      return;
    }
    setBusyId(row.id);
    const result = await setUserRole(row.id, next);
    setBusyId(null);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setUsers(
      (current) =>
        current?.map((item) => (item.id === row.id ? { ...item, role: next } : item)) ?? null,
    );
  };

  return (
    <>
      <PageTitle lead="Everyone with a Hearthscale account, and what they have paired.">
        Accounts
      </PageTitle>
      {error && <ErrorNote>{error}</ErrorNote>}

      <div className="mb-3">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search by name or email"
          aria-label="Search accounts"
          className="w-full max-w-[360px] rounded-(--r) border px-3.5 py-[9px] text-sm outline-none focus:border-(--gold)"
          style={{ borderColor: 'var(--line2)', background: 'var(--panel2)', color: 'var(--fg)' }}
        />
      </div>

      {users === null ? (
        <SectionMessage>Loading accounts…</SectionMessage>
      ) : users.length === 0 ? (
        <SectionMessage>No accounts match that search.</SectionMessage>
      ) : (
        <Table columns={COLUMNS}>
          {users.map((row, index) => (
            <TableRow key={row.id} divided={index > 0}>
              <Cell>
                <div className="flex min-w-0 items-center gap-2.5">
                  <Avatar name={row.name} email={row.email} />
                  <div className="min-w-0">
                    <div className="flex min-w-0 items-center gap-2">
                      <CellText>{row.name}</CellText>
                      {row.role === 'admin' && <Tag tone="gold">Admin</Tag>}
                      {row.email === selfEmail && <Tag>You</Tag>}
                    </div>
                    <CellText tone="muted">{row.email}</CellText>
                  </div>
                </div>
              </Cell>

              <Cell numeric>
                <span className="inline-flex items-center gap-1.5 text-[13.5px]">
                  <StatusDot size={6} on={row.devicesOnline > 0} />
                  {row.devices}
                </span>
              </Cell>
              <Cell numeric>
                <CellText>{row.conversations}</CellText>
              </Cell>
              <Cell numeric>
                <CellText>{row.messages}</CellText>
              </Cell>

              <Cell title={`Joined ${formatMoment(row.createdAt)}`}>
                <CellText tone="faint">
                  {row.lastActiveAt ? timeAgo(row.lastActiveAt) : 'No activity'}
                </CellText>
              </Cell>

              <Cell>
                {/* Named per row: a column of identical "Make admin" buttons
                    is unusable from a screen reader, and the visible label
                    alone cannot say which account it acts on. */}
                <Button
                  size="sm"
                  aria-label={`${row.role === 'admin' ? 'Revoke admin' : 'Make admin'} for ${row.email}`}
                  disabled={busyId === row.id || row.email === selfEmail}
                  title={row.email === selfEmail ? 'You cannot change your own access' : undefined}
                  onClick={() => void changeRole(row)}
                >
                  {row.role === 'admin' ? 'Revoke admin' : 'Make admin'}
                </Button>
              </Cell>
            </TableRow>
          ))}
        </Table>
      )}
    </>
  );
}
