/**
 * The scheduler and heartbeat (`docs/PLATFORM.md` §7.9): the core owns
 * the timer and the durable record, so a lazily-started app's trigger
 * fires without the app running first. An app declares triggers in its
 * manifest and may create, retime and remove its own at runtime under one
 * grant; every trigger carries a time zone, and `catchUp` decides once
 * after a long sleep and never replays a backlog.
 *
 * A fire drives one turn in a fresh or named session under the app's
 * principal; the entry's origin is `scheduler` or `heartbeat`, and the
 * app's skip applies to it like any of its turns. One fire of a trigger
 * runs at a time, and a surface can stop it. Every fire is recorded as a
 * run, the newest fifty per trigger, so a surface can read what a
 * schedule did and where.
 *
 * A declared trigger's rhythm and words are its manifest's, re-derived at
 * every load; its pause, its removal and its last fire are the record's,
 * kept by id beside the created triggers.
 *
 * The timers suspend as one when no enabled app holds `scheduler.all`,
 * which is the capability the app that lists and authors every schedule
 * holds, and resume with the usual catch-up when one does again.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { Cron } from 'croner';
import type { AppManifest } from '@hearthscale/contract';

export type ScheduleNotify = 'all' | 'failures' | 'none';

/** One fire of a trigger, as the record keeps it. */
export interface ScheduleRun {
  at: string;
  /** The session the run posted into, where one was opened. */
  sessionId?: string;
  outcome: 'ok' | 'failed' | 'stopped' | 'deferred' | 'skipped';
  /** The words of a failure or a skip. */
  error?: string;
}

export interface ScheduleSpec {
  /** `app:<id>` unique within the app; a declared id is stable. */
  id: string;
  app: string;
  title: string;
  /** A cron expression (declared or created) or, for a heartbeat, the
   *  synthesized `@every <ms>` form. Absent on a one-shot. */
  spec?: string;
  /** The one instant a one-shot fires at, ISO; absent on a rhythm. */
  once?: string;
  /** The IANA zone the cron expression is read in, resolved when the
   *  record is made: every schedule carries one. */
  timezone: string;
  prompt: string;
  /** A new session each fire, one reused named session, or the session
   *  the creating call ran in, bound as `namedSession` at creation. */
  session: 'new' | 'named' | 'here';
  /** After a sleep past a fire, run once or skip the missed window. */
  catchUp: 'skip' | 'once';
  /** Which fires raise a notification. */
  notify: ScheduleNotify;
  /** The project a new session is filed under, where the app has them. */
  project?: string;
  /** The card a new session runs on; absent means the app's own pick at
   *  fire time. */
  model?: string;
  /** True for a manifest `heartbeat`; shown apart from schedules. */
  heartbeat?: boolean;
  lastFiredAt?: string;
  /** The reused session: bound at creation for `here`, on first fire for
   *  `named`. */
  namedSession?: string;
  /** A declared trigger's spec is re-derived from the manifest each boot;
   *  a created one is durable until the app removes it. */
  declared?: boolean;
  enabled?: boolean;
  /** A one-shot that has fired, or whose instant passed while it slept
   *  with `catchUp: 'skip'`; it keeps its runs until removed. */
  spent?: boolean;
}

/** A trigger as a surface reads it: the record, the next fire, and
 *  whether a fire is running now. */
export interface ScheduleView extends ScheduleSpec {
  nextRunAt?: string;
  running?: boolean;
}

/** What the record keeps of a declared trigger, whose spec is its
 *  manifest's: the stamp of its last fire, a pause, a removal. */
interface DeclaredState {
  lastFiredAt?: string;
  enabled?: boolean;
  removed?: boolean;
}

/** `<data>/schedules.json`. */
interface ScheduleFile {
  created: ScheduleSpec[];
  declared: Record<string, DeclaredState>;
  runs: Record<string, ScheduleRun[]>;
}

