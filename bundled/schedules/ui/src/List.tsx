/**
 * The main view: every app's schedules in one list, a filter over their
 * state, a search, the Create button, the suggestions other apps offer,
 * and, under Completed, the runs that happened. A row opens its schedule
 * in the panel; its overflow mark, shown on hover, holds Run now or, while
 * a run is going, Stop, then Pause or Resume and Delete — a declared
 * schedule takes its rhythm from its manifest and the rest from here;
 * Create opens a fresh instance. While a panel stands open
 * beside the view the column is narrow, so the heading goes and the
 * filters take the top line with Create, the search under them.
 */
import { useCallback, useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import type { AppClient } from '@hearthscale/app';
import {
  anchorFrom,
  DotsGlyph,
  MDivider,
  MenuSurface,
  MItem,
  ModeChip,
  PauseGlyph,
  PlayGlyph,
  PlusGlyph,
  RunGlyph,
  SchemedImage,
  StopGlyph,
  SettingsButton,
  SettingsCard,
  SettingsSearch,
  SettingsSection,
  ShellConfirm,
  TrashGlyph,
  UiIcon,
  type MenuAnchor,
} from '@hearthscale/ui';
import type { AppFacts, Backend, HistoryRow, Listing, Schedule, Suggestion } from './client.ts';
import { DAYS, relative, toTiming, words } from './rhythm.ts';

type Filter = 'all' | 'active' | 'paused' | 'completed';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'paused', label: 'Paused' },
  { id: 'completed', label: 'Completed' },
];

/** How often the list reads the record again while it is on screen, for
 *  the writes other apps make and the runs the core records. */
const REFRESH_MS = 30_000;

/** A small round mark: lit for a schedule that will fire, dim otherwise. */
function StateMark({ live }: { live: boolean }) {
  return (
    <span
      style={{
        width: 8,
        height: 8,
        borderRadius: 4,
        flex: 'none',
        background: live ? 'var(--ok)' : 'var(--dim)',
      }}
    />
  );
}

/** An app's icon, or its pair, as the addresses the platform serves them
 *  at beside the app's page. */
function servedIcon(id: string, icon: NonNullable<AppFacts['icon']>) {
  const at = (name: string) => `/app/${id}/ui/${name}`;
  return typeof icon === 'string' ? at(icon) : { light: at(icon.light), dark: at(icon.dark) };
}

/** The mark of the app a schedule fires in: its own icon, served by the
 *  platform beside its page, on a plate; the app role's mark where the
 *  manifest names none. */
function AppMark({ app }: { app: AppFacts | undefined }) {
  return (
    <span className="hs-schedule-app">
      {app?.icon ? (
        <SchemedImage src={servedIcon(app.id, app.icon)} alt="" width={22} height={22} />
      ) : (
        <UiIcon name="app" size={20} />
      )}
    </span>
  );
}

/** A suggestion's rhythm, with the day and time it leaves unsaid. */
const timingOf = (s: Suggestion) =>
  toTiming({
    repeat: s.repeat,
    on: s.repeat === 'weekly' ? (s.on ?? DAYS[5]) : s.repeat === 'monthly' ? (s.on ?? '1') : '',
    at: s.at ?? '09:00',
    once: '',
    cron: '',
  });

/** One line under a row's title: the rhythm, the next fire or why none. */
function subtitle(s: Schedule): string {
  const rhythm = words(s);
  if (s.running) return `${rhythm} · Running`;
  if (s.spent) return `${rhythm} · Fired ${s.lastFiredAt ? relative(s.lastFiredAt) : ''}`;
  if (s.enabled === false) return `${rhythm} · Paused`;
  if (s.nextRunAt) return `${rhythm} · Next run ${relative(s.nextRunAt)}`;
  return rhythm;
}

function ClickRow({
  title,
  aside,
  sub,
  app,
  mark,
  onClick,
  action,
  onMenu,
  menuOpen,
}: {
  title: string;
  /** Muted words after the title, on its line: a suggestion's rhythm. */
  aside?: string;
  sub: string;
  /** The app whose mark leads the row. */
  app?: AppFacts | undefined;
  mark?: ReactNode;
  onClick?: () => void;
  action?: ReactNode;
  /** Opens the row's overflow menu; the mark shows on hover and while open. */
  onMenu?: (e: MouseEvent<HTMLElement>) => void;
  menuOpen?: boolean;
}) {
  return (
    <div
      className={`hs-setrow hs-info-row${onClick ? ' hs-hovbox' : ''}`}
      onClick={onClick}
      style={{ cursor: onClick ? 'pointer' : undefined }}
    >
      {app !== undefined && <AppMark app={app} />}
      <span className="hs-setting-label">
        <span className="hs-setting-label-line">
          {mark}
          <span className="hs-setting-title">{title}</span>
          {aside && <span className="hs-schedule-aside">{aside}</span>}
        </span>
        {sub && <span className="hs-setting-sub hs-schedule-sub">{sub}</span>}
      </span>
      {action && <span className="hs-setting-value">{action}</span>}
      {onMenu && (
        <span
          className="hs-rowact hs-hovink hs-inkmut"
          data-open={menuOpen ? 'true' : 'false'}
          onClick={(e) => {
            e.stopPropagation();
            onMenu(e);
          }}
        >
          <DotsGlyph size={16} />
        </span>
      )}
    </div>
  );
}

