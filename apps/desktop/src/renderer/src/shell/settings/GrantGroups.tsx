/**
 * Durable grants grouped by the app that holds them. A group carries the
 * app's permission level and five sub-lists — Local files (`fs.read`,
 * `fs.write`), Websites (`origin.read`), Connectors (`connector`),
 * Terminals (`terminal`) and Panels (`panel.place`) — plus an Other list
 * for any capability with no home of its own, so a grant can never vanish
 * from the surface. `reader` grants are homed in the readers section and
 * `schedule` grants on the app's own page. Without `appId` the groups
 * render with headers, a filter and collapse; with it, one app's
 * sub-lists render bare.
 */
import { useContext, useEffect, useState, type ReactNode } from 'react';
import { isPlugin } from '@hearthscale/contract';
import type { AppCatalogEntry, Grant } from '@hearthscale/contract';
import {
  ChevronDownGlyph,
  ChevronRightGlyph,
  FolderGlyph,
  GlobeGlyph,
  PanelOpenGlyph,
  PlugGlyph,
  SettingsButton,
  SettingsSearch,
  UiIcon,
} from '@hearthscale/ui';
import { AppIcon } from '../../appIcons.tsx';
import { listApps, listGrants, revokeGrant } from '../../api.ts';
import { useLevels } from '../../levels.ts';
import { PlatformEvents } from '../../events.ts';
import { LevelRow } from './LevelRow.tsx';
import { baseName, SystemIcon } from '../../fileIcons.tsx';
import { grantRowId } from './search.ts';

const ROWS_SHOWN = 8;
const GROUPS_OPEN = 6;

const principalId = (g: Grant) => (g.principal.kind === 'app' ? g.principal.id : g.principal.kind);

/** The profile folder collapses to `~`; a long path keeps its root and its
 *  last two segments. */
function shortPath(path: string): string {
  const root = window.hearthscale.home;
  const home = path.startsWith(root) ? `~${path.slice(root.length)}` : path;
  const sep = home.includes('\\') ? '\\' : '/';
  const parts = home.split(sep).filter(Boolean);
  if (home.length <= 44 || parts.length <= 3) return home;
  return `${parts[0]}${sep}…${sep}${parts.slice(-2).join(sep)}`;
}

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