/** How many triggers one app may create. A scheduled prompt is
 *  model-authored text that becomes a future `user` entry, so the count
 *  is bounded and the list is the user's brake. */
const CREATED_PER_APP = 20;

/** How many runs the record keeps per trigger. */
const RUNS_KEPT = 50;

/** What `create` takes: the record less what the scheduler derives. */
export type ScheduleDraft = Omit<
  ScheduleSpec,
  'app' | 'declared' | 'timezone' | 'heartbeat' | 'lastFiredAt' | 'spent'
> & { timezone?: string };

/** What `set` may change. */
export type SchedulePatch = Partial<
  Pick<
    ScheduleSpec,
    | 'title'
    | 'spec'
    | 'once'
    | 'timezone'
    | 'prompt'
    | 'session'
    | 'catchUp'
    | 'notify'
    | 'project'
    | 'model'
    | 'enabled'
  >
>;

export interface SchedulerOptions {
  file: string;
  /** Drives one turn for a fired trigger, which the signal stops; answers
   *  what became of it and the session it used so a `named` trigger can
   *  reuse it. */
  fire: (
    spec: ScheduleSpec,
    signal: AbortSignal,
  ) => Promise<{ sessionId?: string } & Omit<ScheduleRun, 'at'>>;
  /** A fire started or ended. */
  changed: () => void;
  log: (message: string) => void;
}

/** Parses a heartbeat `every` like `30m`, `2h`, `90s` to milliseconds. */
export function everyToMs(every: string): number | null {
  const m = /^(\d+)\s*(s|m|h|d)$/.exec(every.trim());
  if (!m) return null;
  const n = Number(m[1]);
  return n * { s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 }[m[2] as 's' | 'm' | 'h' | 'd'];
}

/** The machine's zone, which a caller that named none is scheduled in. */
function hostZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** A record names one instant or one rhythm, never both and never
 *  neither; a one-shot instant must parse, and a rhythm must be a cron
 *  expression the timer can arm. */
function checkTiming(spec: { spec?: string; once?: string; timezone?: string }): void {
  if ((spec.spec === undefined) === (spec.once === undefined)) {
    throw new Error('a schedule names either "spec" or "once"');
  }
  if (spec.once !== undefined && Number.isNaN(Date.parse(spec.once))) {
    throw new Error(`"once" is not a date: ${spec.once}`);
  }
  if (spec.once !== undefined && Date.parse(spec.once) <= Date.now()) {
    throw new Error(`"once" has already passed: ${spec.once}`);
  }
  if (spec.spec !== undefined && !spec.spec.startsWith('@every ')) {
    try {
      new Cron(spec.spec, { timezone: spec.timezone ?? hostZone() }).stop();
    } catch (e) {
      throw new Error(`"spec" is not a cron expression: ${e instanceof Error ? e.message : e}`);
    }
  }
}

export class Scheduler {
  private created: ScheduleSpec[] = [];
  private declaredState: Record<string, DeclaredState> = {};
  private runs: Record<string, ScheduleRun[]> = {};
  private declared = new Map<string, ScheduleSpec>();
  private readonly crons = new Map<string, Cron>();
  private readonly heartbeats = new Map<string, NodeJS.Timeout>();
  /** The fires in flight, by trigger; aborting one stops its turn. */
  private readonly firing = new Map<string, AbortController>();
  private suspended = false;

  constructor(private readonly options: SchedulerOptions) {}

  async init(): Promise<void> {
    try {
      const file = JSON.parse(await readFile(this.options.file, 'utf8')) as ScheduleFile;
      if (
        !Array.isArray(file.created) ||
        typeof file.declared !== 'object' ||
        typeof file.runs !== 'object'
      ) {
        throw new Error('not a schedule file');
      }
      this.created = file.created;
      this.declaredState = file.declared;
      this.runs = file.runs;
    } catch (e) {
      this.options.log(`schedules.json: ${e instanceof Error ? e.message : e} — starting empty`);
      this.created = [];
      this.declaredState = {};
      this.runs = {};
      await this.save();
    }
    this.reschedule();
  }

