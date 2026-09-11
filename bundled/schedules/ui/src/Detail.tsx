/**
 * The panel: one schedule to read and change, or a new one to make. The
 * prompt on top, then Details and Frequency as rows with pickers, the
 * pause switch and Remove in the header, Save where a field changed, and
 * the runs the schedule had. A declared schedule reads and changes nothing.
 */
import { useCallback, useEffect, useState } from 'react';
import type { AppClient } from '@hearthscale/app';
import {
  InfoRow,
  SettingsButton,
  SettingsCard,
  SettingsSection,
  SettingsSelect,
  ShellConfirm,
  Toggle,
} from '@hearthscale/ui';
import type { AppChoices, AppFacts, Backend, Schedule, ScheduleRun } from './client.ts';
import {
  DAYS,
  dateOptions,
  defaultOnce,
  fromSchedule,
  onceParts,
  ordinal,
  relative,
  timeOptions,
  toTiming,
  words,
  type Rhythm,
} from './rhythm.ts';

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** About ten rows of a date or time list before it scrolls. */
const PICKER_HEIGHT = 380;

interface Form {
  app: string;
  title: string;
  prompt: string;
  session: 'new' | 'named';
  project: string;
  model: string;
  notify: 'all' | 'failures' | 'none';
  rhythm: Rhythm;
}

const BLANK: Form = {
  app: '',
  title: '',
  prompt: '',
  session: 'new',
  project: '',
  model: '',
  notify: 'all',
  rhythm: { repeat: 'daily', on: 'monday', at: '09:00', once: '', cron: '' },
};

function formOf(s: Schedule): Form {
  return {
    app: s.app,
    title: s.title,
    prompt: s.prompt,
    session: s.session === 'named' ? 'named' : 'new',
    project: s.project ?? '',
    model: s.model ?? '',
    notify: s.notify,
    rhythm: fromSchedule(s),
  };
}

