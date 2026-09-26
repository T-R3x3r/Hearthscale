/**
 * Durable grants grouped by the app that holds them, in words: Local
 * files, Websites, Connectors, Terminals, and Other for any right with no
 * home of its own, so no grant can vanish from the surface. Readers are
 * listed apart. Without `app` every holder is a card with a summary, its
 * permission level and a collapse, under a filter; with it, one app's
 * lists render bare.
 */
import { useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { AppRecord, ConnectorInfo, Grant, LevelState } from '@hearthscale/contract';
import {
  Button,
  ChevronDownGlyph,
  ChevronRightGlyph,
  DocGlyph,
  FolderGlyph,
  GlobeGlyph,
  LevelBypassGlyph,
  ListRow,
  PlugGlyph,
  PlusGlyph,
  SettingsCard,
  SettingsSearch,
  SettingsSection,
  ShieldGlyph,
  SystemIcon,
  TerminalGlyph,
  Tip,
  UiIcon,
} from '@hearthscale/ui';
import { client } from '../../platform.ts';
import { PlatformEvents } from '../../events.ts';
import { AppMark } from '../AppMark.tsx';
import { LevelRow } from './LevelRow.tsx';

const ROWS_SHOWN = 8;

type Kind = 'local' | 'sites' | 'connectors' | 'terminals' | 'other';

const KINDS: { kind: Kind; caption: string }[] = [
  { kind: 'local', caption: 'Local files' },
  { kind: 'sites', caption: 'Websites' },
  { kind: 'connectors', caption: 'Connectors' },
  { kind: 'terminals', caption: 'Terminals' },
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
    case 'terminal':
      return 'terminals';
    default:
      return 'other';
  }
}

/** The `data-row` of one grant, which the settings search lands on. */
export function grantRowId(grant: Grant): string {
  const holder = grant.principal.kind === 'app' ? grant.principal.id : grant.principal.kind;
  return `grant:${holder}/${grant.right}/${grant.subject}${grant.session ? `/${grant.session}` : ''}`;
}

const holderOf = (grant: Grant) =>
  grant.principal.kind === 'app' ? grant.principal.id : grant.principal.kind;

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

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

/** The names of apps and connectors, by id. */
export interface GrantNames {
  app: (id: string) => string;
  connector: (id: string) => string;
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
    case 'capability': {
      const [source = '', tool = grant.subject] = grant.subject.split('/');
      const owner = source.startsWith('connector:')
        ? names.connector(source.slice('connector:'.length))
        : names.app(source.replace(/^app:/, ''));
      return { subject: `${owner}: ${tool}`, machine: false, right: 'May call this tool' };
    }
    case 'sessions.spawn':
      return { subject: 'Helper conversations', machine: false, right: 'May start helpers' };
    case 'sessions.create':
      return {
        subject:
          grant.subject === '*'
            ? 'Every app with an agent'
            : names.app(grant.subject.replace(/^app:/, '')),
        machine: false,
        right: 'May start conversations there',
      };
    case 'panel.place':
      return { subject: grant.subject, machine: true, right: 'May show its panel there' };
    case 'reader':
      return {
        subject: `${grant.subject} files`,
        machine: false,
        right: 'Reads them for every app',
      };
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
    case 'other':
      return <ShieldGlyph size={14} />;
  }
}

function GrantRow({
  grant,
  names,
  onFailed,
}: {
  grant: Grant;
  names: GrantNames;
  onFailed: () => void;
}) {
  const { subject, machine, right } = grantWords(grant, names);
  const sub = `${right}, since ${shortDate(grant.createdAt)}${grant.session ? ', for one conversation' : ''}`;
  return (
    <ListRow
      id={grantRowId(grant)}
      role="hs-grantrow"
      mark={markOf(grant)}
      title={machine ? <span className="hs-mono">{subject}</span> : subject}
      sub={sub}
      actions={
        <Button
          size="sm"
          variant="ghost"
          onClick={() => void client.grants.revoke(grant).catch(onFailed)}
        >
          Revoke
        </Button>
      }
    />
  );
}

export function GrantGroups({
  app,
  reveal,
  action,
  onGrantFolder,
}: {
  /** One app's lists, bare; none for every holder in its own card. */
  app?: string;
  /** A grant's `data-row`: its card opens and its list shows in full. */
  reveal?: string | null;
  /** A control beside the filter in the section's heading. */
  action?: ReactNode;
  /** Offers "Grant a folder" in the Local files of every app that can
   *  hold files. */
  onGrantFolder?: (app: string) => void;
}) {
  const subscribe = useContext(PlatformEvents);
  const [grants, setGrants] = useState<Grant[]>([]);
  const [apps, setApps] = useState<AppRecord[]>([]);
  const [connectors, setConnectors] = useState<ConnectorInfo[]>([]);
  const [levels, setLevels] = useState<LevelState | null>(null);
  const [filter, setFilter] = useState('');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [showAll, setShowAll] = useState<Record<string, boolean>>({});

  const refresh = useCallback(() => {
    void client.grants
      .list()
      .then(setGrants)
      .catch(() => {});
    void client.apps
      .list()
      .then(setApps)
      .catch(() => {});
    void client.connectors
      .list()
      .then(setConnectors)
      .catch(() => {});
    void client.levels
      .get()
      .then(setLevels)
      .catch(() => {});
  }, []);
  useEffect(refresh, [refresh]);
  useEffect(
    () =>
      subscribe((event) => {
        if (
          event.type === 'grant.changed' ||
          event.type === 'level.changed' ||
          event.type === 'app.changed' ||
          event.type === 'connector.changed'
        ) {
          refresh();
        }
      }),
    [subscribe, refresh],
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
          {rows.length === 0 && (
            <span className="hs-settings-note">No folders or files granted.</span>
          )}
          {(all ? rows : rows.slice(0, ROWS_SHOWN)).map((row) => (
            <GrantRow key={grantRowId(row)} grant={row} names={names} onFailed={refresh} />
          ))}
          {(more || offer) && (
            <div className="hs-settings-actions">
              {more && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setShowAll((m) => ({ ...m, [key]: true }))}
                >
                  Show all ({rows.length})
                </Button>
              )}
              {offer && (
                <Button icon={<PlusGlyph size={13} />} onClick={() => offer(g.id)}>
                  Grant a folder
                </Button>
              )}
            </div>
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
          <span className="hs-settings-note">
            {q ? `Nothing matches “${filter.trim()}”.` : 'No app holds any access yet.'}
          </span>
        )}
        {groups.map((g) => {
          const count = (kind: Kind, one: string, many: string) => {
            const n = g.byKind(kind).length;
            return n === 0 ? null : `${n} ${n === 1 ? one : many}`;
          };
          const summary = [
            count('local', 'folder or file', 'folders and files'),
            count('sites', 'website', 'websites'),
            count('connectors', 'connector', 'connectors'),
            count('terminals', 'terminal', 'terminals'),
            count('other', 'other right', 'other rights'),
          ].filter(Boolean);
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
                  <span className="hs-tipwrap hs-grant-group-bypass">
                    <LevelBypassGlyph size={14} />
                    <Tip title="Bypass all permissions" sub="No sandbox and no checks" />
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
                    <LevelRow
                      app={{ id: g.id, name: g.name }}
                      levels={levels}
                      onChange={(level) => void client.levels.set(g.id, level).catch(() => {})}
                    />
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
