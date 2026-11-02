/**
 * Durable grants grouped by the app that holds them, in words: Local
 * files, Websites, Connectors, Accounts, Terminals, Devices, and Other for any
 * right with no home of its own, so no grant can vanish from the surface.
 * Readers are listed apart. Without `app` every holder is a card with a summary, its
 * permission level and a collapse, under a filter; with it, one app's
 * lists render bare.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type {
  AccountListing,
  AppRecord,
  ConnectorInfo,
  Grant,
  LevelState,
} from '@hearthscale/contract';
import {
  Button,
  ChevronDownGlyph,
  ChevronRightGlyph,
  DeviceGlyph,
  DocGlyph,
  FolderGlyph,
  GlobeGlyph,
  LevelBypassGlyph,
  ListRow,
  PersonGlyph,
  PlugGlyph,
  PlusGlyph,
  SettingsActions,
  SettingsCard,
  SettingsNote,
  SettingsSearch,
  SettingsSection,
  ShieldGlyph,
  SystemIcon,
  TerminalGlyph,
  UiIcon,
  useFloatingTips,
} from '@hearthscale/ui';
import { client } from '../../platform.ts';
import { usePlatformEvent } from '../../events.ts';
import { AppMark } from '../AppMark.tsx';
import { plural, problemWords, shortDate } from '../words.ts';
import { LevelRow } from './LevelRow.tsx';

const ROWS_SHOWN = 8;

type Kind = 'local' | 'sites' | 'connectors' | 'accounts' | 'terminals' | 'devices' | 'other';

const KINDS: { kind: Kind; caption: string }[] = [
  { kind: 'local', caption: 'Local files' },
  { kind: 'sites', caption: 'Websites' },
  { kind: 'connectors', caption: 'Connectors' },
  { kind: 'accounts', caption: 'Accounts' },
  { kind: 'terminals', caption: 'Terminals' },
  { kind: 'devices', caption: 'Devices' },
  { kind: 'other', caption: 'Other' },
];

function kindOf(grant: Grant): Kind {
  switch (grant.right) {
    case 'fs.read':
    case 'fs.write':
      return 'local';
    case 'net.host':
      return 'sites';
    case 'connector':
      return 'connectors';
    case 'account':
      return 'accounts';
    case 'terminal':
      return 'terminals';
    case 'device':
      return 'devices';
    default:
      return 'other';
  }
}

const holderOf = (grant: Grant) =>
  grant.principal.kind === 'app' ? grant.principal.id : grant.principal.kind;

/** The `data-row` of one grant, which the settings search lands on. */
export function grantRowId(grant: Grant): string {
  return `grant:${holderOf(grant)}/${grant.right}/${grant.subject}${grant.session ? `/${grant.session}` : ''}`;
}

/** Whether an app can be given folders and files: its agent reads them,
 *  or its manifest uses roots. */
export function holdsFiles(app: AppRecord): boolean {
  return app.manifest.agent !== undefined || (app.manifest.uses?.includes('roots') ?? false);
}

/** The home folder as `~`; a long path keeps its root and its last two
 *  folders. */
export function shortPath(path: string): string {
  const home = window.hearthscale.home;
  const shown = path.toLowerCase().startsWith(home.toLowerCase())
    ? `~${path.slice(home.length)}`
    : path;
  const sep = shown.includes('\\') ? '\\' : '/';
  const parts = shown.split(sep).filter(Boolean);
  if (shown.length <= 48 || parts.length <= 3) return shown;
  return `${parts[0]}${sep}…${sep}${parts.slice(-2).join(sep)}`;
}

/** The names of apps, connectors and accounts, by id. */
export interface GrantNames {
  app: (id: string) => string;
  connector: (id: string) => string;
  account: (id: string) => string;
}

/** What a grant allows, in words: what it covers, whether that is machine
 *  text such as a path, and the right. */
export function grantWords(
  grant: Grant,
  names: GrantNames,
): { subject: string; machine: boolean; right: string } {
  switch (grant.right) {
    case 'fs.read':
      return { subject: shortPath(grant.subject), machine: true, right: 'Read only' };
    case 'fs.write':
      return { subject: shortPath(grant.subject), machine: true, right: 'Read and write' };
    case 'terminal':
      return {
        subject: shortPath(grant.subject),
        machine: true,
        right: 'A terminal may start here',
      };
    case 'net.host':
      return { subject: grant.subject, machine: true, right: 'May reach it' };
    case 'connector':
      return {
        subject: names.connector(grant.subject),
        machine: false,
        right: 'May use its tools',
      };
    case 'account':
      return { subject: names.account(grant.subject), machine: false, right: 'May use it' };
    case 'capability': {
      const [source = '', tool = grant.subject] = grant.subject.split('/');
      const owner = source.startsWith('connector:')
        ? names.connector(source.slice('connector:'.length))
        : names.app(source.replace(/^app:/, ''));
      return { subject: `${owner}: ${tool}`, machine: false, right: 'May call this tool' };
    }
    case 'sessions.create':
      return {
        subject:
          grant.subject === '*'
            ? 'Every app with an agent'
            : names.app(grant.subject.replace(/^app:/, '')),
        machine: false,
        right: 'May start conversations there',
      };
    case 'reader':
      return {
        subject: `${grant.subject} files`,
        machine: false,
        right: 'Reads them for every app',
      };
    // The grant of a device the person picked holds the device's name as
    // its label.
    case 'device':
      return { subject: grant.label, machine: false, right: 'Its views may open it' };
  }
}