const outcomeWord = (outcome: HistoryRow['outcome']) =>
  outcome === 'ok'
    ? 'Ran'
    : outcome === 'failed'
      ? 'Failed'
      : outcome === 'stopped'
        ? 'Stopped'
        : outcome === 'deferred'
          ? 'Waited'
          : 'Skipped';

export function List({ backend, client }: { backend: Backend; client: AppClient }) {
  const [listing, setListing] = useState<Listing | null>(null);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ id: string; anchor: MenuAnchor } | null>(null);
  const [doomed, setDoomed] = useState<Schedule | null>(null);
  const [beside, setBeside] = useState(false);
  useEffect(() => client.slot((slot) => setBeside(slot.beside === true)), [client]);

  const refresh = useCallback(() => {
    void backend
      .list()
      .then(setListing)
      .catch((e: unknown) => setNotice(e instanceof Error ? e.message : String(e)));
    void backend
      .history()
      .then(setHistory)
      .catch(() => undefined);
  }, [backend]);
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    const onShow = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onShow);
    const offChanged = client.events('changed', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onShow);
      offChanged();
    };
  }, [client, refresh]);

  const appOf = (id: string) => listing?.apps.find((a) => a.id === id);
  const q = query.trim().toLowerCase();
  const matches = (s: Schedule) =>
    !q || s.title.toLowerCase().includes(q) || s.prompt.toLowerCase().includes(q);
  const rows = (listing?.schedules ?? []).filter((s) => {
    if (!matches(s)) return false;
    if (filter === 'active') return s.enabled !== false && !s.spent;
    if (filter === 'paused') return s.enabled === false && !s.spent;
    if (filter === 'completed') return false;
    return true;
  });
  const runs = history.filter((r) => {
    const s = listing?.schedules.find((x) => x.id === r.schedule);
    return !q || (s ? matches(s) : r.schedule.toLowerCase().includes(q));
  });

  const open = (s: Schedule) =>
    void client.panels.open({ id: 'schedule', key: s.id, title: s.title });
  const create = () => void client.panels.open({ id: 'schedule' });

  /** One write from the row's menu, whose refusal is the notice. */
  const act = (run: () => Promise<void>) => {
    setMenu(null);
    setNotice(null);
    void run()
      .then(refresh)
      .catch((e: unknown) => setNotice(e instanceof Error ? e.message : String(e)));
  };
  const menuRow = menu ? rows.find((s) => s.id === menu.id) : undefined;

  /** A suggestion becomes a schedule of the app that offered it. */
  const accept = async (s: Suggestion) => {
    setNotice(null);
    try {
      await backend.create(s.app, {
        id: s.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, ''),
        title: s.title,
        ...timingOf(s),
        prompt: s.prompt,
        session: 'new',
        catchUp: 'skip',
        notify: 'all',
      });
      refresh();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    }
  };

  const suggestions = (listing?.suggestions ?? []).filter(
    (s) =>
      (!q || s.title.toLowerCase().includes(q) || s.prompt.toLowerCase().includes(q)) &&
      !listing?.schedules.some((x) => x.app === s.app && x.title === s.title),
  );

  const createButton = (
    <SettingsButton strong icon={<PlusGlyph size={13} />} label="Create" onClick={create} />
  );

  return (
    <div className="hs-scroll hs-settings-scroll">
      <div className="hs-schedules-page" data-beside={beside ? 'true' : 'false'}>
        {!beside && (
          <div className="hs-schedules-head">
            <span className="hs-schedules-heading">
              <h1 className="hs-schedules-title">Scheduled tasks</h1>
              <span className="hs-schedules-sub">
                Ask an app to schedule tasks, set reminders or watch for changes.
              </span>
            </span>
            {createButton}
          </div>
        )}
        <div className="hs-schedules-filters">
          {FILTERS.map((f) => (
            <ModeChip
              key={f.id}
              label={f.label}
              selected={filter === f.id}
              onClick={() => setFilter(f.id)}
            />
          ))}
          {beside && <span style={{ flex: 1 }} />}
          {beside && createButton}
        </div>
        <SettingsSearch value={query} placeholder="Search scheduled tasks" onChange={setQuery} />
        {notice && (
          <span style={{ fontSize: 'var(--fs-body)', color: 'var(--bad)' }}>{notice}</span>
        )}
        {filter !== 'completed' && (
          <div className="hs-schedules-list">
            {listing && rows.length === 0 && (
              <SettingsCard>
                <ClickRow
                  title={q ? 'Nothing matches.' : 'No schedules yet.'}
                  sub={q ? '' : 'Create one here, or ask an app for one in a conversation.'}
                />
              </SettingsCard>
            )}
            {rows.map((s) => (
              <SettingsCard key={s.id}>
                <ClickRow
                  title={s.title}
                  sub={subtitle(s)}
                  app={appOf(s.app)}
                  mark={<StateMark live={s.enabled !== false && !s.spent} />}
                  onClick={() => open(s)}
                  onMenu={(e) => setMenu({ id: s.id, anchor: anchorFrom(s.id, e) })}
                  menuOpen={menu?.id === s.id}
                />
              </SettingsCard>
            ))}
          </div>
        )}
        {menu && menuRow && (
          <MenuSurface anchor={menu.anchor} align="right" onDismiss={() => setMenu(null)}>
            {menuRow.running ? (
              <MItem
                icon={<StopGlyph size={14} />}
                label="Stop"
                onClick={() => act(() => backend.stop(menuRow.id))}
              />
            ) : (
              <MItem
                icon={<RunGlyph size={14} />}
                label="Run now"
                onClick={() => act(() => backend.runNow(menuRow.id))}
              />
            )}
            {menuRow.enabled === false ? (
              <MItem
                icon={<PlayGlyph size={14} />}
                label="Resume"
                onClick={() => act(() => backend.set(menuRow.app, menuRow.id, { enabled: true }))}
              />
            ) : (
              <MItem
                icon={<PauseGlyph size={14} />}
                label="Pause"
                onClick={() => act(() => backend.set(menuRow.app, menuRow.id, { enabled: false }))}
              />
            )}
            <MDivider />
            <MItem
              danger
              icon={<TrashGlyph size={14} />}
              label="Delete"
              onClick={() => {
                setMenu(null);
                setDoomed(menuRow);
              }}
            />
          </MenuSurface>
        )}
        {doomed && (
          <ShellConfirm
            title={`Delete ${doomed.title}?`}
            body="It fires no more, and its runs go with it. The sessions it produced stay."
            action="Delete"
            onConfirm={() => {
              const s = doomed;
              setDoomed(null);
              act(() => backend.remove(s.app, s.id));
            }}
            onCancel={() => setDoomed(null)}
          />
        )}
        {filter === 'completed' && (
          <div className="hs-schedules-list">
            {runs.length === 0 && (
              <SettingsCard>
                <ClickRow title="No runs yet." sub="" />
              </SettingsCard>
            )}
            {runs.map((r, i) => {
              const s = listing?.schedules.find((x) => x.id === r.schedule);
              const sessionId = r.sessionId;
              return (
                <SettingsCard key={`${r.schedule}-${r.at}-${i}`}>
                  <ClickRow
                    title={s?.title ?? r.schedule}
                    sub={`${outcomeWord(r.outcome)} ${relative(r.at)}${r.error ? ` · ${r.error}` : ''}`}
                    app={s ? appOf(s.app) : undefined}
                    mark={<StateMark live={r.outcome === 'ok'} />}
                    {...(sessionId && { onClick: () => void client.open({ session: sessionId }) })}
                  />
                </SettingsCard>
              );
            })}
          </div>
        )}
        {filter !== 'completed' && suggestions.length > 0 && (
          <>
            <SettingsSection>Suggestions</SettingsSection>
            <div className="hs-schedules-list">
              {suggestions.map((s) => {
                const app = appOf(s.app);
                const can = app?.agent === true;
                return (
                  <SettingsCard key={`${s.app}/${s.title}`}>
                    <ClickRow
                      title={s.title}
                      aside={words(timingOf(s))}
                      app={app}
                      sub={
                        can
                          ? s.prompt
                          : `${app?.name ?? s.app} runs no sessions, so nothing can fire in it`
                      }
                      action={
                        can ? <SettingsButton label="Add" onClick={() => void accept(s)} /> : null
                      }
                    />
                  </SettingsCard>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
