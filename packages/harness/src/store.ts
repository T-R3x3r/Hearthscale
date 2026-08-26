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
  /** The harness this session runs under. A session that names none, or
   *  names one that is not installed, runs under the default harness. */
  harness?: string;
  /** The model this session's turns request; absent means the server's
   *  default chat model. Cloud-provider ids pass through unchanged. */
  model?: string;
  createdAt: string;
  updatedAt: string;
  /** The full transcript, never truncated — surfaces render all of it. */
  messages: ChatMessage[];
  /** Set once the conversation outgrows the model's context: the model
   *  sees this summary plus `messages` from `tailStart` on, while the
   *  stored transcript above stays complete. */
  compaction?: { summary: string; tailStart: number };
}

export class SessionStore {
  constructor(private readonly dir: string) {}

  async init(): Promise<void> {
    await mkdir(this.dir, { recursive: true });
  }

  /** Every readable session, newest first. A file that does not parse is
   *  reported and skipped — it stays on disk and never hides the rest. */
  async list(): Promise<SessionData[]> {
    const files = await readdir(this.dir);
    const sessions: SessionData[] = [];
    for (const f of files.filter((f) => f.endsWith('.json'))) {
      try {
        sessions.push(await this.readFile(join(this.dir, f)));
      } catch (e) {
        console.warn(`unreadable session file ${f}: ${e instanceof Error ? e.message : e}`);
      }
    }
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
    const text = await readFile(path, 'utf8');
    // A byte-order mark (an outside editor's, typically) is not content.
    const clean = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
    return JSON.parse(clean) as SessionData;
  }
}