/** Whether a path names a file rather than a folder, once the machine
 *  answers. */
function useIsFile(path: string): boolean {
  const [file, setFile] = useState(false);
  useEffect(() => {
    let live = true;
    void window.hearthscale.files.stat(path).then((stat) => {
      if (live) setFile(stat !== null && !stat.dir);
    });
    return () => {
      live = false;
    };
  }, [path]);
  return file;
}

function PathMark({ path }: { path: string }) {
  const file = useIsFile(path);
  return file ? (
    <SystemIcon
      path={path}
      size={16}
      source={window.hearthscale.files.icon}
      fallback={<DocGlyph size={14} />}
    />
  ) : (
    <FolderGlyph size={14} />
  );
}

function markOf(grant: Grant): ReactNode {
  switch (kindOf(grant)) {
    case 'local':
      return <PathMark path={grant.subject} />;
    case 'terminals':
      return <TerminalGlyph size={14} />;
    case 'sites':
      return <GlobeGlyph size={14} />;
    case 'connectors':
      return <PlugGlyph size={14} />;
    case 'accounts':
      return <PersonGlyph size={14} />;
    case 'devices':
      return <DeviceGlyph size={14} />;
    case 'other':
      return <ShieldGlyph size={14} />;
  }
}

function GrantRow({ grant, names }: { grant: Grant; names: GrantNames }) {
  const { subject, machine, right } = grantWords(grant, names);
  const sub = `${right}, since ${shortDate(grant.createdAt)}${grant.session ? ', for one conversation' : ''}`;
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <>
      <ListRow
        id={grantRowId(grant)}
        role="hs-grantrow"
        mark={markOf(grant)}
        title={machine ? <span className="hs-mono">{subject}</span> : subject}
        sub={sub}
        actions={
          <Button
            variant="ghost"
            onClick={() => {
              setProblem(null);
              // An account's sign-in for the app ends with its grant.
              const revoked =
                grant.right === 'account'
                  ? client.accounts.detach(grant.subject, holderOf(grant)).then(setProblem)
                  : client.grants.revoke(grant);
              void revoked.catch((e: unknown) => setProblem(problemWords(e)));
            }}
          >
            Revoke
          </Button>
        }
      />
      {problem && <SettingsNote tone="bad">{problem}</SettingsNote>}
    </>
  );
}

