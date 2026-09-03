/**
 * Durable grants grouped by the app that holds them. A group carries the
 * app's skip toggle and two sub-lists — Local files (`fs.read`,
 * `fs.write`) and Websites (`origin.read`) — plus an Other list for any
 * capability with no home of its own, so a grant can never vanish from the
 * surface. `reader` grants are homed in the readers section and `schedule`
 * grants on the app's own page. Without `appId` the groups render with
 * headers, a filter and collapse; with it, one app's sub-lists render bare.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { isPlugin } from '@hearthscale/contract';
import type { AppCatalogEntry, Grant, TrustState } from '@hearthscale/contract';
import {
  ChevronDownGlyph,
  ChevronRightGlyph,
  FolderGlyph,
  GlobeGlyph,
  Mark,
  PackageGlyph,
  SearchGlyph,
  SettingsButton,
  ToggleRow,
} from '@hearthscale/ui';
import { getTrust, listApps, listGrants, revokeGrant, setTrust } from '../../api.ts';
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

export function GrantGroups({ appId, reveal }: { appId?: string; reveal?: string | null }) {
  const [grants, setGrants] = useState<Grant[]>([]);
  const [trust, setTrustState] = useState<TrustState | null>(null);
  const [apps, setApps] = useState<AppCatalogEntry[]>([]);
  const [filter, setFilter] = useState('');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [showAll, setShowAll] = useState<Record<string, boolean>>({});

  const refresh = () => {
    void listGrants().then(setGrants);
    void getTrust().then(setTrustState);
    void listApps().then(setApps);
  };
  useEffect(refresh, []);

  const flipSkip = async (id: string) => {
    if (!trust) return;
    const next = trust.apps.includes(id) ? trust.apps.filter((a) => a !== id) : [...trust.apps, id];
    setTrustState(await setTrust({ ...trust, apps: next }));
  };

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
        other: rows.filter(
          (g) =>
            g.capability !== 'fs.read' &&
            g.capability !== 'fs.write' &&
            g.capability !== 'origin.read',
        ),
        visible: !q || rows.length > 0 || nameHit,
        isOpen: open[id] ?? (q.length > 0 || revealed || index < GROUPS_OPEN),
        revealed,
      };
    })
    .filter((g) => g.visible);

  const list = (
    groupId: string,
    kind: 'local' | 'sites' | 'other',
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
        <span
          style={{
            padding: '12px 2px 4px',
            fontFamily: 'var(--font-mono)',
            fontSize: 10.5,
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            color: 'var(--dim)',
          }}
        >
          {caption}
          {rows.length > 0 && ` · ${rows.length}`}
        </span>
        {rows.length === 0 && (
          <span style={{ fontSize: 12.5, color: 'var(--dim)', padding: '4px 2px 6px' }}>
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
            className="hs-hovink"
            onClick={() => setShowAll((m) => ({ ...m, [key]: true }))}
            style={{ fontSize: 12, color: 'var(--mut)', padding: '6px 2px', cursor: 'pointer' }}
          >
            Show all ({rows.length})
          </span>
        )}
      </div>
    );
  };

  const body = (g: (typeof groups)[number]) => (
    <>
      {g.entry && !appId && (
        <ToggleRow
          title="Skip approvals"
          sub={`Every action of ${g.name} runs without asking`}
          on={trust?.global || (trust?.apps.includes(g.id) ?? false)}
          onFlip={() => void flipSkip(g.id)}
        />
      )}
      {list(g.id, 'local', 'Local files', g.local, g.revealed, 'No folders or files granted.')}
      {list(
        g.id,
        'sites',
        'Websites',
        g.sites,
        g.revealed,
        'None yet — a site is granted the first time the agent reads it signed in.',
      )}
      {list(g.id, 'other', 'Other', g.other, g.revealed)}
    </>
  );

  if (appId) {
    const g = groups[0];
    return g ? <div style={{ display: 'flex', flexDirection: 'column' }}>{body(g)}</div> : null;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <span
        className="hs-url"
        style={{
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          gap: 7,
          height: 30,
          padding: '0 10px',
          margin: '8px 0 6px',
          borderRadius: 8,
          border: '1px solid var(--tipline)',
          boxSizing: 'border-box',
          maxWidth: 360,
        }}
      >
        <SearchGlyph size={12} style={{ color: 'var(--dim)' }} />
        <input
          className="hs-in hs-urlin"
          placeholder="Filter by app, folder or site"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <span className="hs-urlph hs-ph-icon">Filter by app, folder or site</span>
      </span>
      {groups.length === 0 && (
        <span style={{ fontSize: 13, color: 'var(--mut)', padding: '10px 2px' }}>
          {q ? `Nothing matches “${filter.trim()}”.` : 'Nothing granted yet.'}
        </span>
      )}
      {groups.map((g) => {
        const counts = [
          g.local.length > 0 && `${g.local.length} folder${g.local.length === 1 ? '' : 's'}`,
          g.sites.length > 0 && `${g.sites.length} site${g.sites.length === 1 ? '' : 's'}`,
          g.other.length > 0 && `${g.other.length} other`,
        ].filter(Boolean);
        return (
          <div key={g.id} style={{ display: 'flex', flexDirection: 'column' }}>
            <div
              className="hs-hovbox"
              onClick={() => setOpen((m) => ({ ...m, [g.id]: !g.isOpen }))}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                height: 36,
                margin: '6px -8px 0',
                padding: '0 8px',
                borderRadius: 8,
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
                {g.id === 'chat' ? <Mark width={16} height={12} /> : <PackageGlyph size={16} />}
              </span>
              <span style={{ fontSize: 13.5, fontWeight: 620, color: 'var(--text)' }}>
                {g.name}
              </span>
              <span style={{ fontSize: 12, color: 'var(--mut)' }}>
                {counts.length ? counts.join(' · ') : 'nothing granted'}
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
  const subject = site ? grant.subject.replace(/^https?:\/\//, '') : shortPath(grant.subject);
  const chip: ReactNode = site
    ? 'signed in'
    : grant.capability === 'fs.write'
      ? 'read & write'
      : grant.capability === 'fs.read'
        ? 'read'
        : grant.capability;
  return (
    <div
      className="hs-grantrow hs-setrow"
      data-row={grantRowId(grant)}
      title={grant.label}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        height: 30,
        padding: '0 2px',
        borderBottom: '1px solid var(--line)',
      }}
    >
      <span style={{ display: 'grid', placeItems: 'center', color: 'var(--mut)', flex: 'none' }}>
        {site ? <GlobeGlyph size={14} /> : <FolderGlyph size={14} />}
      </span>
      <span
        style={{
          flex: 1,
          minWidth: 0,
          fontFamily: 'var(--font-mono)',
          fontSize: 12.5,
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
          borderRadius: 6,
          background: 'var(--hov)',
          fontSize: 11,
          color: 'var(--mut)',
          flex: 'none',
        }}
      >
        {chip}
      </span>
      <span style={{ fontSize: 11.5, color: 'var(--dim)', flex: 'none', minWidth: 44 }}>
        {shortDate(grant.createdAt)}
      </span>
      <span className="hs-rowact" style={{ display: 'flex', flex: 'none' }}>
        <SettingsButton label="Revoke" onClick={onRevoke} />
      </span>
    </div>
  );
}
