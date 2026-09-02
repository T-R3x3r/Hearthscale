/**
 * Settings: a large glass modal over the whole app — no scrim, the sheet's
 * frost is the separation. A nav column (core pages, then one page per
 * app) beside full-width content rows. Clicking outside dismisses.
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { isPlugin } from '@hearthscale/contract';
import type {
  AppCatalogEntry,
  ConnectorInfo,
  Grant,
  GrantCapability,
  SandboxCapabilities,
  TierBundle,
  TrustState,
} from '@hearthscale/contract';
import {
  ClockIcon,
  CloseGlyph,
  GearGlyph,
  KeyboardGlyph,
  LockClosedGlyph,
  Mark,
  PackageGlyph,
  PaletteGlyph,
  PlugGlyph,
  SearchGlyph,
} from '@hearthscale/ui';
import {
  addGrant,
  connectorAction,
  disableApp,
  enableApp,
  getHello,
  getTrust,
  listApps,
  listConnectors,
  listGrants,
  listReaderClaims,
  listSchedules,
  promoteReader,
  removeConnector,
  request,
  revokeGrant,
  setTrust,
  upsertConnector,
  type ReaderClaim,
  type ScheduleRow,
} from '../api.ts';
import { applyAppearance, useAppearance } from '../appearance.tsx';

type PageId = string;

const CORE_PAGES: { id: PageId; name: string; icon: ReactNode }[] = [
  { id: 'general', name: 'General', icon: <GearGlyph size={14} /> },
  { id: 'appearance', name: 'Appearance', icon: <PaletteGlyph size={14} /> },
  { id: 'permissions', name: 'Permissions', icon: <LockClosedGlyph size={14} /> },
  { id: 'schedules', name: 'Schedules', icon: <ClockIcon size={14} /> },
  { id: 'keys', name: 'Keybindings', icon: <KeyboardGlyph size={14} /> },
  { id: 'providers', name: 'Providers', icon: <PackageGlyph size={14} /> },
  { id: 'connectors', name: 'Connectors', icon: <PlugGlyph size={14} /> },
];

const KEY_ROWS = [
  { a: 'Toggle sidebar', k: 'Ctrl+B' },
  { a: 'Toggle panel', k: 'Ctrl+.' },
  { a: 'New browser tab', k: 'Ctrl+T' },
  { a: 'Open file', k: 'Ctrl+P' },
  { a: 'Send message', k: 'Enter' },
  { a: 'New line', k: 'Shift+Enter' },
];

function readTogs(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem('shell:toggles') ?? '{}') as Record<string, boolean>;
  } catch {
    return {};
  }
}

const TOG_DEFAULTS: Record<string, boolean> = {
  launch: false,
  minimized: false,
  updates: true,
};

export function SettingsModal({
  apps,
  bundle,
  initialPage,
  onClose,
  onAppsChanged,
}: {
  apps: AppCatalogEntry[];
  bundle: TierBundle | null;
  /** The page the modal opens on; an app row names its own. */
  initialPage?: PageId;
  onClose: () => void;
  onAppsChanged: () => void;
}) {
  const [page, setPage] = useState<PageId>(initialPage ?? 'general');
  const [togs, setTogs] = useState<Record<string, boolean>>(readTogs);
  const [consentFor, setConsentFor] = useState<AppCatalogEntry | null>(null);

  const flip = (k: string) => {
    const next = { ...togs, [k]: !(togs[k] ?? TOG_DEFAULTS[k] ?? false) };
    setTogs(next);
    localStorage.setItem('shell:toggles', JSON.stringify(next));
  };

  const appearance = useAppearance();
  const themes = window.hearthscale.listThemes();
  const isLight = (appearance.theme?.base ?? appearance.scheme) === 'light';

  const toggle = async (entry: AppCatalogEntry, enabled: boolean) => {
    if (enabled) {
      // The enable card is the consent: every capability line, then one act.
      setConsentFor(entry);
      return;
    }
    await disableApp(entry.manifest.id);
    onAppsChanged();
  };

  const cloudProviders = [
    ...new Set(
      (bundle?.models ?? [])
        .filter((m) => m.location === 'cloud')
        .map((m) => m.id.split(':')[1]?.split('/')[0] ?? 'provider'),
    ),
  ];
  const localCount = (bundle?.models ?? []).filter((m) => !m.location).length;

  const app = apps.find((a) => `p-${a.manifest.id}` === page) ?? null;

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 60,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '56px 0 44px',
        boxSizing: 'border-box',
      }}
    >
      <div
        className="hs-menu"
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'relative',
          width: '62%',
          minWidth: 760,
          maxWidth: 1180,
          aspectRatio: '3/2',
          maxHeight: '100%',
          borderRadius: 12,
          background: 'var(--tipbg)',
          backdropFilter: 'blur(24px) saturate(1.4)',
          WebkitBackdropFilter: 'blur(24px) saturate(1.4)',
          border: '1px solid var(--tipline)',
          boxShadow: 'inset 0 1px 0 var(--glossline),0 18px 48px rgba(0,0,0,.25)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <span
          style={{
            position: 'absolute',
            top: 0,
            left: '9%',
            right: '9%',
            height: 1,
            background: 'linear-gradient(90deg,transparent,var(--glimmer) 50%,transparent)',
            pointerEvents: 'none',
            zIndex: 2,
          }}
        />
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 9,
            height: 46,
            flex: 'none',
            padding: '0 10px 0 16px',
            borderBottom: '1px solid var(--tipline)',
          }}
        >
          <span
            style={{
              display: 'grid',
              placeItems: 'center',
              width: 20,
              height: 20,
              color: 'var(--text)',
            }}
          >
            <GearGlyph size={17} />
          </span>
          <span style={{ fontSize: 14.5, fontWeight: 620, color: 'var(--text)' }}>Settings</span>
          <span style={{ flex: 1 }} />
          <span
            onClick={onClose}
            className="hs-hovbox-ink"
            style={{
              display: 'grid',
              placeItems: 'center',
              width: 28,
              height: 28,
              borderRadius: 6,
              color: 'var(--dim)',
              cursor: 'pointer',
            }}
          >
            <CloseGlyph size={11} />
          </span>
        </div>

        <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
          <div
            className="hs-scroll"
            style={{
              width: 192,
              flex: 'none',
              padding: '18px 10px 18px 14px',
              borderRight: '1px solid var(--tipline)',
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
              overflow: 'hidden auto',
            }}
          >
            <span
              className="hs-url"
              style={{
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                gap: 7,
                height: 30,
                padding: '0 10px',
                borderRadius: 8,
                border: '1px solid var(--tipline)',
                margin: '0 4px 10px 0',
                flex: 'none',
                boxSizing: 'border-box',
              }}
            >
              <span
                className="hs-urlgo"
                style={{
                  display: 'grid',
                  placeItems: 'center',
                  width: 12,
                  height: 12,
                  color: 'var(--dim)',
                  flex: 'none',
                }}
              >
                <SearchGlyph size={12} />
              </span>
              <input className="hs-in hs-urlin" placeholder="Search" />
              <span className="hs-urlph hs-ph-icon">Search</span>
            </span>
            <span
              style={{ padding: '0 10px 5px', fontSize: 12, fontWeight: 620, color: 'var(--text)' }}
            >
              Settings
            </span>
            {CORE_PAGES.map((p) => (
              <NavRow
                key={p.id}
                icon={p.icon}
                name={p.name}
                selected={page === p.id}
                onClick={() => setPage(p.id)}
              />
            ))}
            <NavHeader>Apps</NavHeader>
            {apps
              .filter((a) => !isPlugin(a.manifest))
              .map((a) => (
                <NavRow
                  key={a.manifest.id}
                  icon={
                    a.manifest.id === 'chat' ? (
                      <Mark width={14} height={11} />
                    ) : (
                      <PackageGlyph size={14} />
                    )
                  }
                  name={a.manifest.name}
                  selected={page === `p-${a.manifest.id}`}
                  onClick={() => setPage(`p-${a.manifest.id}`)}
                />
              ))}
            {apps.some((a) => isPlugin(a.manifest)) && (
              <>
                <NavHeader>Plugins</NavHeader>
                {apps
                  .filter((a) => isPlugin(a.manifest))
                  .map((a) => (
                    <NavRow
                      key={a.manifest.id}
                      icon={<PlugGlyph size={14} />}
                      name={a.manifest.name}
                      selected={page === `p-${a.manifest.id}`}
                      onClick={() => setPage(`p-${a.manifest.id}`)}
                    />
                  ))}
              </>
            )}
          </div>

          <div
            className="hs-scroll"
            style={{ flex: 1, minWidth: 0, overflow: 'hidden auto', padding: '30px 40px 36px' }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              {page === 'general' && (
                <>
                  <PageTitle title="General" sub="Behavior of the desktop client." />
                  <ToggleRow
                    n="Launch at startup"
                    d="Start Hearthscale when you log in"
                    on={togs.launch ?? TOG_DEFAULTS.launch}
                    onFlip={() => flip('launch')}
                  />
                  <ToggleRow
                    n="Start minimized"
                    d="Open in the tray without a window"
                    on={togs.minimized ?? TOG_DEFAULTS.minimized}
                    onFlip={() => flip('minimized')}
                  />
                  <ToggleRow
                    n="Automatic updates"
                    d="Install updates in the background"
                    on={togs.updates ?? TOG_DEFAULTS.updates}
                    onFlip={() => flip('updates')}
                  />
                </>
              )}

              {page === 'permissions' && <PermissionsPage />}
              {page === 'schedules' && <SchedulesPage />}

              {page === 'appearance' && (
                <>
                  <PageTitle
                    title="Appearance"
                    sub="Mode and themes — a theme restyles the whole shell by swapping token values."
                  />
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 14,
                      padding: '13px 2px',
                      borderBottom: '1px solid var(--tipline)',
                    }}
                  >
                    <span style={{ flex: 1, fontSize: 13.5, color: 'var(--text)' }}>Mode</span>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <ModeChip
                        label="Dark"
                        selected={!isLight}
                        onClick={() => applyAppearance('dark', appearance.theme?.name ?? null)}
                      />
                      <ModeChip
                        label="Light"
                        selected={isLight}
                        onClick={() => applyAppearance('light', appearance.theme?.name ?? null)}
                      />
                    </div>
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 14,
                      padding: '13px 2px',
                      borderBottom: '1px solid var(--tipline)',
                    }}
                  >
                    <span style={{ flex: 1, fontSize: 13.5, color: 'var(--text)' }}>Theme</span>
                    <div
                      style={{
                        display: 'flex',
                        gap: 8,
                        flexWrap: 'wrap',
                        justifyContent: 'flex-end',
                      }}
                    >
                      <ModeChip
                        label="Hearthscale"
                        selected={!appearance.theme}
                        onClick={() => applyAppearance(isLight ? 'light' : 'dark', null)}
                      />
                      {themes.map((t) => (
                        <ModeChip
                          key={t}
                          label={t}
                          selected={appearance.theme?.name === t}
                          onClick={() => applyAppearance(isLight ? 'light' : 'dark', t)}
                        />
                      ))}
                      <span
                        style={{
                          padding: '7px 14px',
                          borderRadius: 8,
                          border: '1px dashed var(--cardb)',
                          fontSize: 12.5,
                          color: 'var(--dim)',
                          cursor: 'pointer',
                        }}
                      >
                        + community theme
                      </span>
                    </div>
                  </div>
                </>
              )}

              {page === 'keys' && (
                <>
                  <PageTitle
                    title="Keybindings"
                    sub="Shortcuts across the shell. Apps can register their own."
                  />
                  {KEY_ROWS.map((k) => (
                    <div
                      key={k.a}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 14,
                        padding: '12px 2px',
                        borderBottom: '1px solid var(--tipline)',
                      }}
                    >
                      <span style={{ flex: 1, fontSize: 13.5, color: 'var(--text)' }}>{k.a}</span>
                      <span
                        style={{
                          padding: '2px 7px',
                          borderRadius: 6,
                          background: 'var(--hov)',
                          fontSize: 11.5,
                          color: 'var(--mut)',
                          flex: 'none',
                        }}
                      >
                        {k.k}
                      </span>
                    </div>
                  ))}
                </>
              )}

              {page === 'providers' && (
                <>
                  <PageTitle
                    title="Providers"
                    sub="Where models come from — local runtime and installed providers."
                  />
                  <InfoRow
                    n="This device"
                    d="Local runtime — models run on your hardware"
                    s={
                      bundle
                        ? `${localCount} model${localCount === 1 ? '' : 's'} installed`
                        : 'Not reachable'
                    }
                  />
                  {cloudProviders.map((p) => (
                    <InfoRow key={p} n={p} d="Cloud models in the picker" s="Connected" />
                  ))}
                </>
              )}

              {page === 'connectors' && <ConnectorsPage />}

              {app && (
                <>
                  <PageTitle
                    title={app.manifest.name}
                    sub={
                      app.manifest.description ??
                      (isPlugin(app.manifest)
                        ? 'A plugin other apps can use.'
                        : 'An installed app.')
                    }
                  />
                  {isPlugin(app.manifest) && app.manifest.publishes && (
                    <span style={{ fontSize: 12.5, color: 'var(--mut)', margin: '0 0 8px' }}>
                      A plugin: no window of its own. It publishes the{' '}
                      <span style={{ fontFamily: 'var(--font-mono)' }}>
                        {app.manifest.publishes.connector}
                      </span>{' '}
                      connector that your apps bind to.
                    </span>
                  )}
                  {app.state === 'needs-review' && (
                    <div
                      style={{
                        margin: '4px 0 10px',
                        padding: '12px 14px',
                        borderRadius: 10,
                        border: '1px dashed var(--cardb)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      <span style={{ fontSize: 13, color: 'var(--text)' }}>
                        This app asks for more than you approved:
                      </span>
                      <ul
                        style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: 'var(--text)' }}
                      >
                        {(app.review ?? []).map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                      </ul>
                      <span
                        className="hs-glassbtn hs-hovink"
                        onClick={() => void enableApp(app.manifest.id).then(onAppsChanged)}
                        style={{
                          alignSelf: 'flex-start',
                          padding: '5px 12px',
                          borderRadius: 8,
                          fontSize: 12,
                          cursor: 'pointer',
                          userSelect: 'none',
                        }}
                      >
                        Accept and enable
                      </span>
                    </div>
                  )}
                  {app.error && (
                    <span style={{ fontSize: 12.5, color: 'var(--bad)', margin: '2px 0 8px' }}>
                      {app.error}
                    </span>
                  )}
                  <ToggleRow
                    n="Enabled"
                    d={`Version ${app.manifest.version}`}
                    on={app.state === 'enabled'}
                    onFlip={() => void toggle(app, app.state !== 'enabled')}
                  />
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {consentFor && (
        <div
          onClick={(e) => {
            e.stopPropagation();
            setConsentFor(null);
          }}
          style={{ position: 'fixed', inset: 0, zIndex: 70, display: 'grid', placeItems: 'center' }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 440,
              maxWidth: 'calc(100% - 48px)',
              borderRadius: 12,
              background: 'var(--tipbg)',
              backdropFilter: 'blur(24px) saturate(1.4)',
              WebkitBackdropFilter: 'blur(24px) saturate(1.4)',
              border: '1px solid var(--tipline)',
              boxShadow: 'inset 0 1px 0 var(--glossline),0 18px 48px rgba(0,0,0,.25)',
              padding: '16px 18px 18px',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <span style={{ fontSize: 14, fontWeight: 620, color: 'var(--text)' }}>
              Enable {consentFor.manifest.name}?
            </span>
            <span style={{ fontSize: 12.5, color: 'var(--mut)' }}>This app asks for:</span>
            <ul
              style={{
                margin: 0,
                paddingLeft: 18,
                fontSize: 12.5,
                color: 'var(--text)',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              {disclosureLines(consentFor).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
              <span
                className="hs-glassbtn"
                onClick={() => setConsentFor(null)}
                style={{
                  padding: '5px 14px',
                  borderRadius: 8,
                  fontSize: 12.5,
                  color: 'var(--text)',
                  cursor: 'pointer',
                  userSelect: 'none',
                }}
              >
                Cancel
              </span>
              <span
                onClick={() => {
                  const entry = consentFor;
                  setConsentFor(null);
                  void enableApp(entry.manifest.id).then(onAppsChanged);
                }}
                style={{
                  padding: '5px 16px',
                  borderRadius: 8,
                  fontSize: 12.5,
                  fontWeight: 600,
                  color: '#241505',
                  cursor: 'pointer',
                  userSelect: 'none',
                  background:
                    'radial-gradient(95% 130% at 50% 96%,#fff3c4 0%,#ffd77e 22%,#ffab38 48%,#ef8409 72%,#cf6404 100%)',
                  boxShadow:
                    'inset 0 0 0 1px rgba(255,255,255,.22),inset 0 1.5px 0 rgba(255,255,255,.6),0 2px 8px rgba(240,138,18,.35)',
                }}
              >
                Enable
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** The enable card's capability lines: every consented fact in words the
 *  card cannot suppress. */
function disclosureLines(entry: AppCatalogEntry): string[] {
  const m = entry.manifest;
  const gb = (bytes: number) => `${(bytes / 1e9).toFixed(1)} GB`;
  const capability: Record<string, string> = {
    exec: 'Runs programs on this computer',
    addons: 'Loads native code',
    worker: 'Runs worker threads',
    secrets: 'Keeps its own secrets in the system keychain',
    sessions: 'Reads and continues its own sessions',
    'sessions.spawn': 'Starts sessions in another app',
    scheduler: 'Runs on a schedule',
    heartbeat: 'Checks in on idle sessions',
    notifications: 'Sends notifications',
    readers: 'Reads file formats for other apps',
  };
  return [
    ...(m.disclosures.network ?? []).map((n) => `Talks to the network: ${n}`),
    ...(m.disclosures.pathsOutsideDataRoot ?? []).map((f) => `Reads files under: ${f}`),
    ...(m.uses ?? []).flatMap((u) => (capability[u] ? [capability[u]] : [])),
    ...(m.tools ?? [])
      .filter((t) => t.mutating || t.outbound)
      .map(
        (t) =>
          `Tool "${t.name}" ${[t.mutating && 'changes things', t.outbound && 'sends data out']
            .filter(Boolean)
            .join(' and ')}`,
      ),
    ...(m.contributes?.schedules ?? []).map((s) => `Runs on a schedule: ${s.spec}`),
    ...(m.models ?? []).map((model) => `Downloads a model: ${model.id} (${gb(model.bytes)})`),
    ...(m.providers ?? []).map((p) => `Offers a cloud model provider: ${p.baseUrl}`),
    ...(entry.ui
      ? ['Runs code in the app window', "Can draw windows that look like Hearthscale's"]
      : []),
  ];
}

/** The skip and the durable grants: what runs without asking, and for
 *  whom. The picker browses the platform machine's filesystem through
 *  `/fs/list`, so it works unchanged against a remote platform. */
/** Renders a stored spec for a reader: a heartbeat's synthesized
 *  `@every <ms>` shows as a plain interval; a cron expression shows as
 *  written, with its time zone. */
function describeSpec(row: ScheduleRow): string {
  if (row.spec.startsWith('@every ')) {
    const ms = Number(row.spec.slice(7));
    const mins = Math.round(ms / 60_000);
    if (mins >= 60 && mins % 60 === 0) return `every ${mins / 60}h`;
    if (mins >= 1) return `every ${mins}m`;
    return `every ${Math.round(ms / 1000)}s`;
  }
  return row.timezone ? `${row.spec} (${row.timezone})` : row.spec;
}

/** The scheduler and heartbeat list (§7.9): every declared and created
 *  trigger, read-only — the core owns the timer and the app owns its
 *  triggers. */
function SchedulesPage() {
  const [rows, setRows] = useState<ScheduleRow[]>([]);
  useEffect(() => {
    void listSchedules().then(setRows);
  }, []);

  return (
    <>
      <PageTitle
        title="Schedules"
        sub="What runs on a timer, even with no window open. The result arrives as a notification."
      />
      {rows.length === 0 && (
        <span style={{ fontSize: 13, color: 'var(--mut)', padding: '10px 2px' }}>
          No schedules yet.
        </span>
      )}
      {rows.map((row) => (
        <div
          key={row.id}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            padding: '11px 2px',
            borderBottom: '1px solid var(--tipline)',
          }}
        >
          <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
            <span style={{ fontSize: 13, color: 'var(--text)' }}>
              {row.app}
              {row.heartbeat ? ' · heartbeat' : ''}
            </span>
            <span
              style={{
                fontSize: 12,
                color: 'var(--mut)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {row.prompt}
            </span>
            {row.lastFiredAt && (
              <span style={{ fontSize: 11.5, color: 'var(--mut)' }}>
                last ran {new Date(row.lastFiredAt).toLocaleString()}
              </span>
            )}
          </span>
          <span
            style={{
              fontSize: 12,
              color: 'var(--mut)',
              fontFamily: 'var(--font-mono)',
              flex: 'none',
            }}
          >
            {describeSpec(row)}
          </span>
        </div>
      ))}
    </>
  );
}

function PermissionsPage() {
  const [trust, setTrustState] = useState<TrustState | null>(null);
  const [grants, setGrants] = useState<Grant[]>([]);
  const [apps, setApps] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [sandbox, setSandbox] = useState<SandboxCapabilities | null>(null);
  const [setupBusy, setSetupBusy] = useState(false);
  const [setupNote, setSetupNote] = useState<string | null>(null);

  const refresh = () => {
    void getTrust().then(setTrustState);
    void listGrants().then(setGrants);
    void listApps().then((catalog) =>
      setApps(catalog.filter((a) => a.state === 'enabled').map((a) => a.manifest.id)),
    );
    void getHello()
      .then((hello) => setSandbox(hello.sandbox ?? null))
      .catch(() => {});
  };
  useEffect(refresh, []);

  const enforced = sandbox?.fsWrite === 'enforced' && sandbox.net === 'enforced';
  const runSetup = async () => {
    setSetupBusy(true);
    const outcome = await window.hearthscale.sandboxSetup();
    setSetupNote(outcome.status);
    setSetupBusy(false);
    refresh();
  };

  const flipGlobal = async () => {
    if (!trust) return;
    setTrustState(await setTrust({ ...trust, global: !trust.global }));
  };
  const flipApp = async (id: string) => {
    if (!trust) return;
    const apps = trust.apps.includes(id) ? trust.apps.filter((a) => a !== id) : [...trust.apps, id];
    setTrustState(await setTrust({ ...trust, apps }));
  };

  return (
    <>
      <PageTitle
        title="Permissions"
        sub="What runs without asking. Every silent call is still recorded."
      />
      <span style={{ fontSize: 15, fontWeight: 620, color: 'var(--text)', margin: '4px 0 2px' }}>
        The sandbox
      </span>
      {sandbox && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            padding: '10px 2px 14px',
            borderBottom: '1px solid var(--tipline)',
          }}
        >
          <span style={{ fontSize: 13, color: 'var(--text)' }}>{sandbox.status}</span>
          <span style={{ fontSize: 12, color: 'var(--mut)' }}>
            reads {sandbox.fsRead} · writes {sandbox.fsWrite} · network {sandbox.net} · processes{' '}
            {sandbox.process}
          </span>
          {!enforced && (
            <span
              className="hs-glassbtn hs-hovink"
              onClick={() => {
                if (!setupBusy) void runSetup();
              }}
              style={{
                alignSelf: 'flex-start',
                padding: '5px 14px',
                borderRadius: 8,
                fontSize: 12.5,
                fontWeight: 600,
                cursor: 'pointer',
                userSelect: 'none',
                marginTop: 4,
              }}
            >
              {setupBusy ? 'Waiting for the administrator prompt…' : 'Set up (administrator)'}
            </span>
          )}
          {setupNote && (
            <span style={{ fontSize: 12.5, color: 'var(--mut)' }}>
              {setupNote} A restart of Hearthscale applies it.
            </span>
          )}
        </div>
      )}

      <ToggleRow
        n="Skip approvals for every app"
        d={
          enforced
            ? 'Every mutating and outbound action runs without asking — including shell commands'
            : 'Every mutating and outbound action runs without asking — on this machine that includes unsandboxed shell commands'
        }
        on={trust?.global ?? false}
        onFlip={() => void flipGlobal()}
      />
      {apps.map((id) => (
        <ToggleRow
          key={id}
          n={`Skip approvals for ${id}`}
          d={`Every action of ${id} runs without asking`}
          on={trust?.global || (trust?.apps.includes(id) ?? false)}
          onFlip={() => void flipApp(id)}
        />
      ))}

      <span style={{ fontSize: 15, fontWeight: 620, color: 'var(--text)', margin: '22px 0 2px' }}>
        Folders and files
      </span>
      <span style={{ fontSize: 12.5, color: 'var(--mut)', marginBottom: 6 }}>
        Durable grants you created. A grant covers the path and everything under it.
      </span>
      {grants.length === 0 && (
        <span style={{ fontSize: 13, color: 'var(--mut)', padding: '10px 2px' }}>
          Nothing granted yet.
        </span>
      )}
      {grants.map((g) => (
        <div
          key={`${JSON.stringify(g.principal)}|${g.capability}|${g.subject}`}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            padding: '11px 2px',
            borderBottom: '1px solid var(--tipline)',
          }}
        >
          <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
            <span
              style={{
                fontSize: 13,
                color: 'var(--text)',
                fontFamily: 'var(--font-mono)',
                wordBreak: 'break-all',
              }}
            >
              {g.subject}
            </span>
            <span style={{ fontSize: 12, color: 'var(--mut)' }}>
              {g.capability === 'fs.write' ? 'read and write' : 'read'} ·{' '}
              {g.principal.kind === 'app' ? g.principal.id : g.principal.kind}
            </span>
          </span>
          <span
            className="hs-glassbtn"
            onClick={() => void revokeGrant(g).then(refresh)}
            style={{
              padding: '4px 12px',
              borderRadius: 8,
              fontSize: 12,
              color: 'var(--text)',
              cursor: 'pointer',
              userSelect: 'none',
              flex: 'none',
            }}
          >
            Revoke
          </span>
        </div>
      ))}
      <div style={{ padding: '12px 2px' }}>
        {picking ? (
          <FolderPicker
            apps={apps}
            onDone={() => {
              setPicking(false);
              refresh();
            }}
            onCancel={() => setPicking(false)}
          />
        ) : (
          <span
            className="hs-glassbtn hs-hovink"
            onClick={() => setPicking(true)}
            style={{
              padding: '6px 14px',
              borderRadius: 8,
              fontSize: 12.5,
              color: 'var(--text)',
              cursor: 'pointer',
              userSelect: 'none',
            }}
          >
            Grant a folder…
          </span>
        )}
      </div>

      <ReadersSection />
    </>
  );
}

/** File-format readers apps contribute, and which app is promoted to serve
 *  every app's reads of an extension (§7.10). A reader serves only its own
 *  app until promoted here; promotion is revocable. */
function ReadersSection() {
  const [claims, setClaims] = useState<ReaderClaim[]>([]);
  const refresh = () => void listReaderClaims().then(setClaims);
  useEffect(refresh, []);

  if (claims.length === 0) return null;
  return (
    <>
      <span style={{ fontSize: 15, fontWeight: 620, color: 'var(--text)', margin: '22px 0 2px' }}>
        File readers
      </span>
      <span style={{ fontSize: 12.5, color: 'var(--mut)', marginBottom: 6 }}>
        An app reads its own files with its reader. Promote one to read an extension for every app.
      </span>
      {claims.map((claim) => (
        <div
          key={claim.ext}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            padding: '11px 2px',
            borderBottom: '1px solid var(--tipline)',
          }}
        >
          <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
            <span style={{ fontSize: 13, color: 'var(--text)', fontFamily: 'var(--font-mono)' }}>
              {claim.ext}
            </span>
            <span style={{ fontSize: 12, color: 'var(--mut)' }}>
              {claim.promoted
                ? `${claim.promoted} serves every app`
                : `${claim.apps.join(', ')} — own reads only`}
            </span>
          </span>
          <select
            value={claim.promoted ?? ''}
            onChange={(e) => void promoteReader(claim.ext, e.target.value || null).then(refresh)}
            style={{
              padding: '4px 10px',
              borderRadius: 8,
              fontSize: 12,
              background: 'var(--glass)',
              color: 'var(--text)',
              border: '1px solid var(--tipline)',
              flex: 'none',
            }}
          >
            <option value="">Own reads only</option>
            {claim.apps.map((app) => (
              <option key={app} value={app}>
                {app} serves every app
              </option>
            ))}
          </select>
        </div>
      ))}
    </>
  );
}

/** Browses the platform machine's own disk; the chosen path is validated
 *  there, never on this machine. */
function FolderPicker({
  apps,
  onDone,
  onCancel,
}: {
  apps: string[];
  onDone: () => void;
  onCancel: () => void;
}) {
  const [listing, setListing] = useState<{ path: string; root: string; dirs: string[] } | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [app, setApp] = useState(apps[0] ?? 'chat');

  const load = (path?: string) => {
    void request(`/fs/list${path ? `?path=${encodeURIComponent(path)}` : ''}`)
      .then(async (res) => {
        const body = (await res.json()) as {
          path: string;
          root: string;
          dirs: string[];
          error?: string;
        };
        if (!res.ok) setError(body.error ?? 'could not list');
        else {
          setError(null);
          setListing(body);
        }
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  };
  useEffect(() => load(), []);

  const up = () => {
    if (!listing) return;
    const parent = listing.path.replace(/[\\/][^\\/]+[\\/]?$/, '');
    load(parent.length < listing.root.length ? listing.root : parent);
  };

  const grant = async (capability: GrantCapability) => {
    if (!listing) return;
    await addGrant(listing.path, capability, app);
    onDone();
  };

  return (
    <div
      style={{
        border: '1px solid var(--tipline)',
        borderRadius: 10,
        padding: '10px 12px',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span
          className="hs-glassbtn"
          onClick={up}
          style={{
            padding: '3px 10px',
            borderRadius: 6,
            fontSize: 12,
            cursor: 'pointer',
            userSelect: 'none',
            flex: 'none',
          }}
        >
          Up
        </span>
        <span
          style={{
            fontSize: 12,
            fontFamily: 'var(--font-mono)',
            color: 'var(--text)',
            wordBreak: 'break-all',
          }}
        >
          {listing?.path ?? '…'}
        </span>
      </div>
      {error && <span style={{ fontSize: 12, color: 'var(--bad)' }}>{error}</span>}
      <div
        className="hs-scroll"
        style={{
          maxHeight: 180,
          overflow: 'hidden auto',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {(listing?.dirs ?? []).map((d) => (
          <span
            key={d}
            className="hs-hovbox-ink"
            onClick={() =>
              listing &&
              load(
                `${listing.path.replace(/[\\/]$/, '')}${listing.path.includes('\\') ? '\\' : '/'}${d}`,
              )
            }
            style={{
              padding: '4px 8px',
              borderRadius: 6,
              fontSize: 12.5,
              color: 'var(--mut)',
              cursor: 'pointer',
              userSelect: 'none',
            }}
          >
            {d}
          </span>
        ))}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        {apps.length > 1 && (
          <select
            className="hs-in"
            value={app}
            onChange={(e) => setApp(e.target.value)}
            style={{
              fontSize: 12,
              background: 'var(--hov)',
              border: '1px solid var(--tipline)',
              borderRadius: 6,
              color: 'var(--text)',
              padding: '3px 6px',
            }}
          >
            {apps.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        )}
        <span style={{ flex: 1 }} />
        <span
          className="hs-glassbtn"
          onClick={onCancel}
          style={{
            padding: '4px 12px',
            borderRadius: 8,
            fontSize: 12,
            cursor: 'pointer',
            userSelect: 'none',
          }}
        >
          Cancel
        </span>
        <span
          className="hs-glassbtn"
          onClick={() => void grant('fs.read')}
          style={{
            padding: '4px 12px',
            borderRadius: 8,
            fontSize: 12,
            cursor: 'pointer',
            userSelect: 'none',
          }}
        >
          Allow read
        </span>
        <span
          className="hs-glassbtn hs-hovink"
          onClick={() => void grant('fs.write')}
          style={{
            padding: '4px 12px',
            borderRadius: 8,
            fontSize: 12,
            fontWeight: 600,
            cursor: 'pointer',
            userSelect: 'none',
          }}
        >
          Allow read &amp; write
        </span>
      </div>
    </div>
  );
}

/** A section label in the settings nav column. */
function NavHeader({ children }: { children: ReactNode }) {
  return (
    <span style={{ padding: '10px 10px 5px', fontSize: 12, fontWeight: 620, color: 'var(--text)' }}>
      {children}
    </span>
  );
}

function NavRow({
  icon,
  name,
  selected,
  onClick,
}: {
  icon: ReactNode;
  name: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <div
      className="hs-mitem hs-hovbox-ink"
      data-sel={selected ? 'true' : 'false'}
      onClick={onClick}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        height: 31,
        padding: '0 10px',
        borderRadius: 6,
        fontSize: 13.5,
        color: 'var(--mut)',
        cursor: 'pointer',
        userSelect: 'none',
        flex: 'none',
      }}
    >
      <span style={{ display: 'grid', placeItems: 'center', width: 14, height: 14, flex: 'none' }}>
        {icon}
      </span>
      {name}
    </div>
  );
}

function PageTitle({ title, sub }: { title: string; sub: string }) {
  return (
    <>
      <span style={{ fontSize: 18, fontWeight: 620, color: 'var(--text)' }}>{title}</span>
      <span style={{ fontSize: 13, color: 'var(--mut)', marginBottom: 14 }}>{sub}</span>
    </>
  );
}

function ToggleRow({
  n,
  d,
  on,
  onFlip,
}: {
  n: string;
  d: string;
  on: boolean;
  onFlip: () => void;
}) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        padding: '13px 2px',
        borderBottom: '1px solid var(--tipline)',
      }}
    >
      <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontSize: 13.5, color: 'var(--text)' }}>{n}</span>
        <span style={{ fontSize: 12, color: 'var(--mut)' }}>{d}</span>
      </span>
      <span className="hs-tog" data-on={on ? 'true' : 'false'} onClick={onFlip}>
        <i />
      </span>
    </div>
  );
}

function ModeChip({
  label,
  selected,
  onClick,
}: {
  label: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <span
      onClick={onClick}
      style={{
        padding: '7px 14px',
        borderRadius: 8,
        background: selected ? 'var(--hov)' : undefined,
        border: `1px solid ${selected ? 'var(--accent)' : 'var(--cardb)'}`,
        fontSize: 12.5,
        fontWeight: selected ? 600 : undefined,
        color: selected ? 'var(--text)' : 'var(--mut)',
        cursor: 'pointer',
        userSelect: 'none',
      }}
    >
      {label}
    </span>
  );
}

function InfoRow({ n, d, s }: { n: string; d: string; s: string }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        padding: '13px 2px',
        borderBottom: '1px solid var(--tipline)',
      }}
    >
      <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontSize: 13.5, color: 'var(--text)' }}>{n}</span>
        <span style={{ fontSize: 12, color: 'var(--mut)' }}>{d}</span>
      </span>
      <span style={{ fontSize: 12, color: 'var(--mut)' }}>{s}</span>
    </div>
  );
}

