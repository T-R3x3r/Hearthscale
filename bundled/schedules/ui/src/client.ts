/**
 * What the page asks its backend, typed: every call here is one `ctx.call`
 * handler in `backend.js`, which holds the capability and answers from the
 * core. The page itself reaches the core through nothing else.
 */
import type {
  AppClient,
  AppFacts,
  JsonValue,
  ScheduleDraft,
  ScheduleEntry,
  SchedulePatch,
  ScheduleRun,
} from '@hearthscale/app';

export type Schedule = ScheduleEntry;
export type { AppFacts, ScheduleDraft, SchedulePatch, ScheduleRun };

/** A schedule another app offers under `extends.schedules`, as its block
 *  names it; accepting one creates a schedule for that app. */
export interface Suggestion {
  app: string;
  title: string;
  prompt: string;
  repeat: 'daily' | 'weekdays' | 'weekly' | 'monthly';
  /** A weekday name for `weekly`, a day of the month for `monthly`. */
  on?: string;
  /** `HH:MM`. */
  at?: string;
}

export interface Listing {
  schedules: Schedule[];
  apps: AppFacts[];
  suggestions: Suggestion[];
}

export interface HistoryRow extends ScheduleRun {
  schedule: string;
}

export interface AppChoices {
  models: { id: string; name: string; provider: string }[];
  choice:
    { model: string; chosen: boolean } | { model: null; reason: string; candidates: string[] };
  projects: { id: string; name: string }[];
}

export class Backend {
  constructor(private readonly client: AppClient) {}

  private call<T>(name: string, body?: JsonValue): Promise<T> {
    return this.client.call(name, body) as Promise<T>;
  }

  list(): Promise<Listing> {
    return this.call('list');
  }

  history(): Promise<HistoryRow[]> {
    return this.call('history');
  }

  runs(id: string): Promise<ScheduleRun[]> {
    return this.call('runs', { id });
  }

  choices(app: string): Promise<AppChoices> {
    return this.call('choices', { app });
  }

  create(app: string, draft: ScheduleDraft): Promise<void> {
    return this.call('create', { app, draft: draft as unknown as JsonValue });
  }

  set(app: string, id: string, patch: SchedulePatch): Promise<void> {
    return this.call('set', { app, id, patch: patch as unknown as JsonValue });
  }

  remove(app: string, id: string): Promise<void> {
    return this.call('remove', { app, id });
  }

  runNow(id: string): Promise<void> {
    return this.call('runNow', { id });
  }

  stop(id: string): Promise<void> {
    return this.call('stop', { id });
  }
}
