/**
 * The secret stores: the OS keychain (Credential Manager, Keychain, Secret
 * Service), one service for the platform's own secrets and one for the
 * apps', each namespaced by data root so a scratch daemon and a real one
 * keep separate entries. Secrets never live in plain files. A Windows
 * credential holds at most 1280 UTF-16 units, so a longer value is kept
 * in parts: the account holds the first, and `part<n>:<account>` the
 * rest, on every system alike.
 */
import { Entry, findCredentials } from '@napi-rs/keyring';

/** The most UTF-16 units one part holds. */
const PART = 1280;
const CONTINUATION = /^part(\d+):/;

const partAccount = (account: string, n: number) => `part${n}:${account}`;

/** Whether a part is full, so a next part may follow it: a cut before
 *  the second half of a surrogate pair leaves a full part one unit
 *  short. */
const full = (part: string) => part.length >= PART - 1;

/** A value cut into parts, never between the two halves of a surrogate
 *  pair. */
function parts(value: string): string[] {
  const out: string[] = [];
  let at = 0;
  while (at < value.length) {
    let end = Math.min(at + PART, value.length);
    const last = value.charCodeAt(end - 1);
    if (end < value.length && last >= 0xd800 && last <= 0xdbff) end -= 1;
    out.push(value.slice(at, end));
    at = end;
  }
  return out.length > 0 ? out : [''];
}

export class KeychainStore {
  constructor(private readonly service: string) {}

  /** The accounts this service holds whose name starts with the prefix. */
  accounts(prefix: string): string[] {
    return findCredentials(this.service)
      .map((c) => c.account)
      .filter((account) => account.startsWith(prefix) && !CONTINUATION.test(account));
  }

  get(account: string): string | null {
    const first = this.head(account);
    if (first === null) return null;
    let value = first;
    let part = first;
    for (let n = 1; full(part); n++) {
      const next = new Entry(this.service, partAccount(account, n)).getPassword();
      if (next === null) break;
      value += next;
      part = next;
    }
    return value;
  }

  set(account: string, value: string): void {
    const before = this.head(account);
    const cut = parts(value);
    new Entry(this.service, account).setPassword(cut[0]!);
    for (let n = 1; n < cut.length; n++) {
      new Entry(this.service, partAccount(account, n)).setPassword(cut[n]!);
    }
    if (before !== null && full(before)) this.dropParts(account, cut.length);
  }

  delete(account: string): void {
    const before = this.head(account);
    try {
      new Entry(this.service, account).deletePassword();
    } catch {
      // A secret that never existed deletes to the same end state.
    }
    if (before !== null && full(before)) this.dropParts(account, 1);
  }

  /** The first part of an account's value, or null. */
  private head(account: string): string | null {
    return new Entry(this.service, account).getPassword();
  }

  /** Deletes the parts of an account from the `from`th on, which a
   *  longer value before this one left, found by listing the service so
   *  a gap in the numbers hides none. The listing reads every secret of
   *  the service, so it runs only when the value before held a full
   *  first part, which alone can have more. */
  private dropParts(account: string, from: number): void {
    for (const { account: name } of findCredentials(this.service)) {
      const part = CONTINUATION.exec(name);
      if (part && Number(part[1]) >= from && name.slice(part[0].length) === account) {
        new Entry(this.service, name).deletePassword();
      }
    }
  }
}

/** The keychain service the platform's own secrets live under. */
export const platformService = (dataRoot: string) => `hearthscale-platform (${dataRoot})`;

export const platformSecrets = (dataRoot: string) => new KeychainStore(platformService(dataRoot));

/** The keychain service the apps' secrets live under: an app's secrets
 *  under `app:<id>/secret/<name>`, its sign-ins under
 *  `app:<id>/login/<issuer>`. */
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
