/**
 * The session store: one JSON file per session under the data directory.
 * Conversation history lives here, on the device — never on a server —
 * and every surface reads the same store through the session API.
 */
import { mkdir, readdir, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { ChatMessage } from '@hearthscale/contract';

export interface SessionData {
  id: string;
  /** Shown in session lists; derived from the first user message. */
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
}

export class SessionStore {
  constructor(private readonly dir: string) {}

  async init(): Promise<void> {
    await mkdir(this.dir, { recursive: true });
  }

  async list(): Promise<SessionData[]> {
    const files = await readdir(this.dir);
    const sessions = await Promise.all(
      files
        .filter((f) => f.endsWith('.json'))
        .map((f) => this.readFile(join(this.dir, f))),
    );
    return sessions.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async read(id: string): Promise<SessionData | null> {
    try {
      return await this.readFile(this.path(id));
    } catch {
      return null;
    }
  }

  async write(session: SessionData): Promise<void> {
    await writeFile(this.path(session.id), JSON.stringify(session, null, 2));
  }

  async remove(id: string): Promise<void> {
    await rm(this.path(id), { force: true });
  }

  private path(id: string): string {
    return join(this.dir, `${id}.json`);
  }

  private async readFile(path: string): Promise<SessionData> {
    return JSON.parse(await readFile(path, 'utf8')) as SessionData;
  }
}
