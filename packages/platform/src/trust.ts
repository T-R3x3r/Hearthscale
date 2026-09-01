/**
 * The skip, persisted as one JSON file: silences every call that would
 * otherwise ask, per app and then globally. It silences the prompt, never
 * the record.
 */
import { readFile, writeFile } from 'node:fs/promises';
import type { TrustState } from '@hearthscale/contract';

export class TrustStore {
  private state: TrustState = { global: false, apps: [] };

  constructor(private readonly file: string) {}

  async load(): Promise<void> {
    try {
      const parsed = JSON.parse(await readFile(this.file, 'utf8')) as Partial<TrustState>;
      this.state = {
        global: parsed.global === true,
        apps: Array.isArray(parsed.apps) ? parsed.apps.filter((a) => typeof a === 'string') : [],
      };
    } catch {
      this.state = { global: false, apps: [] };
    }
  }

  get(): TrustState {
    return { global: this.state.global, apps: [...this.state.apps] };
  }

  skipCovers(appId: string): boolean {
    return this.state.global || this.state.apps.includes(appId);
  }

  async set(next: TrustState): Promise<void> {
    this.state = { global: next.global === true, apps: [...new Set(next.apps)] };
    await writeFile(this.file, JSON.stringify(this.state, null, 2));
  }
}
