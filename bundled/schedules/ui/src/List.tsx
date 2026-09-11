/**
 * The main view: every app's schedules in one list, a filter over their
 * state, a search, the Create button, the suggestions other apps offer,
 * and, under Completed, the runs that happened. A row opens its schedule
 * in the panel; Create opens a fresh instance.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { AppClient } from '@hearthscale/app';
import {
  ModeChip,
  SettingsButton,
  SettingsCard,
  SettingsSearch,
  SettingsSection,
} from '@hearthscale/ui';
import type { Backend, HistoryRow, Listing, Schedule, Suggestion } from './client.ts';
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

/** One line under a row's title: the rhythm, the next fire or why none. */
function subtitle(s: Schedule): string {
  const rhythm = words(s);
  if (s.spent) return `${rhythm} · Fired ${s.lastFiredAt ? relative(s.lastFiredAt) : ''}`;
  if (s.enabled === false) return `${rhythm} · Paused`;
  if (s.nextRunAt) return `${rhythm} · Next run ${relative(s.nextRunAt)}`;
  return rhythm;
}

function ClickRow({
  title,
  sub,
  mark,
  onClick,
  action,
}: {
  title: string;
  sub: string;
  mark?: ReactNode;
  onClick?: () => void;
  action?: ReactNode;
}) {
  return (
    <div
      className={`hs-setrow hs-info-row${onClick ? ' hs-hovbox' : ''}`}
      onClick={onClick}
      style={{ cursor: onClick ? 'pointer' : undefined }}
    >
      <span className="hs-setting-label">
        <span className="hs-setting-label-line">
          {mark}
          <span className="hs-setting-title">{title}</span>
        </span>
        {sub && <span className="hs-setting-sub">{sub}</span>}
      </span>
      {action && <span className="hs-setting-value">{action}</span>}
    </div>
  );
}

const outcomeWord = (outcome: HistoryRow['outcome']) =>
  outcome === 'ok'
    ? 'Ran'
    : outcome === 'failed'
      ? 'Failed'
      : outcome === 'deferred'
        ? 'Waited'
        : 'Skipped';

export function List({ backend, client }: { backend: Backend; client: AppClient }) {
  const [listing, setListing] = useState<Listing | null>(null);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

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

  const appName = (id: string) => listing?.apps.find((a) => a.id === id)?.name ?? id;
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

  /** A suggestion becomes a schedule of the app that offered it. */
  const accept = async (s: Suggestion) => {
    setNotice(null);
    try {
      const on =
        s.repeat === 'weekly' ? (s.on ?? DAYS[5]) : s.repeat === 'monthly' ? (s.on ?? '1') : '';
      const timing = toTiming({ repeat: s.repeat, on, at: s.at ?? '09:00', once: '', cron: '' });
      await backend.create(s.app, {
        id: s.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, ''),
        title: s.title,
        ...timing,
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

  return (
    <div className="hs-scroll hs-settings-scroll">
      <div className="hs-schedules-page">
        <div className="hs-schedules-head">
          <span className="hs-schedules-heading">
            <h1 className="hs-schedules-title">Scheduled tasks</h1>
            <span className="hs-schedules-sub">
              Ask an app to schedule tasks, set reminders or watch for changes.
            </span>
          </span>
          <SettingsButton strong label="Create" onClick={create} />
        </div>
        <SettingsSearch value={query} placeholder="Search scheduled tasks" onChange={setQuery} />
        <div className="hs-schedules-filters">
          {FILTERS.map((f) => (
            <ModeChip
              key={f.id}
              label={f.label}
              selected={filter === f.id}
              onClick={() => setFilter(f.id)}
            />
          ))}
        </div>
        {notice && (
          <span style={{ fontSize: 'var(--fs-body)', color: 'var(--bad)' }}>{notice}</span>
        )}
        {filter !== 'completed' && (
          <SettingsCard>
            {listing && rows.length === 0 && (
              <ClickRow
                title={q ? 'Nothing matches.' : 'No schedules yet.'}
                sub={q ? '' : 'Create one here, or ask an app for one in a conversation.'}
              />
            )}
            {rows.map((s) => (
              <ClickRow
                key={s.id}
                title={s.title}
                sub={`${appName(s.app)} · ${subtitle(s)}`}
                mark={<StateMark live={s.enabled !== false && !s.spent} />}
                onClick={() => open(s)}
              />
            ))}
          </SettingsCard>
        )}
        {filter === 'completed' && (
          <SettingsCard>
            {runs.length === 0 && <ClickRow title="No runs yet." sub="" />}
            {runs.map((r, i) => {
              const s = listing?.schedules.find((x) => x.id === r.schedule);
              const sessionId = r.sessionId;
              return (
                <ClickRow
                  key={`${r.schedule}-${r.at}-${i}`}
                  title={s?.title ?? r.schedule}
                  sub={`${outcomeWord(r.outcome)} ${relative(r.at)}${r.error ? ` · ${r.error}` : ''}`}
                  mark={<StateMark live={r.outcome === 'ok'} />}
                  {...(sessionId && { onClick: () => void client.open({ session: sessionId }) })}
                />
              );
            })}
          </SettingsCard>
        )}
        {filter !== 'completed' && suggestions.length > 0 && (
          <>
            <SettingsSection>Suggestions</SettingsSection>
            <SettingsCard>
              {suggestions.map((s) => {
                const app = listing?.apps.find((a) => a.id === s.app);
                const can = app?.agent === true;
                return (
                  <ClickRow
                    key={`${s.app}/${s.title}`}
                    title={s.title}
                    sub={
                      can
                        ? `${app.name} · ${s.prompt}`
                        : `${app?.name ?? s.app} runs no sessions, so nothing can fire in it`
                    }
                    action={
                      can ? <SettingsButton label="Add" onClick={() => void accept(s)} /> : null
                    }
                  />
                );
              })}
            </SettingsCard>
          </>
        )}
      </div>
    </div>
  );
}
