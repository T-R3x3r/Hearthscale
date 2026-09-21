/**
 * The append-only authority log: one line per act that creates or removes
 * authority, with the label the user saw. The state files (`grants.json`,
 * `surfaces.json`, `levels.json`) are state; this is history — the answer
 * to "what did I allow, and when".
 */
import { appendFile } from 'node:fs/promises';

export type AuthorityEvent =
  | 'surface.paired'
  | 'surface.unpaired'
  | 'grant.added'
  | 'grant.revoked'
  | 'level.changed'
  | 'app.enabled'
  | 'app.removed'
  | 'app.disabled'
  | 'app.dev-linked'
  | 'app.inference'
  | 'connector.installed'
  | 'connector.removed'
  | 'connector.attached'
  | 'connector.detached'
  | 'connector.disabled'
  | 'connector.enabled'
  | 'connector.tools-accepted'
  | 'connector.tool-off'
  | 'connector.logout'
  | 'reader.promoted'
  | 'reader.unpromoted'
  | 'account.linked'
  | 'account.unlinked';

export class AuthorityLog {
  constructor(private readonly file: string) {}

  async append(
    event: AuthorityEvent,
    label: string,
    fields?: Record<string, unknown>,
  ): Promise<void> {
    const line = JSON.stringify({ at: new Date().toISOString(), event, label, ...fields });
    await appendFile(this.file, line + '\n');
  }
}
