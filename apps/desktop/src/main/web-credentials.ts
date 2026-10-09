/**
 * The passwords of apps' web pages, kept in the system's keychain and in
 * nothing else: one entry per origin and account, under a service of the
 * app and of this client's profile. A password a page's sign-in form sent
 * waits here, in memory only, until the person saves it from the app's
 * view or ten minutes pass. No view, backend or agent reads a password: a
 * view lists the origins and the accounts, and only the page preload of a
 * frame on the same origin gets the password back to fill its form.
 */
import { randomUUID } from 'node:crypto';
import type { BrowserWindow } from 'electron';
import { Entry, findCredentials } from '@napi-rs/keyring';

/** How long a password a form sent waits for the person to save it. */
const OFFER_MS = 10 * 60_000;

/** A saved password's origin and account, as a view lists them. */
export interface SavedLogin {
  origin: string;
  username: string;
}

/** A password a page sent, as the window hears it: the app, the page by
 *  its contents id, and what the person sees of it. */
export interface CredentialOffer {
  app: string;
  contents: number;
  id: string;
  origin: string;
  username: string;
}

export class WebCredentials {
  private readonly offers = new Map<
    string,
    { app: string; origin: string; username: string; password: string; timer: NodeJS.Timeout }
  >();

  constructor(private readonly options: { window: BrowserWindow; profile: string }) {}

  /** The keychain service of one app's passwords in this profile. */
  private service(app: string): string {
    return `hearthscale-web ${app} (${this.options.profile})`;
  }

  /** The account name of one origin's account. */
  private account(origin: string, username: string): string {
    return `${origin} ${username}`;
  }

  /** Holds a password a page's form sent, unless the keychain keeps it
   *  already, and tells the window. */
  offer(app: string, contents: number, origin: string, username: string, password: string): void {
    const held = new Entry(this.service(app), this.account(origin, username)).getPassword();
    if (held === password) return;
    const id = randomUUID();
    const timer = setTimeout(() => this.offers.delete(id), OFFER_MS);
    this.offers.set(id, { app, origin, username, password, timer });
    const { window } = this.options;
    if (window.isDestroyed()) return;
    const note: CredentialOffer = { app, contents, id, origin, username };
    window.webContents.send('hs:web-credential', note);
  }

  /** Keeps an offered password in the keychain. */
  save(app: string, id: string): void {
    const offered = this.offers.get(id);
    if (!offered || offered.app !== app) throw new Error('no such password is waiting');
    clearTimeout(offered.timer);
    this.offers.delete(id);
    new Entry(this.service(app), this.account(offered.origin, offered.username)).setPassword(
      offered.password,
    );
  }

  /** The origins and accounts an app keeps passwords for. */
  list(app: string): SavedLogin[] {
    return findCredentials(this.service(app)).flatMap(({ account }) => {
      const at = account.indexOf(' ');
      return at === -1 ? [] : [{ origin: account.slice(0, at), username: account.slice(at + 1) }];
    });
  }

  remove(app: string, origin: string, username: string): void {
    new Entry(this.service(app), this.account(origin, username)).deletePassword();
  }

  /** The accounts and passwords an app keeps for one origin. */
  fill(app: string, origin: string): { username: string; password: string }[] {
    return findCredentials(this.service(app)).flatMap(({ account, password }) =>
      account.startsWith(`${origin} `)
        ? [{ username: account.slice(origin.length + 1), password }]
        : [],
    );
  }

  /** Keeps the passwords of a Chrome passwords export (a CSV with the
   *  columns name, url, username and password) and answers how many. */
  import(app: string, text: string): number {
    const rows = parseCsv(text);
    const head = rows.shift()?.map((h) => h.trim().toLowerCase()) ?? [];
    const [url, user, pass] = ['url', 'username', 'password'].map((k) => head.indexOf(k));
    if (url === -1 || user === -1 || pass === -1) {
      throw new Error('the file is not a passwords export: it has no url, username and password');
    }
    let kept = 0;
    for (const row of rows) {
      let origin: string;
      try {
        const at = new URL(row[url!] ?? '');
        if (at.protocol !== 'https:' && at.protocol !== 'http:') continue;
        origin = at.origin;
      } catch {
        continue;
      }
      const password = row[pass!] ?? '';
      if (!password) continue;
      new Entry(this.service(app), this.account(origin, row[user!] ?? '')).setPassword(password);
      kept += 1;
    }
    return kept;
  }
}

/** The rows of a CSV text: fields split at commas, a quoted field may hold
 *  commas, line ends and doubled quotes. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      if (row.some((f) => f !== '')) rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f !== '')) rows.push(row);
  return rows;
}
