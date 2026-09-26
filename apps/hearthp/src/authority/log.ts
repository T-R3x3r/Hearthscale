/**
 * The append-only authority log, `<data>/authority.jsonl`: one line per act
 * that creates, moves or removes authority, with the answering principal.
 * The state files are state; this is history, and it has a reader because
 * a write-only log answers nothing.
 */
import { appendFile, readFile } from 'node:fs/promises';
import type {
  AuthorityAct,
  AuthorityEntry,
  PlatformEvent,
  PrincipalRef,
} from '@hearthscale/contract';

export class AuthorityLog {
  private seq = 0;

  constructor(
    private readonly file: string,
    private readonly emit: (event: PlatformEvent) => void,
  ) {}

  /** Reads the last sequence number so new lines continue it. */
  async init(): Promise<void> {
    const last = (await this.read()).at(-1);
    this.seq = last?.seq ?? 0;
  }

  async append(by: PrincipalRef, act: AuthorityAct): Promise<AuthorityEntry> {
    const line: AuthorityEntry = { seq: ++this.seq, at: new Date().toISOString(), by, ...act };
    await appendFile(this.file, `${JSON.stringify(line)}\n`);
    this.emit({ type: 'authority.appended', seq: line.seq });
    return line;
  }

  /** The entries after a sequence number, at most `limit`. */
  async after(seq: number, limit: number): Promise<AuthorityEntry[]> {
    return (await this.read()).filter((entry) => entry.seq > seq).slice(0, limit);
  }

  private async read(): Promise<AuthorityEntry[]> {
    let text: string;
    try {
      text = await readFile(this.file, 'utf8');
    } catch {
      return [];
    }
    const entries: AuthorityEntry[] = [];
    for (const line of text.split('\n')) {
      if (!line) continue;
      try {
        entries.push(JSON.parse(line) as AuthorityEntry);
      } catch {
        // A torn last line from a crash is not an act.
      }
    }
    return entries;
  }
}
