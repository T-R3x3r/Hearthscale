/**
 * The permission level, persisted as one JSON file: what runs without
 * asking, per app over a global default. A level silences the prompt,
 * never the record.
 */
import { readFile, writeFile } from 'node:fs/promises';
import type { LevelState, PermissionLevel } from '@hearthscale/contract';

const LEVELS = new Set<PermissionLevel>(['manual', 'auto', 'skip']);

export const isPermissionLevel = (value: unknown): value is PermissionLevel =>
  typeof value === 'string' && LEVELS.has(value as PermissionLevel);

export class LevelStore {
  private state: LevelState = { global: 'manual', apps: {} };

  constructor(private readonly file: string) {}

  async load(): Promise<void> {
    try {
      const parsed = JSON.parse(await readFile(this.file, 'utf8')) as Partial<LevelState>;
      const apps: Record<string, PermissionLevel> = {};
      for (const [app, level] of Object.entries(parsed.apps ?? {})) {
        if (isPermissionLevel(level)) apps[app] = level;
      }
      this.state = { global: isPermissionLevel(parsed.global) ? parsed.global : 'manual', apps };
    } catch {
      this.state = { global: 'manual', apps: {} };
    }
  }

  get(): LevelState {
    return { global: this.state.global, apps: { ...this.state.apps } };
  }

  /** The level one app runs under: its own, or the global one. */
  levelFor(appId: string): PermissionLevel {
    return this.state.apps[appId] ?? this.state.global;
  }

  /** One assignment: the global level, or one app's entry, which `null`
   *  deletes so the app follows the global level again. */
  async set(app: string | undefined, level: PermissionLevel | null): Promise<void> {
    if (app === undefined) {
      if (level === null) throw new Error('the global level cannot be cleared');
      this.state = { ...this.state, global: level };
    } else {
      const apps = { ...this.state.apps };
      if (level === null) delete apps[app];
      else apps[app] = level;
      this.state = { ...this.state, apps };
    }
    await writeFile(this.file, JSON.stringify(this.state, null, 2));
  }
}
