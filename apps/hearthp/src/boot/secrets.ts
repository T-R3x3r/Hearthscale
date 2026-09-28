/**
 * The secret stores: the OS keychain (Credential Manager, Keychain, Secret
 * Service), one service for the platform's own secrets and one for the
 * apps', each namespaced by data root so a scratch daemon and a real one
 * keep separate entries. Secrets never live in plain files.
 */
import { Entry, findCredentials } from '@napi-rs/keyring';

export class KeychainStore {
  constructor(private readonly service: string) {}

  /** The accounts this service holds whose name starts with the prefix. */
  accounts(prefix: string): string[] {
    return findCredentials(this.service)
      .map((c) => c.account)
      .filter((account) => account.startsWith(prefix));
  }

  get(account: string): string | null {
    return new Entry(this.service, account).getPassword();
  }

  set(account: string, value: string): void {
    new Entry(this.service, account).setPassword(value);
  }

  delete(account: string): void {
    try {
      new Entry(this.service, account).deletePassword();
    } catch {
      // A secret that never existed deletes to the same end state.
    }
  }
}

/** The keychain service the platform's own secrets live under. */
export const platformService = (dataRoot: string) => `hearthscale-platform (${dataRoot})`;

export const platformSecrets = (dataRoot: string) => new KeychainStore(platformService(dataRoot));

/** The keychain service the apps' secrets live under, one account per
 *  `app:<id>/<name>`. */
const appsService = (dataRoot: string) => `hearthscale-apps (${dataRoot})`;

export const appsSecrets = (dataRoot: string) => new KeychainStore(appsService(dataRoot));

/** A keychain that answers at all, checked once at boot: a headless
 *  Linux with no Secret Service refuses to start and says so, because
 *  there is no plaintext token file. */
export function checkKeychain(store: KeychainStore): void {
  try {
    store.get('probe');
  } catch (e) {
    throw new Error(
      `the OS keychain does not answer (${e instanceof Error ? e.message : String(e)}); Hearthscale keeps its tokens there and nowhere else`,
    );
  }
}