/** The connector registry: install once here, grant per app on the bind
 *  card. States, pending tools, the login relay and the add form. */
function ConnectorsPage() {
  const [connectors, setConnectors] = useState<ConnectorInfo[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [draft, setDraft] = useState({
    id: '',
    kind: 'stdio' as 'stdio' | 'http',
    command: '',
    url: '',
    secretVar: '',
    secretValue: '',
  });

  const refresh = () =>
    void listConnectors()
      .then(setConnectors)
      .catch(() => {});
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 2000);
    return () => clearInterval(timer);
  }, []);

  const act = async (id: string, run: () => Promise<unknown>) => {
    setBusy(id);
    setNotice(null);
    try {
      await run();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    }
    setBusy(null);
    refresh();
  };

  const add = () =>
    act('add', async () => {
      const id = draft.id.trim();
      const transport =
        draft.kind === 'stdio'
          ? {
              kind: 'stdio' as const,
              command: draft.command.trim().split(/\s+/)[0],
              args: draft.command.trim().split(/\s+/).slice(1),
            }
          : { kind: 'http' as const, url: draft.url.trim() };
      const secretRef = draft.secretVar.trim() ? `connector:${id}/${draft.secretVar.trim()}` : null;
      await upsertConnector(
        {
          id,
          transport,
          enabled: true,
          ...(secretRef && { envSecrets: { [draft.secretVar.trim()]: secretRef } }),
        },
        secretRef ? { [secretRef]: draft.secretValue } : undefined,
      );
      setDraft({ id: '', kind: 'stdio', command: '', url: '', secretVar: '', secretValue: '' });
    });

  const field: CSSProperties = {
    padding: '6px 10px',
    borderRadius: 8,
    border: '1px solid var(--cardb)',
    background: 'var(--hov)',
    color: 'var(--text)',
    fontSize: 12.5,
    outline: 'none',
  };
  const chip = (label: string, onClick: () => void, strong = false) => (
    <span
      key={label}
      className={strong ? 'hs-glassbtn hs-hovink' : 'hs-glassbtn'}
      onClick={onClick}
      style={{
        padding: '4px 11px',
        borderRadius: 8,
        fontSize: 12,
        fontWeight: strong ? 600 : undefined,
        cursor: 'pointer',
        userSelect: 'none',
      }}
    >
      {label}
    </span>
  );

  const stateColor: Record<string, string> = {
    connected: 'var(--ok, #3fb950)',
    connecting: 'var(--mut)',
    disabled: 'var(--mut)',
    needs_auth: 'var(--warn, #d29922)',
    needs_client_registration: 'var(--warn, #d29922)',
    failed: 'var(--bad)',
  };

  return (
    <>
      <PageTitle
        title="Connectors"
        sub="Servers installed once and granted per app; an app only ever names a slot."
      />
      {notice && <span style={{ fontSize: 12.5, color: 'var(--bad)' }}>{notice}</span>}
      {connectors.length === 0 && (
        <p style={{ fontSize: 13, color: 'var(--mut)' }}>Nothing installed yet.</p>
      )}
      {connectors.map((c) => {
        const pending = c.tools.filter((t) => !t.pinned);
        const isHttp = c.config.transport.kind === 'http';
        return (
          <div
            key={c.config.id}
            style={{
              padding: '12px 14px',
              borderRadius: 10,
              border: '1px solid var(--cardb)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              marginBottom: 10,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
              <span style={{ fontSize: 13.5, fontWeight: 620, color: 'var(--text)' }}>
                {c.config.id}
              </span>
              <span style={{ fontSize: 12, color: stateColor[c.state] ?? 'var(--mut)' }}>
                {c.state.replace(/_/g, ' ')}
              </span>
              <span style={{ flex: 1 }} />
              <span style={{ fontSize: 11.5, color: 'var(--mut)' }}>
                {c.tools.filter((t) => t.pinned).length} tools · ~{c.tokenCost} tokens when bound
              </span>
            </div>
            <span
              style={{
                fontSize: 11.5,
                fontFamily: 'var(--font-mono)',
                color: 'var(--mut)',
                wordBreak: 'break-all',
              }}
            >
              {c.config.transport.kind === 'stdio'
                ? `${c.config.transport.command} ${(c.config.transport.args ?? []).join(' ')}`
                : c.config.transport.kind === 'http'
                  ? c.config.transport.url
                  : `published by the ${c.config.transport.app} app`}
            </span>
            {c.error && <span style={{ fontSize: 12, color: 'var(--bad)' }}>{c.error}</span>}
            {pending.length > 0 && (
              <span style={{ fontSize: 12, color: 'var(--text)' }}>
                {pending.length} tool{pending.length === 1 ? '' : 's'} waiting on your card:{' '}
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5 }}>
                  {pending.map((t) => t.name).join(', ')}
                </span>
              </span>
            )}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {c.state === 'disabled' &&
                chip(
                  'Connect',
                  () => void act(c.config.id, () => connectorAction(c.config.id, 'reconnect')),
                  true,
                )}
              {c.state === 'failed' &&
                chip(
                  'Reconnect',
                  () => void act(c.config.id, () => connectorAction(c.config.id, 'reconnect')),
                  true,
                )}
              {pending.length > 0 &&
                chip(
                  'Review new tools',
                  () => void act(c.config.id, () => connectorAction(c.config.id, 'reconnect')),
                )}
              {isHttp &&
                c.state === 'needs_auth' &&
                chip(
                  'Sign in',
                  () =>
                    void act(c.config.id, async () => {
                      const outcome = await window.hearthscale.connectorLogin(c.config.id);
                      if (outcome.error) throw new Error(outcome.error);
                    }),
                  true,
                )}
              {isHttp &&
                c.state === 'connected' &&
                chip(
                  'Log out',
                  () => void act(c.config.id, () => connectorAction(c.config.id, 'logout')),
                )}
              {c.state !== 'disabled' &&
                chip(
                  'Disconnect',
                  () => void act(c.config.id, () => connectorAction(c.config.id, 'disconnect')),
                )}
              {chip('Remove', () => void act(c.config.id, () => removeConnector(c.config.id)))}
              {busy === c.config.id && <span style={{ fontSize: 12, color: 'var(--mut)' }}>…</span>}
            </div>
          </div>
        );
      })}

      <div
        style={{
          padding: '12px 14px',
          borderRadius: 10,
          border: '1px dashed var(--cardb)',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        <span style={{ fontSize: 13, fontWeight: 620, color: 'var(--text)' }}>
          Install a connector
        </span>
        <div style={{ display: 'flex', gap: 8 }}>
          <input
            style={{ ...field, width: 140 }}
            placeholder="id (e.g. gmail)"
            value={draft.id}
            onChange={(e) => setDraft({ ...draft, id: e.target.value })}
          />
          <select
            style={field}
            value={draft.kind}
            onChange={(e) => setDraft({ ...draft, kind: e.target.value as 'stdio' | 'http' })}
          >
            <option value="stdio">command (stdio)</option>
            <option value="http">url (http)</option>
          </select>
          {draft.kind === 'stdio' ? (
            <input
              style={{ ...field, flex: 1 }}
              placeholder="npx some-mcp-server --flag"
              value={draft.command}
              onChange={(e) => setDraft({ ...draft, command: e.target.value })}
            />
          ) : (
            <input
              style={{ ...field, flex: 1 }}
              placeholder="https://mcp.example.com/mcp"
              value={draft.url}
              onChange={(e) => setDraft({ ...draft, url: e.target.value })}
            />
          )}
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input
            style={{ ...field, width: 140 }}
            placeholder="secret env (optional)"
            value={draft.secretVar}
            onChange={(e) => setDraft({ ...draft, secretVar: e.target.value })}
          />
          <input
            type="password"
            style={{ ...field, flex: 1 }}
            placeholder="secret value — goes to the OS keychain, never a file"
            value={draft.secretValue}
            onChange={(e) => setDraft({ ...draft, secretValue: e.target.value })}
          />
          <span
            className="hs-glassbtn hs-hovink"
            onClick={() => {
              if (draft.id.trim() && (draft.command.trim() || draft.url.trim())) void add();
            }}
            style={{
              padding: '6px 16px',
              borderRadius: 8,
              fontSize: 12.5,
              fontWeight: 600,
              cursor: 'pointer',
              userSelect: 'none',
            }}
          >
            Install
          </span>
        </div>
      </div>
    </>
  );
}
