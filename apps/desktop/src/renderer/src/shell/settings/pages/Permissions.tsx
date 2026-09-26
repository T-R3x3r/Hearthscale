/**
 * The Permissions page: the fence and its setup step, the permission
 * level for every app and per app, and the folders each app may read or
 * change, with a grant control that starts from the OS folder picker.
 * Every fact comes from the platform; a change is one call on the client
 * and the page redraws from the event stream.
 */
import { useCallback, useContext, useEffect, useState } from 'react';
import type {
  AppRecord,
  Grant,
  LevelState,
  PermissionLevel,
  Right,
  SandboxReport,
} from '@hearthscale/contract';
import {
  FolderGlyph,
  HelpTip,
  PermissionLevelControl,
  PlusGlyph,
  SettingsButton,
  SettingsCard,
  SettingsSection,
  Toggle,
  UiIcon,
} from '@hearthscale/ui';
import { AppMark } from '../../AppMark.tsx';
import { client } from '../../../platform.ts';
import { PlatformEvents } from '../../../events.ts';

const LEVEL_HELP = 'How much runs without asking. This covers every app; an app can set its own.';
const FENCE_HELP =
  'What holds a shell command: a fenced command cannot read the keychain or reach the platform. The probe proves both once per start.';

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

/** The profile folder collapses to `~`; a long path keeps its root and
 *  its last two segments. */
function shortPath(path: string): string {
  const sep = path.includes('\\') ? '\\' : '/';
  const parts = path.split(sep).filter(Boolean);
  if (path.length <= 48 || parts.length <= 3) return path;
  return `${parts[0]}${sep}…${sep}${parts.slice(-2).join(sep)}`;
}

function LevelRow({
  app,
  levels,
  onChange,
  helpOpen,
}: {
  /** The app whose level this is, or none for the global level. */
  app?: { id: string; name: string };
  levels: LevelState;
  onChange: (level: PermissionLevel | null) => void;
  helpOpen?: () => void;
}) {
  const own = app ? (levels.apps[app.id] ?? null) : levels.global;
  const inForce = own ?? levels.global;
  const auto = levels.autoUnavailable ? { autoUnavailable: levels.autoUnavailable } : {};
  return (
    <div
      className="hs-setrow"
      data-row={app ? `level-${app.id}` : 'level'}
      style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '13px 18px' }}
    >
      <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: 'var(--fs-md)', color: 'var(--text)' }}>Permission level</span>
          {helpOpen && <HelpTip text={LEVEL_HELP} onOpen={helpOpen} />}
        </span>
        {app && (
          <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--mut)' }}>
            {own === null ? 'Follows the global level' : 'Set for this app'}
          </span>
        )}
      </span>
      {app ? (
        <PermissionLevelControl
          scope="app"
          appName={app.name}
          level={own}
          inForce={inForce}
          {...auto}
          onChange={onChange}
        />
      ) : (
        <PermissionLevelControl
          scope="global"
          level={own}
          inForce={inForce}
          {...auto}
          onChange={onChange}
        />
      )}
    </div>
  );
}

function FenceCard({ report, onSetUp }: { report: SandboxReport; onSetUp: () => void }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    try {
      const outcome = await client.sandbox.setup();
      setNote(outcome.status);
      onSetUp();
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const words = (t: SandboxReport['tries']['keychain']) =>
    t === 'blocked' ? 'blocked' : t === 'reachable' ? 'reachable' : 'untested';
  return (
    <div
      className="hs-setrow"
      data-row="sandbox"
      style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '10px 18px 14px' }}
    >
      <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <span style={{ fontSize: 'var(--fs-row)', color: 'var(--text)' }}>{report.status}</span>
        <HelpTip text={FENCE_HELP} />
      </span>
      <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--mut)' }}>
        Keychain try: {words(report.tries.keychain)}. Platform port try: {words(report.tries.port)}.
      </span>
      {!report.enforced && window.hearthscale.platformName === 'win32' && (
        <SettingsButton
          strong
          label={busy ? 'Waiting for the administrator prompt…' : 'Set up (administrator)'}
          onClick={() => {
            if (!busy) void run();
          }}
        />
      )}
      {note && (
        <span style={{ fontSize: 'var(--fs-body)', color: 'var(--mut)' }}>
          {note} A restart of Hearthscale applies it.
        </span>
      )}
    </div>
  );
}