export function GrantGroups({
  appId,
  reveal,
  action,
}: {
  appId?: string;
  reveal?: string | null;
  /** A control on the filter's line, at its end. */
  action?: ReactNode;
}) {
  const { levels, enforced, set } = useLevels(useContext(PlatformEvents));
  const [grants, setGrants] = useState<Grant[]>([]);
  const [apps, setApps] = useState<AppCatalogEntry[]>([]);
  const [filter, setFilter] = useState('');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [showAll, setShowAll] = useState<Record<string, boolean>>({});

  const refresh = () => {
    void listGrants().then(setGrants);
    void listApps().then(setApps);
  };
  useEffect(refresh, []);

  const q = filter.trim().toLowerCase();
  const homed = grants.filter((g) => g.capability !== 'reader' && g.capability !== 'schedule');
  const ids = appId
    ? [appId]
    : [
        ...new Set([
          ...apps
            .filter((a) => a.state === 'enabled' && !isPlugin(a.manifest))
            .map((a) => a.manifest.id),
          ...homed.map(principalId),
        ]),
      ];

  const groups = ids
    .map((id, index) => {
      const entry = apps.find((a) => a.manifest.id === id) ?? null;
      const name = entry?.manifest.name ?? id;
      const rows = homed.filter(
        (g) => principalId(g) === id && (!q || g.subject.toLowerCase().includes(q)),
      );
      const nameHit = q.length > 0 && name.toLowerCase().includes(q);
      const revealed = reveal ? rows.some((g) => grantRowId(g) === reveal) : false;
      return {
        id,
        name,
        entry,
        local: rows.filter((g) => g.capability === 'fs.read' || g.capability === 'fs.write'),
        sites: rows.filter((g) => g.capability === 'origin.read'),
        connectors: rows.filter((g) => g.capability === 'connector'),
        terminals: rows.filter((g) => g.capability === 'terminal'),
        panels: rows.filter((g) => g.capability === 'panel.place'),
        other: rows.filter(
          (g) =>
            g.capability !== 'fs.read' &&
            g.capability !== 'fs.write' &&
            g.capability !== 'origin.read' &&
            g.capability !== 'connector' &&
            g.capability !== 'terminal' &&
            g.capability !== 'panel.place',
        ),
        visible: !q || rows.length > 0 || nameHit,
        isOpen: open[id] ?? (q.length > 0 || revealed || index < GROUPS_OPEN),
        revealed,
      };
    })
    .filter((g) => g.visible);

  const list = (
    groupId: string,
    kind: 'local' | 'sites' | 'connectors' | 'terminals' | 'panels' | 'other',
    caption: string,
    rows: Grant[],
    revealed: boolean,
    empty?: string,
  ) => {
    const key = `${groupId}/${kind}`;
    const all = showAll[key] || revealed || q.length > 0;
    const shown = all ? rows : rows.slice(0, ROWS_SHOWN);
    if (rows.length === 0 && (!empty || q)) return null;
    return (
      <div key={key} style={{ display: 'flex', flexDirection: 'column' }}>
        <span style={{ padding: '12px 18px 4px', fontSize: 'var(--fs-sm)', color: 'var(--mut)' }}>
          {caption}
        </span>
        {rows.length === 0 && (
          <span style={{ fontSize: 'var(--fs-body)', color: 'var(--dim)', padding: '4px 2px 6px' }}>
            {empty}
          </span>
        )}
        {shown.map((g) => (
          <GrantRow
            key={grantRowId(g)}
            grant={g}
            onRevoke={() => void revokeGrant(g).then(refresh)}
          />
        ))}
        {!all && rows.length > ROWS_SHOWN && (
          <span
            className="hs-hovink hs-inkmut"
            onClick={() => setShowAll((m) => ({ ...m, [key]: true }))}
            style={{
              fontSize: 'var(--fs-sm)',
              padding: '6px 18px',
              cursor: 'pointer',
            }}
          >
            Show all ({rows.length})
          </span>
        )}
      </div>
    );
  };

  const lists = (g: (typeof groups)[number]) => (
    <>
      {list(g.id, 'local', 'Local files', g.local, g.revealed, 'No folders or files granted.')}
      {list(
        g.id,
        'sites',
        'Websites',
        g.sites,
        g.revealed,
        'None yet — granted the first time the agent reads a website through your browser profile.',
      )}
      {list(
        g.id,
        'connectors',
        'Connectors',
        g.connectors,
        g.revealed,
        'None yet — a connector is granted the first time the agent calls one of its tools.',
      )}
      {list(
        g.id,
        'terminals',
        'Terminals',
        g.terminals,
        g.revealed,
        'None yet — a terminal is granted the first time you open one in a folder.',
      )}
      {list(g.id, 'panels', 'Panels', g.panels, g.revealed)}
      {list(g.id, 'other', 'Other', g.other, g.revealed)}
    </>
  );

  if (appId) {
    const g = groups[0];
    return g ? <div style={{ display: 'flex', flexDirection: 'column' }}>{lists(g)}</div> : null;
  }

  const body = (g: (typeof groups)[number]) => (
    <>
      {g.entry && levels && (
        <LevelRow
          app={g.id}
          levels={levels}
          enforced={enforced}
          onChange={(level) => set(g.id, level)}
        />
      )}
      <div style={{ display: 'flex', flexDirection: 'column' }}>{lists(g)}</div>
    </>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '8px 0 6px' }}>
        <SettingsSearch
          value={filter}
          placeholder="Filter by app, folder or connector"
          onChange={setFilter}
          style={{ flex: 1, maxWidth: 360 }}
        />
        <span style={{ flex: 1 }} />
        {action}
      </div>
      {groups.length === 0 && (
        <span style={{ fontSize: 'var(--fs-row)', color: 'var(--mut)', padding: '10px 18px' }}>
          {q ? `Nothing matches “${filter.trim()}”.` : 'Nothing granted yet.'}
        </span>
      )}
      {groups.map((g) => {
        const counts = [
          g.local.length > 0 && `${g.local.length} folder${g.local.length === 1 ? '' : 's'}`,
          g.sites.length > 0 && 'browser profile',
          g.connectors.length > 0 &&
            `${g.connectors.length} connector${g.connectors.length === 1 ? '' : 's'}`,
          g.terminals.length > 0 &&
            `${g.terminals.length} terminal${g.terminals.length === 1 ? '' : 's'}`,
          g.panels.length > 0 && `${g.panels.length} panel${g.panels.length === 1 ? '' : 's'}`,
          g.other.length > 0 && `${g.other.length} other`,
        ].filter(Boolean);
        return (
          <div
            key={g.id}
            style={{
              display: 'flex',
              flexDirection: 'column',
              padding: '2px 12px 4px',
              borderRadius: 'var(--r-card)',
              background: 'var(--card)',
              border: 'var(--bw) solid var(--cardb)',
            }}
          >
            <div
              className="hs-hovbox"
              onClick={() => setOpen((m) => ({ ...m, [g.id]: !g.isOpen }))}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                height: 40,
                margin: '0 -8px',
                padding: '0 8px',
                borderRadius: 'var(--r-row)',
                cursor: 'pointer',
                userSelect: 'none',
              }}
            >
              <span
                style={{
                  display: 'grid',
                  placeItems: 'center',
                  width: 18,
                  height: 18,
                  color: 'var(--text)',
                }}
              >
                <AppIcon
                  manifest={g.entry?.manifest ?? { id: g.id }}
                  size={16}
                  mark={
                    <UiIcon
                      name={g.entry && isPlugin(g.entry.manifest) ? 'plugin' : 'app'}
                      size={16}
                    />
                  }
                />
              </span>
              <span
                style={{
                  fontSize: 'var(--fs-md)',
                  fontWeight: 'var(--fw-strong)',
                  color: 'var(--text)',
                }}
              >
                {g.name}
              </span>
              <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--mut)' }}>
                {counts.length ? counts.join(', ') : 'nothing granted'}
              </span>
              <span style={{ flex: 1 }} />
              <span style={{ color: 'var(--dim)', display: 'grid', placeItems: 'center' }}>
                {g.isOpen ? <ChevronDownGlyph size={13} /> : <ChevronRightGlyph size={13} />}
              </span>
            </div>
            {g.isOpen && body(g)}
          </div>
        );
      })}
    </div>
  );
}