  /** Folds an app's declared schedules and heartbeat from its manifest,
   *  less the ones the record holds removed, paused where it holds a
   *  pause. Re-called whenever an app is (re)loaded, so a disabled app's
   *  declared triggers stop. */
  applyManifest(manifest: AppManifest, enabled: boolean): void {
    for (const [id] of this.declared) {
      if (id.startsWith(`${manifest.id}:`)) this.declared.delete(id);
    }
    const declare = (
      id: string,
      spec: Omit<ScheduleSpec, 'id' | 'app' | 'declared' | 'enabled'>,
    ) => {
      const state = this.declaredState[id] ?? {};
      if (state.removed) return;
      this.declared.set(id, {
        ...spec,
        id,
        app: manifest.id,
        declared: true,
        enabled: state.enabled !== false,
        ...(state.lastFiredAt && { lastFiredAt: state.lastFiredAt }),
      });
    };
    if (enabled) {
      for (const s of manifest.contributes?.schedules ?? []) {
        declare(`${manifest.id}:${s.id}`, {
          title: s.title ?? s.id,
          spec: s.spec,
          timezone: s.timezone ?? hostZone(),
          prompt: s.prompt,
          session: s.session === 'named' ? 'named' : 'new',
          catchUp: s.catchUp === 'once' ? 'once' : 'skip',
          notify: 'all',
        });
      }
      const hb = manifest.contributes?.heartbeat;
      const ms = hb ? everyToMs(hb.every) : null;
      if (hb && ms) {
        declare(`${manifest.id}:heartbeat`, {
          title: 'Heartbeat',
          spec: `@every ${ms}`,
          timezone: hostZone(),
          prompt: hb.prompt,
          session: 'named',
          catchUp: 'skip',
          notify: 'none',
          heartbeat: true,
        });
      }
    }
    this.reschedule();
  }

  /** Stops every timer until `resume`; the records stay as they are. */
  suspend(): void {
    if (this.suspended) return;
    this.suspended = true;
    this.reschedule();
  }

  /** Starts the timers again, with the usual catch-up for what passed. */
  resume(): void {
    if (!this.suspended) return;
    this.suspended = false;
    this.reschedule();
  }

  /** An app creating its own trigger at runtime (under the schedule
   *  grant); a second create with the same id retimes it. A caller that
   *  named no zone is scheduled in the machine's. */
  async create(app: string, draft: ScheduleDraft): Promise<void> {
    checkTiming(draft);
    const id = draft.id.startsWith(`${app}:`) ? draft.id : `${app}:${draft.id}`;
    const mine = this.created.filter((s) => s.app === app);
    if (mine.length >= CREATED_PER_APP && !mine.some((s) => s.id === id)) {
      throw new Error(
        `${app} already has ${CREATED_PER_APP} schedules, which is the most one app may hold. ` +
          `Remove one of its schedules before creating another.`,
      );
    }
    this.created = this.created.filter((s) => s.id !== id);
    this.created.push({
      ...draft,
      timezone: draft.timezone ?? hostZone(),
      id,
      app,
      enabled: draft.enabled !== false,
    });
    await this.save();
    this.reschedule();
  }