export function GrantGroups({
  app,
  apps,
  reveal,
  action,
  onGrantFolder,
}: {
  /** One app's lists, bare; none for every holder in its own card. */
  app?: string;
  /** The installed apps, which name the holders. */
  apps: AppRecord[];
  /** A grant's `data-row`: its card opens and its list shows in full. */
  reveal?: string | null;
  /** A control beside the filter in the section's heading. */
  action?: ReactNode;
  /** Offers "Grant a folder" in the Local files of every app that can
   *  hold files. */
  onGrantFolder?: (app: string) => void;
}) {
  const [grants, setGrants] = useState<Grant[]>([]);
  const tips = useFloatingTips();
  const [connectors, setConnectors] = useState<ConnectorInfo[]>([]);
  const [accounts, setAccounts] = useState<AccountListing[]>([]);
  const [levels, setLevels] = useState<LevelState | null>(null);
  const [filter, setFilter] = useState('');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [showAll, setShowAll] = useState<Record<string, boolean>>({});

  // One app's lists show no level, so only the lists of every holder read
  // the levels.
  const refresh = useCallback(() => {
    void client.grants
      .list()
      .then(setGrants)
      .catch(() => {});
    void client.accounts
      .list()
      .then(setAccounts)
      .catch(() => {});
    void client.connectors
      .list()
      .then(setConnectors)
      .catch(() => {});
    if (!app) {
      void client.levels
        .get()
        .then(setLevels)
        .catch(() => {});
    }
  }, [app]);
  useEffect(refresh, [refresh]);
  usePlatformEvent(
    ['grant.changed', 'level.changed', 'app.changed', 'connector.changed', 'accounts.changed'],
    refresh,
  );
  // A revealed grant keeps its card open after the flash that led to it.
  useEffect(() => {
    const grant = reveal ? grants.find((g) => grantRowId(g) === reveal) : undefined;
    if (!grant) return;
    const holder = holderOf(grant);
    setOpen((m) => ({ ...m, [holder]: true }));
    setShowAll((m) => ({ ...m, [`${holder}/${kindOf(grant)}`]: true }));
  }, [reveal, grants]);

  const names: GrantNames = {
    app: (id) => apps.find((a) => a.id === id)?.manifest.name ?? id,
    connector: (id) => connectors.find((c) => c.config.id === id)?.config.name ?? id,
    account: (id) => accounts.find((a) => a.id === id)?.name ?? id,
  };
  const q = filter.trim().toLowerCase();
  const listed = grants.filter((g) => g.right !== 'reader');
  const holders = app
    ? [app]
    : [
        ...new Set([
          ...apps.filter((a) => a.state === 'enabled' && holdsFiles(a)).map((a) => a.id),
          ...listed.map(holderOf),
        ]),
      ].sort((a, b) => names.app(a).localeCompare(names.app(b)));

  const groups = holders
    .map((id) => {
      const record = apps.find((a) => a.id === id) ?? null;
      const name = names.app(id);
      const own = listed.filter((g) => holderOf(g) === id);
      const rows = q
        ? own.filter((g) => {
            const { subject, right } = grantWords(g, names);
            return `${subject} ${right} ${g.subject}`.toLowerCase().includes(q);
          })
        : own;
      return {
        id,
        name,
        record,
        files: record !== null && holdsFiles(record),
        rows,
        byKind: (kind: Kind) => rows.filter((g) => kindOf(g) === kind),
        visible: !q || rows.length > 0 || name.toLowerCase().includes(q),
        isOpen: open[id] ?? q.length > 0,
      };
    })
    .filter((g) => g.visible);

  const lists = (g: (typeof groups)[number]) =>
    KINDS.map(({ kind, caption }) => {
      const rows = g.byKind(kind);
      const offered = kind === 'local' && g.files;
      if (rows.length === 0 && !offered) return null;
      const key = `${g.id}/${kind}`;
      const all = showAll[key] || q.length > 0;
      const more = !all && rows.length > ROWS_SHOWN;
      const offer = offered && onGrantFolder;
      return (
        <div key={key} className="hs-settings-group">
          <span className="hs-settings-group-title">{caption}</span>
          {rows.length === 0 && <SettingsNote>No folders or files granted.</SettingsNote>}
          {(all ? rows : rows.slice(0, ROWS_SHOWN)).map((row) => (
            <GrantRow key={grantRowId(row)} grant={row} names={names} />
          ))}
          {(more || offer) && (
            <SettingsActions>
              {more && (
                <Button variant="ghost" onClick={() => setShowAll((m) => ({ ...m, [key]: true }))}>
                  Show all ({rows.length})
                </Button>
              )}
              {offer && (
                <Button icon={<PlusGlyph size={13} />} onClick={() => offer(g.id)}>
                  Grant a folder
                </Button>
              )}
            </SettingsActions>
          )}
        </div>
      );
    });

  if (app) {
    const g = groups[0];
    return g ? lists(g) : null;
  }

  return (
    <>
      <SettingsSection
        action={
          <>
            <SettingsSearch value={filter} placeholder="Filter access" onChange={setFilter} />
            {action}
          </>
        }
      >
        <span data-row="access">Access</span>
      </SettingsSection>
      <div className="hs-grant-groups">
        {groups.length === 0 && (
          <SettingsNote>
            {q ? `Nothing matches “${filter.trim()}”.` : 'No app holds any access yet.'}
          </SettingsNote>
        )}
        {groups.map((g) => {
          const count = (kind: Kind, one: string, many: string) => {
            const n = g.byKind(kind).length;
            return n === 0 ? null : plural(n, one, many);
          };
          const summary = [
            count('local', 'folder or file', 'folders and files'),
            count('sites', 'website', 'websites'),
            count('connectors', 'connector', 'connectors'),
            count('terminals', 'terminal', 'terminals'),
            count('devices', 'device', 'devices'),
            count('other', 'other right', 'other rights'),
          ].filter(Boolean);
          const bypass = tips(g.id, 'Bypass all permissions', { sub: 'No sandbox and no checks' });
          return (
            <SettingsCard key={g.id}>
              <button
                type="button"
                className="hs-settings-card-header hs-grant-group-head"
                aria-expanded={g.isOpen}
                onClick={() => setOpen((m) => ({ ...m, [g.id]: !g.isOpen }))}
              >
                <span className="hs-row-mark">
                  {g.record ? (
                    <AppMark app={g.record} size={16} />
                  ) : (
                    <UiIcon name="app" size={16} />
                  )}
                </span>
                <span className="hs-grant-group-name">{g.name}</span>
                {levels?.apps[g.id] === 'bypass' && (
                  <span className="hs-grant-group-bypass" {...bypass.hover}>
                    <LevelBypassGlyph size={14} />
                    {bypass.tip}
                  </span>
                )}
                <span className="hs-grant-group-summary">
                  {summary.length ? summary.join(', ') : 'Nothing granted'}
                </span>
                {g.isOpen ? (
                  <ChevronDownGlyph size={13} className="hs-grant-group-chevron" />
                ) : (
                  <ChevronRightGlyph size={13} className="hs-grant-group-chevron" />
                )}
              </button>
              {g.isOpen && (
                <>
                  {g.record?.manifest.agent && levels && (
                    <LevelRow app={{ id: g.id, name: g.name }} levels={levels} />
                  )}
                  {lists(g)}
                </>
              )}
            </SettingsCard>
          );
        })}
      </div>
    </>
  );
}
