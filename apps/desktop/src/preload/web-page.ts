/**
 * The preload of every app's web page, in the page's isolated world, which
 * the page's own scripts never reach. It sets the local storage the app's
 * `web` surface declares for the page's origin before the page's own
 * scripts run. It offers the shell the password the person sends with a
 * sign-in form, and fills a sign-in form with a saved password when the
 * person presses one of its fields or moves into one with Tab; a focus
 * the page's own code moves fills nothing. The main process keeps the
 * passwords in the system's keychain and answers each frame only for its
 * own origin.
 */
import { ipcRenderer } from 'electron';

const declared = ipcRenderer.sendSync('hs:web-storage') as Record<string, string>;
for (const [key, value] of Object.entries(declared)) localStorage.setItem(key, value);

/** The field a sign-in form names its account in: the last text, email or
 *  phone field on screen before its password field. */
function accountOf(password: HTMLInputElement): HTMLInputElement | null {
  const scope = password.form ?? document;
  const fields = [...scope.querySelectorAll<HTMLInputElement>('input')].filter(
    (input) =>
      ['text', 'email', 'tel'].includes(input.type) &&
      input.getClientRects().length > 0 &&
      (input.compareDocumentPosition(password) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
  );
  return fields.at(-1) ?? null;
}

/** The password field of the form a field or a button belongs to; on a
 *  page with no form, its one password field. */
function passwordNear(at: Element): HTMLInputElement | null {
  if (at instanceof HTMLInputElement && at.type === 'password') return at;
  const form = at.closest('form');
  if (form) return form.querySelector<HTMLInputElement>('input[type=password]');
  const all = document.querySelectorAll<HTMLInputElement>('input[type=password]');
  return all.length === 1 ? all[0]! : null;
}

let offered = '';

/** Offers the shell what a sign-in form holds as it is sent. */
function offer(password: HTMLInputElement | null): void {
  if (!password?.value) return;
  const username = accountOf(password)?.value ?? '';
  const held = `${username}\n${password.value}`;
  if (held === offered) return;
  offered = held;
  ipcRenderer.send('hs:web-credential', { username, password: password.value });
}

/** Writes a field the way typing does, so the page's own code sees it. */
function write(input: HTMLInputElement, value: string): void {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

/** Fills an empty sign-in form that a field belongs to with the password
 *  the keychain keeps for this origin and the account the form names, or
 *  with the first one while it names none. */
function fill(field: HTMLInputElement): void {
  const password = passwordNear(field);
  if (!password || password.value) return;
  void (
    ipcRenderer.invoke('hs:web-fill') as Promise<{ username: string; password: string }[]>
  ).then((saved) => {
    if (password.value) return;
    const account = accountOf(password);
    const chosen = account?.value ? saved.find((s) => s.username === account.value) : saved[0];
    if (!chosen) return;
    if (account && !account.value) write(account, chosen.username);
    write(password, chosen.password);
  });
}

/** Whether the person's own Tab press is moving the focus now. */
let tabbing = false;

// A form is sent by its submit, by Enter in one of its fields, or by a
// press of one of its buttons, whichever the page listens for.
addEventListener(
  'submit',
  (e) => {
    if (e.target instanceof HTMLFormElement) {
      offer(e.target.querySelector<HTMLInputElement>('input[type=password]'));
    }
  },
  true,
);
addEventListener(
  'keydown',
  (e) => {
    if (e.key === 'Enter' && e.target instanceof HTMLInputElement) offer(passwordNear(e.target));
    // The focus moves within the Tab press's own task.
    if (e.key === 'Tab' && e.isTrusted) {
      tabbing = true;
      setTimeout(() => (tabbing = false));
    }
  },
  true,
);
addEventListener(
  'click',
  (e) => {
    const pressed =
      e.target instanceof Element ? e.target.closest('button, input[type=submit]') : null;
    if (pressed) offer(passwordNear(pressed));
  },
  true,
);

// The person's press on a sign-in field, or a Tab press that moves the
// focus into one, fills its form. A press or a key the page's own code
// dispatches is not trusted.
addEventListener(
  'pointerdown',
  (e) => {
    if (e.isTrusted && e.target instanceof HTMLInputElement) fill(e.target);
  },
  true,
);
addEventListener(
  'focusin',
  (e) => {
    if (tabbing && e.target instanceof HTMLInputElement) fill(e.target);
  },
  true,
);