  /** Changes a created trigger; a declared one takes only a pause or its
   *  end, since the rest is its manifest's. */
  async set(app: string, id: string, patch: SchedulePatch): Promise<void> {
    const full = id.startsWith(`${app}:`) ? id : `${app}:${id}`;
    const declared = this.declared.get(full);
    if (declared && declared.app === app) {
      if (Object.keys(patch).some((k) => k !== 'enabled')) {
        throw new Error(`${full} is declared in ${app}'s manifest; only "enabled" can change.`);
      }
      declared.enabled = patch.enabled !== false;
      this.declaredState[full] = { ...this.declaredState[full], enabled: declared.enabled };
      await this.save();
      this.reschedule();
      return;
    }
    const entry = this.created.find((s) => s.id === full && s.app === app);
    if (!entry) throw new Error(`${app} has no schedule "${full}".`);
    const next: ScheduleSpec = { ...entry, ...patch };
    // A new instant or rhythm replaces the other and un-spends a one-shot.
    if (patch.once !== undefined) {
      delete next.spec;
      delete next.spent;
    }
    if (patch.spec !== undefined) {
      delete next.once;
      delete next.spent;
    }
    // A one-shot that fired keeps its past instant through any other change.
    if (patch.once !== undefined || patch.spec !== undefined) checkTiming(next);
    Object.assign(entry, next);
    for (const key of ['spec', 'once', 'spent'] as const) {
      if (next[key] === undefined) delete entry[key];
    }
    await this.save();
    this.reschedule();
  }

  /** Removes a trigger and its runs; a declared one stays removed through
   *  every load until its app is forgotten. */
  async remove(app: string, id: string): Promise<void> {
    const full = id.startsWith(`${app}:`) ? id : `${app}:${id}`;
    if (this.declared.get(full)?.app === app) {
      this.declared.delete(full);
      this.declaredState[full] = { ...this.declaredState[full], removed: true };
    }
    this.created = this.created.filter((s) => !(s.id === full && s.app === app));
    delete this.runs[full];
    await this.save();
    this.reschedule();
  }

  /** Every trigger (declared and created), each with its next fire and
   *  whether one is running. */
  list(): ScheduleView[] {
    return [...this.declared.values(), ...this.created].map((spec) => {
      const nextRunAt = this.next(spec);
      return {
        ...spec,
        ...(nextRunAt && { nextRunAt }),
        ...(this.firing.has(spec.id) && { running: true }),
      };
    });
  }

  /** Fires one trigger at once, paused or not, as a run of its own; its
   *  rhythm is untouched. Answers as the run starts. */
  run(id: string): void {
    const spec = [...this.declared.values(), ...this.created].find((s) => s.id === id);
    if (!spec) throw new Error(`no schedule "${id}"`);
    if (this.firing.has(id)) throw new Error(`${spec.title} is running already.`);
    void this.fire(spec);
  }

  /** Stops the run of one trigger; its turn ends as cancelled. */
  stop(id: string): void {
    const controller = this.firing.get(id);
    if (!controller) throw new Error(`no run of "${id}" is going`);
    controller.abort();
  }

  /** The runs of one trigger, newest first. */
  history(id: string): ScheduleRun[] {
    return [...(this.runs[id] ?? [])].reverse();
  }

  /** Drops an app's created triggers and their runs when it is
   *  uninstalled. */
  async forget(app: string): Promise<void> {
    this.created = this.created.filter((s) => s.app !== app);
    for (const id of Object.keys(this.declaredState)) {
      if (id.startsWith(`${app}:`)) delete this.declaredState[id];
    }
    for (const id of Object.keys(this.runs)) {
      if (id.startsWith(`${app}:`)) delete this.runs[id];
    }
    await this.save();
    this.reschedule();
  }

  /** The instant a trigger fires next, where it is armed. */
  private next(spec: ScheduleSpec): string | undefined {
    if (this.suspended || spec.enabled === false || spec.spent) return undefined;
    const every = spec.spec?.startsWith('@every ') ? Number(spec.spec.slice(7)) : null;
    if (every) {
      const from = spec.lastFiredAt ? Date.parse(spec.lastFiredAt) : Date.now();
      return new Date(from + every).toISOString();
    }
    return this.crons.get(spec.id)?.nextRun()?.toISOString();
  }

  private armed(): ScheduleSpec[] {
    if (this.suspended) return [];
    return [...this.declared.values(), ...this.created].filter(
      (s) => s.enabled !== false && !s.spent,
    );
  }