/** A settings-style multi-line field for the prompt. */
function PromptField({
  value,
  onChange,
  readOnly,
}: {
  value: string;
  onChange: (v: string) => void;
  readOnly: boolean;
}) {
  return (
    <textarea
      className="hs-in hs-schedule-prompt"
      value={value}
      readOnly={readOnly}
      placeholder="What the app is told when it fires"
      rows={4}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

export function Detail({
  backend,
  client,
  scheduleId,
}: {
  backend: Backend;
  client: AppClient;
  /** Absent for a new schedule. */
  scheduleId?: string;
}) {
  const [apps, setApps] = useState<AppFacts[]>([]);
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [form, setForm] = useState<Form>(BLANK);
  const [saved, setSaved] = useState<Form>(BLANK);
  const [choices, setChoices] = useState<AppChoices | null>(null);
  const [runs, setRuns] = useState<ScheduleRun[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [doomed, setDoomed] = useState(false);
  const id = scheduleId;

  const load = useCallback(async () => {
    const listing = await backend.list();
    setApps(listing.apps);
    if (id) {
      const found = listing.schedules.find((s) => s.id === id) ?? null;
      setSchedule(found);
      if (found) {
        const f = formOf(found);
        setForm(f);
        setSaved(f);
        setRuns(await backend.runs(found.id));
      }
    } else {
      const first = listing.apps.find((a) => a.agent);
      const f = { ...BLANK, app: first?.id ?? '' };
      setForm(f);
      setSaved(f);
    }
  }, [backend, id]);
  useEffect(() => {
    const read = () =>
      void load().catch((e: unknown) => setNotice(e instanceof Error ? e.message : String(e)));
    read();
    return client.events('changed', read);
  }, [client, load]);

  useEffect(() => {
    if (!form.app) return;
    let live = true;
    void backend
      .choices(form.app)
      .then((c) => live && setChoices(c))
      .catch(() => live && setChoices(null));
    return () => {
      live = false;
    };
  }, [backend, form.app]);

  const declared = schedule?.declared === true;
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const patch = (p: Partial<Form>) => setForm((f) => ({ ...f, ...p }));
  const rhythm = (p: Partial<Rhythm>) => setForm((f) => ({ ...f, rhythm: { ...f.rhythm, ...p } }));
  /** A one-time schedule starts from tomorrow morning where it has no instant yet. */
  const pickRepeat = (repeat: Rhythm['repeat']) =>
    setForm((f) => ({
      ...f,
      rhythm: {
        ...f.rhythm,
        repeat,
        ...(repeat === 'once' && !f.rhythm.once && { once: defaultOnce() }),
      },
    }));
  const once = onceParts(form.rhythm.once);

  const save = async () => {
    setNotice(null);
    setBusy(true);
    try {
      if (!form.title.trim()) throw new Error('Give the schedule a title.');
      if (!form.prompt.trim()) throw new Error('Write what the app is told.');
      if (!form.app) throw new Error('Pick the app it runs in.');
      const timing = toTiming(form.rhythm);
      const fields = {
        title: form.title.trim(),
        prompt: form.prompt,
        session: form.session,
        notify: form.notify,
        ...(form.project && { project: form.project }),
        ...(form.model && { model: form.model }),
        ...timing,
      };
      if (schedule) {
        await backend.set(schedule.app, schedule.id, fields);
        // The tab reads the title the schedule has now.
        await client.panels.open({ id: 'schedule', key: schedule.id, title: fields.title });
      } else {
        // The made schedule opens in its own keyed tab, and the tab this
        // fresh instance sat in closes.
        const slug = form.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '');
        const made = `${slug || 'schedule'}-${Date.now().toString(36)}`;
        await backend.create(form.app, { id: made, catchUp: 'skip', ...fields });
        await client.panels.open({
          id: 'schedule',
          key: `${form.app}:${made}`,
          title: fields.title,
        });
        await client.panels.close({ id: 'schedule' });
      }
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const pause = async (on: boolean) => {
    if (!schedule) return;
    setNotice(null);
    try {
      await backend.set(schedule.app, schedule.id, { enabled: on });
      await load();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    }
  };

  const remove = async () => {
    if (!schedule) return;
    setDoomed(false);
    try {
      await backend.remove(schedule.app, schedule.id);
      await client.panels.close({ id: 'schedule', key: schedule.id });
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    }
  };

  const appName = (a: string) => apps.find((x) => x.id === a)?.name ?? a;
  const appOptions = apps.filter((a) => a.agent).map((a) => ({ value: a.id, label: a.name }));
  const defaultModel =
    choices?.choice.model !== null && choices?.choice.model !== undefined
      ? (choices.models.find((m) => m.id === choices.choice.model)?.name ?? choices.choice.model)
      : null;
  const modelOptions = [
    { value: '', label: defaultModel ? `Default (${defaultModel})` : 'Default' },
    ...(choices?.models ?? []).map((m) => ({ value: m.id, label: m.name })),
  ];
  const projectOptions = [
    { value: '', label: 'None' },
    ...(choices?.projects ?? []).map((p) => ({ value: p.id, label: p.name })),
  ];
  const state = !schedule
    ? 'New'
    : schedule.spent
      ? 'Fired'
      : schedule.enabled === false
        ? 'Paused'
        : 'Active';

  if (id && schedule === null && apps.length > 0) {
    return (
      <div className="hs-scroll hs-settings-scroll">
        <div className="hs-settings-content">
          <SettingsSection first>Schedule</SettingsSection>
          <SettingsCard>
            <InfoRow title="This schedule is gone." value={null} />
          </SettingsCard>
        </div>
      </div>
    );
  }

  return (
    <div className="hs-scroll hs-settings-scroll">
      <div className="hs-settings-content">
        <div className="hs-schedule-head">
          <span className="hs-schedule-state" data-state={state.toLowerCase()}>
            {state}
          </span>
          <span style={{ flex: 1 }} />
          {schedule && !declared && !schedule.spent && (
            <Toggle
              checked={schedule.enabled !== false}
              onChange={(on) => void pause(on)}
              aria-label={schedule.enabled === false ? 'Resume' : 'Pause'}
            />
          )}
          {schedule && !declared && (
            <SettingsButton danger label="Remove" onClick={() => setDoomed(true)} />
          )}
        </div>
        <input
          className="hs-in hs-schedule-title"
          value={form.title}
          readOnly={declared}
          placeholder="Title"
          onChange={(e) => patch({ title: e.target.value })}
        />
        <PromptField
          value={form.prompt}
          onChange={(v) => patch({ prompt: v })}
          readOnly={declared}
        />

        <SettingsSection>Details</SettingsSection>
        <SettingsCard>
          <InfoRow
            title="App"
            value={
              schedule || declared ? (
                appName(form.app)
              ) : (
                <SettingsSelect
                  value={form.app}
                  options={appOptions}
                  onPick={(app) => patch({ app, project: '', model: '' })}
                  placeholder="Pick an app"
                />
              )
            }
          />
          <InfoRow
            title="Runs in"
            value={
              declared ? (
                form.session === 'new' ? (
                  'New chat each run'
                ) : (
                  'One chat, continued'
                )
              ) : (
                <SettingsSelect
                  value={form.session}
                  options={[
                    { value: 'new', label: 'New chat each run' },
                    { value: 'named', label: 'One chat, continued' },
                  ]}
                  onPick={(session) => patch({ session })}
                />
              )
            }
          />
          {(choices?.projects.length ?? 0) > 0 && (
            <InfoRow
              title="Project"
              value={
                declared ? (
                  (projectOptions.find((p) => p.value === form.project)?.label ?? 'None')
                ) : (
                  <SettingsSelect
                    value={form.project}
                    options={projectOptions}
                    onPick={(project) => patch({ project })}
                  />
                )
              }
            />
          )}
          <InfoRow
            title="Model"
            value={
              declared ? (
                (modelOptions.find((m) => m.value === form.model)?.label ?? 'Default')
              ) : (
                <SettingsSelect
                  value={form.model}
                  options={modelOptions}
                  onPick={(model) => patch({ model })}
                />
              )
            }
          />
        </SettingsCard>

        <SettingsSection>Frequency</SettingsSection>
        <SettingsCard>
          <InfoRow
            title="Repeat"
            value={
              declared ? (
                words(schedule ?? {})
              ) : (
                <SettingsSelect
                  value={form.rhythm.repeat}
                  options={[
                    { value: 'daily', label: 'Daily' },
                    { value: 'weekdays', label: 'Weekdays' },
                    { value: 'weekly', label: 'Weekly' },
                    { value: 'monthly', label: 'Monthly' },
                    { value: 'once', label: 'Once' },
                    { value: 'custom', label: 'Custom cron' },
                  ]}
                  onPick={pickRepeat}
                />
              )
            }
          />
          {!declared && form.rhythm.repeat === 'weekly' && (
            <InfoRow
              title="On"
              value={
                <SettingsSelect
                  value={form.rhythm.on}
                  options={DAYS.map((d) => ({ value: d, label: capital(d) }))}
                  onPick={(on) => rhythm({ on })}
                />
              }
            />
          )}
          {!declared && form.rhythm.repeat === 'monthly' && (
            <InfoRow
              title="On"
              value={
                <SettingsSelect
                  value={form.rhythm.on}
                  options={Array.from({ length: 28 }, (_, i) => ({
                    value: String(i + 1),
                    label: `The ${ordinal(i + 1)}`,
                  }))}
                  onPick={(on) => rhythm({ on })}
                />
              }
            />
          )}
          {!declared && form.rhythm.repeat === 'once' && (
            <>
              <InfoRow
                title="On"
                value={
                  <SettingsSelect
                    value={once.date}
                    options={dateOptions(once.date)}
                    onPick={(date) => rhythm({ once: `${date}T${once.time}` })}
                    minWidth={150}
                    menuHeight={PICKER_HEIGHT}
                  />
                }
              />
              <InfoRow
                title="At"
                value={
                  <SettingsSelect
                    value={once.time}
                    options={timeOptions(once.time)}
                    onPick={(time) => rhythm({ once: `${once.date}T${time}` })}
                    minWidth={90}
                    menuHeight={PICKER_HEIGHT}
                  />
                }
              />
            </>
          )}
          {!declared && form.rhythm.repeat === 'custom' && (
            <InfoRow
              title="Cron"
              sub="Minute, hour, day of month, month, day of week"
              value={
                <input
                  className="hs-in hs-schedule-when"
                  value={form.rhythm.cron}
                  placeholder="0 9 * * 1-5"
                  onChange={(e) => rhythm({ cron: e.target.value })}
                />
              }
            />
          )}
          {!declared && !['once', 'custom'].includes(form.rhythm.repeat) && (
            <InfoRow
              title="At"
              value={
                <SettingsSelect
                  value={form.rhythm.at}
                  options={timeOptions(form.rhythm.at)}
                  onPick={(at) => rhythm({ at })}
                  minWidth={90}
                  menuHeight={PICKER_HEIGHT}
                />
              }
            />
          )}
          <InfoRow
            title="Notifications"
            value={
              declared ? (
                'All runs'
              ) : (
                <SettingsSelect
                  value={form.notify}
                  options={[
                    { value: 'all', label: 'All runs' },
                    { value: 'failures', label: 'Failures only' },
                    { value: 'none', label: 'None' },
                  ]}
                  onPick={(notify) => patch({ notify })}
                />
              )
            }
          />
        </SettingsCard>

        {notice && (
          <span style={{ fontSize: 'var(--fs-body)', color: 'var(--bad)', margin: '8px 0 0' }}>
            {notice}
          </span>
        )}
        {!declared && (schedule ? dirty : true) && (
          <div className="hs-settings-management">
            <SettingsButton
              strong
              label={busy ? 'Saving…' : schedule ? 'Save' : 'Create'}
              onClick={() => {
                if (!busy) void save();
              }}
            />
          </div>
        )}

        {schedule && (
          <>
            <SettingsSection>Runs</SettingsSection>
            <SettingsCard>
              {runs.length === 0 && <InfoRow title="Has not run yet." value={null} />}
              {runs.map((r, i) => (
                <div
                  key={`${r.at}-${i}`}
                  className={`hs-setrow hs-info-row${r.sessionId ? ' hs-hovbox' : ''}`}
                  style={{ cursor: r.sessionId ? 'pointer' : undefined }}
                  onClick={
                    r.sessionId ? () => void client.open({ session: r.sessionId! }) : undefined
                  }
                >
                  <span className="hs-setting-label">
                    <span className="hs-setting-title">
                      {r.outcome === 'ok'
                        ? 'Ran'
                        : r.outcome === 'failed'
                          ? 'Failed'
                          : r.outcome === 'deferred'
                            ? 'Waited'
                            : 'Skipped'}{' '}
                      {relative(r.at)}
                    </span>
                    {r.error && <span className="hs-setting-sub">{r.error}</span>}
                  </span>
                  {r.sessionId && <span className="hs-setting-value">Open</span>}
                </div>
              ))}
            </SettingsCard>
          </>
        )}

        {doomed && schedule && (
          <ShellConfirm
            title={`Remove ${schedule.title}?`}
            body="It fires no more, and its runs go with it. The sessions it produced stay."
            action="Remove"
            onConfirm={() => void remove()}
            onCancel={() => setDoomed(false)}
          />
        )}
      </div>
    </div>
  );
}
