/**
 * Projects: one folder per project under its app's workspace, recorded in
 * `<data>/projects.json` with the instructions the project's sessions
 * read. Which sessions belong to a project lives on the sessions — their
 * filing entry — never here. Deleting a project drops the record and
 * leaves the folder where it is.
 */
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ProjectRecord } from '@hearthscale/contract';

const NAME_PATTERN = /^[^<>:"/\\|?*]{1,80}$/;

/** A project name is its folder name, so it must be one Windows and POSIX
 *  both accept: no path separators or reserved characters, no leading or
 *  trailing space, no trailing dot, at most 80 characters. */
export function validProjectName(name: string): boolean {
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

export class ProjectStore {
  private projects: Stored[] = [];

  constructor(
    private readonly file: string,
    /** The workspace folder of an app that supports projects; null otherwise. */
    private readonly workspaceOf: (app: string) => string | null,
  ) {}

  async load(): Promise<void> {
    try {
      const parsed = JSON.parse(await readFile(this.file, 'utf8')) as unknown;
      this.projects = Array.isArray(parsed) ? (parsed as Stored[]) : [];
    } catch {
      this.projects = [];
    }
  }

  private withFolder(p: Stored): ProjectRecord {
    const root = this.workspaceOf(p.app);
    return { ...p, folder: root ? join(root, p.name) : null };
  }

  list(app?: string): ProjectRecord[] {
    return this.projects.filter((p) => !app || p.app === app).map((p) => this.withFolder(p));
  }

  get(id: string): ProjectRecord | null {
    const found = this.projects.find((p) => p.id === id);
    return found ? this.withFolder(found) : null;
  }

  private taken(app: string, name: string, except?: string): boolean {
    const key = name.toLowerCase();
    return this.projects.some(
      (p) => p.app === app && p.id !== except && p.name.toLowerCase() === key,
    );
  }

  async create(app: string, name: string): Promise<ProjectRecord> {
    if (!validProjectName(name)) throw new Error('that is not a valid folder name');
    const root = this.workspaceOf(app);
    if (!root) throw new Error(`the app "${app}" has no workspace for projects`);
    if (this.taken(app, name)) throw new Error(`a project named "${name}" already exists`);
    await mkdir(join(root, name), { recursive: true });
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
    const root = this.workspaceOf(record.app);
    if (root && record.name !== name) {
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
    return writeFile(this.file, JSON.stringify(this.projects, null, 2));
  }
}
