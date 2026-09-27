/**
 * Projects: one folder per project under its app's workspace, recorded in
 * `<data>/projects.json` with the instructions the project's sessions
 * read. Which sessions belong to a project lives on the sessions, in
 * their filing entry, never here. A rename moves the folder; a delete
 * drops the record and leaves the folder where it is.
 */
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { ProjectRecord } from '@hearthscale/contract';
import { atomicWrite } from '../tools/write.ts';

const NAME_PATTERN = /^[^<>:"/\\|?*]{1,80}$/;

/** A project name is its folder name, so it must be one Windows and POSIX
 *  both accept: no path separators or reserved characters, no leading or
 *  trailing space, no trailing dot, at most 80 characters. */
function validProjectName(name: string): boolean {
  return (
    name === name.trim() &&
    name !== '.' &&
    name !== '..' &&
    !name.endsWith('.') &&
    NAME_PATTERN.test(name) &&
    ![...name].some((c) => c.charCodeAt(0) < 32)
  );
}

type Stored = Omit<ProjectRecord, 'folder'>;

export interface ProjectStoreOptions {
  file: string;
  /** The workspace folder of an app. */
  workspaceOf(app: string): string;
}

export class ProjectStore {
  private projects: Stored[] = [];

  constructor(private readonly options: ProjectStoreOptions) {}

  /** Reads the file; a file that does not parse stops the boot with its
   *  path rather than loading as empty and being overwritten. */
  async load(): Promise<void> {
    let raw: string;
    try {
      raw = await readFile(this.options.file, 'utf8');
    } catch {
      this.projects = [];
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (e) {
      throw new Error(
        `${this.options.file} does not parse (${e instanceof Error ? e.message : String(e)})`,
      );
    }
    if (!Array.isArray(parsed)) throw new Error(`${this.options.file} is not a list`);
    this.projects = parsed as Stored[];
  }

  private withFolder(p: Stored): ProjectRecord {
    return { ...p, folder: join(this.options.workspaceOf(p.app), p.name) };
  }

  list(app?: string): ProjectRecord[] {
    return this.projects
      .filter((p) => !app || p.app === app)
      .sort((a, b) => b.rank - a.rank)
      .map((p) => this.withFolder(p));
  }

  get(id: string): ProjectRecord | null {
    const found = this.projects.find((p) => p.id === id);
    return found ? this.withFolder(found) : null;
  }

  /** Why a session of this app's agent cannot be filed in the project, or
   *  null when it can: a project holds its own app's sessions, and only
   *  the default agent's. */
  fileRefusal(project: string, app: string, agent: string): string | null {
    if (this.get(project)?.app !== app) return 'no such project in this app';
    if (agent !== 'agent') return 'only the default agent’s conversations are filed into projects';
    return null;
  }

  /** Names are unique per app without regard to case. */
  private taken(app: string, name: string, except?: string): boolean {
    const key = name.toLowerCase();
    return this.projects.some(
      (p) => p.app === app && p.id !== except && p.name.toLowerCase() === key,
    );
  }

  async create(app: string, name: string): Promise<ProjectRecord> {
    if (!validProjectName(name)) throw new Error('that is not a valid folder name');
    if (this.taken(app, name)) throw new Error(`a project named "${name}" already exists`);
    await mkdir(join(this.options.workspaceOf(app), name), { recursive: true });
    const record: Stored = {
      id: randomUUID(),
      app,
      name,
      instructions: '',
      rank: Date.now(),
      createdAt: new Date().toISOString(),
    };
    this.projects.push(record);
    await this.save();
    return this.withFolder(record);
  }

  /** Renames the record and its folder together. */
  async rename(id: string, name: string): Promise<ProjectRecord> {
    const record = this.projects.find((p) => p.id === id);
    if (!record) throw new Error('no such project');
    if (!validProjectName(name)) throw new Error('that is not a valid folder name');
    if (this.taken(record.app, name, id)) {
      throw new Error(`a project named "${name}" already exists`);
    }
    const root = this.options.workspaceOf(record.app);
    if (record.name !== name) {
      const from = join(root, record.name);
      const exists = await stat(from)
        .then(() => true)
        .catch(() => false);
      if (exists) await rename(from, join(root, name));
      else await mkdir(join(root, name), { recursive: true });
    }
    record.name = name;
    await this.save();
    return this.withFolder(record);
  }

  async update(
    id: string,
    patch: { instructions?: string; rank?: number },
  ): Promise<ProjectRecord> {
    const record = this.projects.find((p) => p.id === id);
    if (!record) throw new Error('no such project');
    if (patch.instructions !== undefined) record.instructions = patch.instructions;
    if (patch.rank !== undefined) record.rank = patch.rank;
    await this.save();
    return this.withFolder(record);
  }

  async delete(id: string): Promise<boolean> {
    const before = this.projects.length;
    this.projects = this.projects.filter((p) => p.id !== id);
    if (this.projects.length === before) return false;
    await this.save();
    return true;
  }

  private save(): Promise<void> {
    return atomicWrite(this.options.file, JSON.stringify(this.projects, null, 2));
  }
}
