/**
 * The permission level, `<data>/levels.json`: what runs without asking,
 * per app over a global default. A level silences the card, never the
 * record. Bypass all permissions is an app's own level only, never the
 * global one. A file that does not parse stops the boot with its path.
 */
import { existsSync } from 'node:fs';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { LevelState, PermissionLevel } from '@hearthscale/contract';

const LEVELS = new Set<PermissionLevel>(['manual', 'auto', 'skip', 'bypass']);

/** The words the control shows for each level; the authority line uses
 *  the label the person read. */
export const LEVEL_LABELS: Record<PermissionLevel, string> = {
  manual: 'Supervised',
  auto: 'Auto',
  skip: 'Full access',
  bypass: 'Bypass all permissions',
};

export const isPermissionLevel = (value: unknown): value is PermissionLevel =>
  typeof value === 'string' && LEVELS.has(value as PermissionLevel);

/** What the file holds: the levels without the answer's availability. */
type LevelFile = Omit<LevelState, 'autoUnavailable'>;

export class LevelStore {
  private state: LevelFile = { global: 'manual', apps: {} };

  constructor(private readonly file: string) {}

  async load(): Promise<void> {
    if (!existsSync(this.file)) return;
    let parsed: Partial<LevelFile>;
    try {
      parsed = JSON.parse(await readFile(this.file, 'utf8')) as Partial<LevelFile>;
    } catch (e) {
      throw new Error(`${this.file} does not parse: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (!isPermissionLevel(parsed.global) || parsed.global === 'bypass')
      throw new Error(`${this.file} names no global level`);
    const apps: Record<string, PermissionLevel> = {};
    for (const [app, level] of Object.entries(parsed.apps ?? {})) {
      if (!isPermissionLevel(level)) throw new Error(`${this.file}: "${app}" has no valid level`);
      apps[app] = level;
    }
    this.state = { global: parsed.global, apps };
  }

  get(): LevelFile {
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
      if (level === 'bypass') throw new Error('Bypass all permissions is set for one app only');
      this.state = { ...this.state, global: level };
    } else {
      const apps = { ...this.state.apps };
      if (level === null) delete apps[app];
      else apps[app] = level;
      this.state = { ...this.state, apps };
    }
    const temp = join(dirname(this.file), `.${Date.now()}.levels.tmp`);
    await writeFile(temp, `${JSON.stringify(this.state, null, 2)}\n`);
    await rename(temp, this.file);
  }
}