function GrantRow({ grant, onRevoke }: { grant: Grant; onRevoke: () => void }) {
  const site = grant.capability === 'origin.read';
  const connector = grant.capability === 'connector';
  // A placement names `<host app>/<panel>` and a connector its id; every
  // other subject is a path.
  const panel = grant.capability === 'panel.place';
  const subject = site
    ? 'your browser profile'
    : connector || panel
      ? grant.subject
      : shortPath(grant.subject);
  const chip: ReactNode = site
    ? 'reads as you'
    : connector
      ? 'may use'
      : panel
        ? 'shows inside'
        : grant.capability === 'fs.write'
          ? 'read & write'
          : grant.capability === 'fs.read'
            ? 'read'
            : grant.capability === 'terminal'
              ? 'a shell starts here'
              : grant.capability;
  return (
    <div
      className="hs-grantrow hs-setrow"
      data-row={grantRowId(grant)}
      title={grant.label}
      style={{
        display: 'flex',
        alignItems: 'center',
      }}
    >
      <span
        style={{
          display: 'grid',
          placeItems: 'center',
          width: 16,
          height: 16,
          color: 'var(--mut)',
          flex: 'none',
        }}
      >
        {site ? (
          <GlobeGlyph size={14} />
        ) : connector ? (
          <PlugGlyph size={14} />
        ) : panel ? (
          <PanelOpenGlyph size={14} />
        ) : (
          <SystemIcon
            path={grant.subject}
            isDir={!/\.[^.]+$/.test(baseName(grant.subject))}
            size={16}
            fallback={<FolderGlyph size={14} />}
          />
        )}
      </span>
      <span
        style={{
          flex: 1,
          minWidth: 0,
          // The profile row names no identifier, so it reads as prose.
          fontFamily: site ? undefined : 'var(--font-mono)',
          fontSize: 'var(--fs-body)',
          color: 'var(--text)',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {subject}
      </span>
      <span
        style={{
          padding: '1px 7px',
          borderRadius: 'var(--r-ctl)',
          background: 'var(--hov)',
          fontSize: 'var(--fs-mono)',
          color: 'var(--mut)',
          flex: 'none',
        }}
      >
        {chip}
      </span>
      <span style={{ fontSize: 'var(--fs-cap)', color: 'var(--dim)', flex: 'none', minWidth: 44 }}>
        {shortDate(grant.createdAt)}
      </span>
      <span className="hs-rowact" style={{ display: 'flex', flex: 'none' }}>
        <SettingsButton label="Revoke" onClick={onRevoke} />
      </span>
    </div>
  );
}
