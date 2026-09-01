/**
 * The secret store seam. The real implementation is the OS keychain
 * (Credential Manager, Keychain, Secret Service); a fixed-token store
 * exists for the dev runner. Secrets never live in plain files.
 */
import { Entry } from '@napi-rs/keyring';

export interface SecretStore {
  get(account: string): Promise<string | null>;
  set(account: string, value: string): Promise<void>;
  delete(account: string): Promise<void>;
}

/** The keychain, namespaced by data root so a scratch daemon and a real
 *  one keep separate tokens. */
export class KeychainSecretStore implements SecretStore {
  private readonly service: string;

  constructor(dataRoot: string) {
    this.service = `hearthscale-platform (${dataRoot})`;
  }

  async get(account: string): Promise<string | null> {
    try {
      return new Entry(this.service, account).getPassword();
    } catch {
      return null;
    }
  }

  async set(account: string, value: string): Promise<void> {
    new Entry(this.service, account).setPassword(value);
  }

  async delete(account: string): Promise<void> {
    try {
      new Entry(this.service, account).deletePassword();
    } catch {
      // A secret that never existed deletes to the same end state.
    }
  }
}

/** A store for `pnpm serve`: the API token is fixed for driving by hand,
 *  and every other account lives in memory for the process lifetime. */
export class FixedSecretStore implements SecretStore {
  private readonly rest = new Map<string, string>();

  constructor(private readonly token: string) {}

  async get(account: string): Promise<string | null> {
    if (account === 'token') return this.token;
    return this.rest.get(account) ?? null;
  }

  async set(account: string, value: string): Promise<void> {
    if (account !== 'token') this.rest.set(account, value);
  }

  async delete(account: string): Promise<void> {
    this.rest.delete(account);
  }
}
