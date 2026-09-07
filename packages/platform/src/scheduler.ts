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
  /** The IANA zone the cron expression is read in, resolved when the
   *  record is made: every schedule carries one. */
  timezone: string;
  prompt: string;
  /** A new session each fire, one reused named session, or the session
   *  the creating call ran in, bound as `namedSession` at creation. */
  session: 'new' | 'named' | 'here';
  /** After a sleep past a fire, run once or skip the missed window. */
  catchUp: 'skip' | 'once';
  /** True for a manifest `heartbeat`; shown apart from schedules. */
  heartbeat?: boolean;
  lastFiredAt?: string;
  /** The reused session: bound at creation for `here`, on first fire for
   *  `named`. */
  namedSession?: string;
  /** A declared trigger is re-derived from the manifest each boot; a
   *  created one is durable until the app removes it. */
  declared?: boolean;
  enabled?: boolean;
}

/** `<data>/schedules.json`. A declared trigger is re-derived from its
 *  manifest each boot, so its stamp lives beside the created records
 *  rather than on one. */
interface ScheduleFile {
  created: ScheduleSpec[];
  declaredLastFired: Record<string, string>;
}

/** How many triggers one app may create. A scheduled prompt is
 *  model-authored text that becomes a future `user` entry, so the count
 *  is bounded and the list is the user's brake. */
const CREATED_PER_APP = 20;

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

/** The machine's zone, which a caller that named none is scheduled in. */
function hostZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export class Scheduler {
  private created: ScheduleSpec[] = [];
  private declaredLastFired: Record<string, string> = {};
  private declared = new Map<string, ScheduleSpec>();
  private readonly crons = new Map<string, Cron>();
  private readonly heartbeats = new Map<string, NodeJS.Timeout>();

  constructor(private readonly options: SchedulerOptions) {}

  async init(): Promise<void> {
    try {
      const file = JSON.parse(await readFile(this.options.file, 'utf8')) as ScheduleFile;
      if (!Array.isArray(file.created) || typeof file.declaredLastFired !== 'object') {
        throw new Error('not a schedule file');
      }
      this.created = file.created;
      this.declaredLastFired = file.declaredLastFired;
    } catch (e) {
      this.options.log(`schedules.json: ${e instanceof Error ? e.message : e} — starting empty`);
      this.created = [];
      this.declaredLastFired = {};
      await this.save();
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
          timezone: s.timezone ?? hostZone(),
          prompt: s.prompt,
          session: s.session === 'named' ? 'named' : 'new',
          catchUp: s.catchUp === 'once' ? 'once' : 'skip',
          declared: true,
          enabled: true,
          ...(this.declaredLastFired[id] && { lastFiredAt: this.declaredLastFired[id] }),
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
          timezone: hostZone(),
          prompt: hb.prompt,
          session: 'named',
          catchUp: 'skip',
          heartbeat: true,
          declared: true,
          enabled: true,
          ...(this.declaredLastFired[id] && { lastFiredAt: this.declaredLastFired[id] }),
        });
      }
    }
    this.reschedule();
  }

  /** An app creating its own trigger at runtime (under the schedule
   *  grant); a second create with the same id retimes it. A caller that
   *  named no zone is scheduled in the machine's. */
  async create(
    app: string,
    spec: Omit<ScheduleSpec, 'app' | 'declared' | 'timezone'> & { timezone?: string },
  ): Promise<void> {
    const id = spec.id.startsWith(`${app}:`) ? spec.id : `${app}:${spec.id}`;
    const mine = this.created.filter((s) => s.app === app);
    if (mine.length >= CREATED_PER_APP && !mine.some((s) => s.id === id)) {
      throw new Error(
        `${app} already has ${CREATED_PER_APP} schedules, which is the most one app may hold. ` +
          `Remove one of its schedules before creating another.`,
      );
    }
    this.created = this.created.filter((s) => s.id !== id);
    this.created.push({
      ...spec,
      timezone: spec.timezone ?? hostZone(),
      id,
      app,
      enabled: spec.enabled !== false,
    });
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
    if (!entry) throw new Error(`${app} has no schedule "${full}".`);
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

  /** One trigger by id, so a surface holding an id alone knows which app
   *  owns it and whether its manifest declared it. */
  find(id: string): ScheduleSpec | undefined {
    return this.declared.get(id) ?? this.created.find((s) => s.id === id);
  }

  /** Drops an app's created triggers when it is uninstalled. */
  async forget(app: string): Promise<void> {
    this.created = this.created.filter((s) => s.app !== app);
    for (const id of Object.keys(this.declaredLastFired)) {
      if (id.startsWith(`${app}:`)) delete this.declaredLastFired[id];
    }
    await this.save();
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
    // A declared trigger is re-derived from its manifest at every boot, so
    // its stamp is kept beside the created records: without it `catchUp`
    // is inert across the one sleep that matters, a restart.
    if (spec.declared) this.declaredLastFired[spec.id] = spec.lastFiredAt;
    try {
      const outcome = await this.options.fire(spec);
      if (spec.session !== 'new' && outcome?.sessionId) spec.namedSession = outcome.sessionId;
    } catch (e) {
      this.options.log(`schedule ${id} failed to fire: ${e instanceof Error ? e.message : e}`);
    }
    await this.save().catch(() => {});
  }

  private async save(): Promise<void> {
    const file: ScheduleFile = {
      created: this.created,
      declaredLastFired: this.declaredLastFired,
    };
    await writeFile(this.options.file, JSON.stringify(file, null, 2));
  }

  close(): void {
    for (const cron of this.crons.values()) cron.stop();
    for (const timer of this.heartbeats.values()) clearInterval(timer);
  }
}