  private reschedule(): void {
    for (const cron of this.crons.values()) cron.stop();
    this.crons.clear();
    for (const timer of this.heartbeats.values()) clearInterval(timer);
    this.heartbeats.clear();

    for (const spec of this.armed()) {
      const every = spec.spec?.startsWith('@every ') ? Number(spec.spec.slice(7)) : null;
      if (every) {
        this.heartbeats.set(
          spec.id,
          setInterval(() => void this.fire(spec), every),
        );
        continue;
      }
      if (spec.once !== undefined) {
        const at = new Date(spec.once);
        if (at.getTime() <= Date.now()) {
          // The instant passed while the timers were down: run it once, or
          // let it go by, as `catchUp` says; either way it is spent.
          if (spec.catchUp === 'once' && !spec.lastFiredAt) void this.fire(spec);
          else void this.spend(spec);
          continue;
        }
        this.crons.set(spec.id, new Cron(at, { protect: true }, () => void this.fire(spec)));
        continue;
      }
      try {
        const cron = new Cron(
          spec.spec ?? '',
          { timezone: spec.timezone, protect: true },
          () => void this.fire(spec),
        );
        this.crons.set(spec.id, cron);
        // A missed window while asleep: run once, or skip to the next. The
        // first scheduled run after the last fire that is already due means
        // a window passed unattended.
        if (spec.catchUp === 'once' && spec.lastFiredAt) {
          const due = cron.nextRun(new Date(spec.lastFiredAt));
          if (due && due.getTime() <= Date.now()) void this.fire(spec);
        }
      } catch (e) {
        this.options.log(
          `schedule ${spec.id} has an invalid spec: ${e instanceof Error ? e.message : e}`,
        );
      }
    }
  }

  /** A one-shot that will not fire again. */
  private async spend(spec: ScheduleSpec): Promise<void> {
    spec.spent = true;
    spec.enabled = false;
    this.crons.get(spec.id)?.stop();
    this.crons.delete(spec.id);
    await this.save().catch(() => {});
  }

  /** One fire: a trigger whose run is still going records a skip. */
  private async fire(spec: ScheduleSpec): Promise<void> {
    const id = spec.id;
    const at = new Date().toISOString();
    if (this.firing.has(id)) {
      const run: ScheduleRun = { at, outcome: 'skipped', error: 'the last run was still going' };
      this.runs[id] = [...(this.runs[id] ?? []), run].slice(-RUNS_KEPT);
      await this.save().catch(() => {});
      return;
    }
    spec.lastFiredAt = at;
    // The stamp is what `catchUp` reads across the one sleep that matters,
    // a restart; a declared trigger keeps it in its state.
    if (spec.declared) this.declaredState[id] = { ...this.declaredState[id], lastFiredAt: at };
    const controller = new AbortController();
    this.firing.set(id, controller);
    this.options.changed();
    let run: ScheduleRun;
    try {
      const outcome = await this.options.fire(spec, controller.signal);
      if (spec.session !== 'new' && outcome.sessionId) spec.namedSession = outcome.sessionId;
      run = { at, ...outcome };
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      this.options.log(`schedule ${id} failed to fire: ${error}`);
      run = { at, outcome: 'failed', error };
    }
    this.firing.delete(id);
    this.runs[id] = [...(this.runs[id] ?? []), run].slice(-RUNS_KEPT);
    if (spec.once !== undefined) await this.spend(spec);
    await this.save().catch(() => {});
    this.options.changed();
  }

  private async save(): Promise<void> {
    const file: ScheduleFile = {
      created: this.created,
      declared: this.declaredState,
      runs: this.runs,
    };
    await writeFile(this.options.file, JSON.stringify(file, null, 2));
  }

  close(): void {
    for (const cron of this.crons.values()) cron.stop();
    for (const timer of this.heartbeats.values()) clearInterval(timer);
  }
}