/** Each right, in the page's words. */
const RIGHT_WORDS: Record<Right, string> = {
  'fs.read': 'read',
  'fs.write': 'read & write',
  'net.host': 'network',
  connector: 'connector tool',
  capability: 'app tool',
  'sessions.spawn': 'subagents',
  'sessions.create': 'start conversations',
  terminal: 'terminal',
  'panel.place': 'panel',
  reader: 'reader',
};

function GrantRow({ grant, onRevoke }: { grant: Grant; onRevoke: () => void }) {
  const chip = RIGHT_WORDS[grant.right];
  return (
    <div
      className="hs-grantrow hs-setrow"
      title={grant.label}
      style={{ display: 'flex', alignItems: 'center' }}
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
        <FolderGlyph size={14} />
      </span>
      <span
        style={{
          flex: 1,
          minWidth: 0,
          fontFamily: 'var(--font-mono)',
          fontSize: 'var(--fs-body)',
          color: 'var(--text)',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {shortPath(grant.subject)}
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
        {grant.session ? ', this session only' : ''}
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

/** A folder picked for one app, waiting for the mode and the press. */
function GrantForm({ app, path, onDone }: { app: string; path: string; onDone: () => void }) {
  const [write, setWrite] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const grant = async () => {
    setBusy(true);
    setError(null);
    try {
      await client.grants.add({
        principal: { kind: 'app', id: app },
        right: write ? 'fs.write' : 'fs.read',
        subject: path,
      });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };
  return (
    <div
      className="hs-setrow"
      style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '10px 18px' }}
    >
      <span
        style={{
          fontFamily: 'var(--font-mono)',
          fontSize: 'var(--fs-body)',
          color: 'var(--text)',
          wordBreak: 'break-all',
        }}
      >
        {path}
      </span>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={{ fontSize: 'var(--fs-body)', color: 'var(--mut)' }}>
          {write ? 'Read and write' : 'Read only'}
        </span>
        <Toggle aria-label="Allow changes" checked={write} onChange={setWrite} disabled={busy} />
        <span style={{ flex: 1 }} />
        <SettingsButton label="Cancel" onClick={onDone} />
        <SettingsButton
          strong
          label={busy ? 'Granting…' : 'Grant access'}
          onClick={() => void grant()}
        />
      </div>
      {error && (
        <span role="alert" style={{ fontSize: 'var(--fs-body)', color: 'var(--warn)' }}>
          {error}
        </span>
      )}
    </div>
  );
}

export function PermissionsPage() {
  const subscribe = useContext(PlatformEvents);
  const [levels, setLevels] = useState<LevelState | null>(null);
  const [grants, setGrants] = useState<Grant[]>([]);
  const [apps, setApps] = useState<AppRecord[]>([]);
  const [report, setReport] = useState<SandboxReport | null>(null);
  const [picked, setPicked] = useState<{ app: string; path: string } | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({});

  const refreshLevels = useCallback(
    () =>
      void client.levels
        .get()
        .then(setLevels)
        .catch(() => {}),
    [],
  );
  const refreshGrants = useCallback(
    () =>
      void client.grants
        .list()
        .then(setGrants)
        .catch(() => {}),
    [],
  );
  const refreshApps = useCallback(
    () =>
      void client.apps
        .list()
        .then(setApps)
        .catch(() => {}),
    [],
  );
  const refreshReport = useCallback(
    () =>
      void client
        .hello()
        .then((hello) => setReport(hello.sandbox))
        .catch(() => {}),
    [],
  );
  useEffect(() => {
    refreshLevels();
    refreshGrants();
    refreshApps();
    refreshReport();
  }, [refreshLevels, refreshGrants, refreshApps, refreshReport]);
  useEffect(
    () =>
      subscribe((event) => {
        if (event.type === 'level.changed') refreshLevels();
        if (event.type === 'grant.changed') refreshGrants();
        if (event.type === 'app.changed') refreshApps();
      }),
    [subscribe, refreshLevels, refreshGrants, refreshApps],
  );

  const setLevel = (app: string | undefined, level: PermissionLevel | null) =>
    void client.levels
      .set(app, level)
      .then(setLevels)
      .catch(() => {});
  const pick = async (app: string) => {
    const path = await window.hearthscale.pickFolder();
    if (path) setPicked({ app, path });
  };

  const holders = [
    ...new Set([
      ...apps.filter((a) => a.state === 'enabled' && a.manifest.agent).map((a) => a.id),
      ...grants
        .filter((g) => g.principal.kind === 'app')
        .map((g) => (g.principal as { id: string }).id),
    ]),
  ].sort();

  return (
    <>
      <span className="hs-settings-title">Permissions</span>
      <SettingsSection first>The fence</SettingsSection>
      {report && <FenceCard report={report} onSetUp={refreshReport} />}

      {levels && <LevelRow levels={levels} onChange={(level) => setLevel(undefined, level)} />}

      <SettingsSection>
        <span data-row="access">Access</span>
      </SettingsSection>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {holders.length === 0 && (
          <span className="hs-setrow hs-settings-note">No app holds any access yet.</span>
        )}
        {holders.map((id) => {
          const app = apps.find((a) => a.id === id);
          const own = grants.filter((g) => g.principal.kind === 'app' && g.principal.id === id);
          const folders = own.filter((g) => g.right === 'fs.read' || g.right === 'fs.write');
          const other = own.filter((g) => g.right !== 'fs.read' && g.right !== 'fs.write');
          const isOpen = open[id] ?? true;
          return (
            <SettingsCard key={id}>
              <div
                className="hs-hovbox hs-settings-card-header"
                onClick={() => setOpen((m) => ({ ...m, [id]: !isOpen }))}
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
                  {app ? <AppMark app={app} size={16} /> : <UiIcon name="app" size={16} />}
                </span>
                <span
                  style={{
                    fontSize: 'var(--fs-md)',
                    fontWeight: 'var(--fw-strong)',
                    color: 'var(--text)',
                  }}
                >
                  {app?.manifest.name ?? id}
                </span>
                <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--mut)' }}>
                  {folders.length
                    ? `${folders.length} folder${folders.length === 1 ? '' : 's'}`
                    : 'no folders granted'}
                </span>
                <span style={{ flex: 1 }} />
              </div>
              {isOpen && (
                <>
                  {levels && app?.manifest.agent && (
                    <LevelRow
                      app={{ id, name: app.manifest.name }}
                      levels={levels}
                      onChange={(level) => setLevel(id, level)}
                    />
                  )}
                  <div className="hs-settings-group">
                    <span className="hs-settings-group-title">Folders</span>
                    {folders.length === 0 && (
                      <span className="hs-settings-note">
                        No folders granted; the app reaches its roots only.
                      </span>
                    )}
                    {folders.map((g) => (
                      <GrantRow
                        key={`${g.right}|${g.subject}|${g.session ?? ''}`}
                        grant={g}
                        onRevoke={() =>
                          void client.grants
                            .revoke(g)
                            .then(refreshGrants)
                            .catch(() => {})
                        }
                      />
                    ))}
                    {picked?.app === id ? (
                      <GrantForm
                        app={id}
                        path={picked.path}
                        onDone={() => {
                          setPicked(null);
                          refreshGrants();
                        }}
                      />
                    ) : (
                      <div className="hs-setrow hs-settings-actions">
                        <SettingsButton
                          icon={<PlusGlyph size={13} />}
                          label="Grant a folder"
                          onClick={() => void pick(id)}
                        />
                      </div>
                    )}
                  </div>
                  {other.length > 0 && (
                    <div className="hs-settings-group">
                      <span className="hs-settings-group-title">Other</span>
                      {other.map((g) => (
                        <GrantRow
                          key={`${g.right}|${g.subject}|${g.session ?? ''}`}
                          grant={g}
                          onRevoke={() =>
                            void client.grants
                              .revoke(g)
                              .then(refreshGrants)
                              .catch(() => {})
                          }
                        />
                      ))}
                    </div>
                  )}
                </>
              )}
            </SettingsCard>
          );
        })}
      </div>
    </>
  );
}
