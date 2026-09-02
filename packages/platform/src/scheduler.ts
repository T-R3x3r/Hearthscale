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
 * app's skip applies to it like any of its turns.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { Cron } from 'croner';
import type { AppManifest } from '@hearthscale/contract';

export interface ScheduleSpec {
  /** `app:<id>` unique within the app; a declared id is stable. */
  id: string;
  app: string;
  /** A cron expression (declared or created) or, for a heartbeat, the
   *  synthesized `@every <ms>` form. */
  spec: string;
  timezone?: string;
  prompt: string;
  /** A new session each fire, or one reused named session. */
  session: 'new' | 'named';
  /** After a sleep past a fire, run once or skip the missed window. */
  catchUp: 'skip' | 'once';
  /** True for a manifest `heartbeat`; shown apart from schedules. */
  heartbeat?: boolean;
  lastFiredAt?: string;
  /** The reused session for a `named` trigger, set on first fire. */
  namedSession?: string;
  /** A declared trigger is re-derived from the manifest each boot; a
   *  created one is durable until the app removes it. */
  declared?: boolean;
  enabled?: boolean;
}

export interface SchedulerOptions {
  file: string;
  /** Drives one turn for a fired trigger; returns the session it used so
   *  a `named` trigger can reuse it next time. */
  fire: (spec: ScheduleSpec) => Promise<{ sessionId: string } | void>;
  log: (message: string) => void;
}

/** Parses a heartbeat `every` like `30m`, `2h`, `90s` to milliseconds. */
export function everyToMs(every: string): number | null {
  const m = /^(\d+)\s*(s|m|h|d)$/.exec(every.trim());
  if (!m) return null;
  const n = Number(m[1]);
  return n * { s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 }[m[2] as 's' | 'm' | 'h' | 'd'];
}

export class Scheduler {
  private created: ScheduleSpec[] = [];
  private declared = new Map<string, ScheduleSpec>();
  private readonly crons = new Map<string, Cron>();
  private readonly heartbeats = new Map<string, NodeJS.Timeout>();

  constructor(private readonly options: SchedulerOptions) {}

  async init(): Promise<void> {
    try {
      this.created = JSON.parse(await readFile(this.options.file, 'utf8')) as ScheduleSpec[];
    } catch {
      this.created = [];
    }
    this.reschedule();
  }

  /** Folds an app's declared schedules and heartbeat from its manifest.
   *  Re-called whenever an app is (re)loaded, so a disabled app's
   *  declared triggers stop. */
  applyManifest(manifest: AppManifest, enabled: boolean): void {
    for (const [id] of this.declared) {
      if (id.startsWith(`${manifest.id}:`)) this.declared.delete(id);
    }
    if (enabled) {
      for (const s of manifest.contributes?.schedules ?? []) {
        const id = `${manifest.id}:${s.id}`;
        this.declared.set(id, {
          id,
          app: manifest.id,
          spec: s.spec,
          timezone: s.timezone,
          prompt: s.prompt,
          session: s.session === 'named' ? 'named' : 'new',
          catchUp: s.catchUp === 'once' ? 'once' : 'skip',
          declared: true,
          enabled: true,
        });
      }
      const hb = manifest.contributes?.heartbeat;
      const ms = hb ? everyToMs(hb.every) : null;
      if (hb && ms) {
        const id = `${manifest.id}:heartbeat`;
        this.declared.set(id, {
          id,
          app: manifest.id,
          spec: `@every ${ms}`,
          prompt: hb.prompt,
          session: 'named',
          catchUp: 'skip',
          heartbeat: true,
          declared: true,
          enabled: true,
        });
      }
    }
    this.reschedule();
  }

  /** An app creating its own trigger at runtime (under the schedule
   *  grant); a second create with the same id retimes it. */
  async create(app: string, spec: Omit<ScheduleSpec, 'app' | 'declared'>): Promise<void> {
    const id = spec.id.startsWith(`${app}:`) ? spec.id : `${app}:${spec.id}`;
    this.created = this.created.filter((s) => s.id !== id);
    this.created.push({ ...spec, id, app, enabled: spec.enabled !== false });
    await this.save();
    this.reschedule();
  }

  async set(
    app: string,
    id: string,
    patch: { spec?: string; prompt?: string; enabled?: boolean },
  ): Promise<void> {
    const full = id.startsWith(`${app}:`) ? id : `${app}:${id}`;
    const entry = this.created.find((s) => s.id === full && s.app === app);
    if (!entry) return;
    Object.assign(entry, patch);
    await this.save();
    this.reschedule();
  }

  async remove(app: string, id: string): Promise<void> {
    const full = id.startsWith(`${app}:`) ? id : `${app}:${id}`;
    this.created = this.created.filter((s) => !(s.id === full && s.app === app));
    await this.save();
    this.reschedule();
  }

  /** Every trigger for the settings list (declared and created). */
  list(): ScheduleSpec[] {
    return [...this.declared.values(), ...this.created];
  }

  /** Drops an app's created triggers when it is uninstalled. */
  async forget(app: string): Promise<void> {
    const before = this.created.length;
    this.created = this.created.filter((s) => s.app !== app);
    if (this.created.length !== before) await this.save();
    this.reschedule();
  }

  private all(): ScheduleSpec[] {
    return [...this.declared.values(), ...this.created].filter((s) => s.enabled !== false);
  }

  private reschedule(): void {
    for (const cron of this.crons.values()) cron.stop();
    this.crons.clear();
    for (const timer of this.heartbeats.values()) clearInterval(timer);
    this.heartbeats.clear();

    for (const spec of this.all()) {
      const every = spec.spec.startsWith('@every ') ? Number(spec.spec.slice(7)) : null;
      if (every) {
        this.heartbeats.set(
          spec.id,
          setInterval(() => void this.fire(spec.id), every),
        );
        continue;
      }
      try {
        const cron = new Cron(
          spec.spec,
          { timezone: spec.timezone, protect: true },
          () => void this.fire(spec.id),
        );
        this.crons.set(spec.id, cron);
        // A missed window while asleep: run once, or skip to the next. The
        // first scheduled run after the last fire that is already due means
        // a window passed unattended.
        if (spec.catchUp === 'once' && spec.lastFiredAt) {
          const due = cron.nextRun(new Date(spec.lastFiredAt));
          if (due && due.getTime() <= Date.now()) void this.fire(spec.id);
        }
      } catch (e) {
        this.options.log(
          `schedule ${spec.id} has an invalid spec: ${e instanceof Error ? e.message : e}`,
        );
      }
    }
  }

  private async fire(id: string): Promise<void> {
    const spec = this.all().find((s) => s.id === id);
    if (!spec) return;
    spec.lastFiredAt = new Date().toISOString();
    try {
      const outcome = await this.options.fire(spec);
      if (spec.session === 'named' && outcome?.sessionId) spec.namedSession = outcome.sessionId;
    } catch (e) {
      this.options.log(`schedule ${id} failed to fire: ${e instanceof Error ? e.message : e}`);
    }
    // A created trigger's `lastFiredAt` and named session are durable so a
    // restart resumes; a declared one is re-derived from the manifest.
    if (!spec.declared) await this.save().catch(() => {});
  }

  private async save(): Promise<void> {
    await writeFile(this.options.file, JSON.stringify(this.created, null, 2));
  }

  close(): void {
    for (const cron of this.crons.values()) cron.stop();
    for (const timer of this.heartbeats.values()) clearInterval(timer);
  }
}
