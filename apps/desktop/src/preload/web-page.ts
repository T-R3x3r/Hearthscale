/**
 * The preload of every app's web page, in the page's isolated world, which
 * the page's own scripts never reach. It sets the local storage the app's
 * `web` surface declares for the page's origin before the page's own
 * scripts run. It offers the shell the password the person sends with a
 * sign-in form, and fills a sign-in form with a saved password when the
 * person presses one of its fields or moves into one with Tab; a focus
 * the page's own code moves fills nothing. The main process keeps the
 * passwords in the system's keychain and answers each frame only for its
 * own origin. In the same way it fills the empty fields of a form with no
 * password field that name one of the person's contact details in their
 * `autocomplete`, when the person reaches for one of them.
 */
import { ipcRenderer } from 'electron';
import type { WebContact } from '@hearthscale/contract';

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
function write(input: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const prototype =
    input instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

/** Picks the option of a list whose value or words are `value`, as a
 *  person's pick does. */
function choose(list: HTMLSelectElement, value: string): void {
  const wanted = value.toLowerCase();
  const option = [...list.options].find(
    (o) => o.value.toLowerCase() === wanted || o.text.trim().toLowerCase() === wanted,
  );
  if (!option) return;
  list.value = option.value;
  list.dispatchEvent(new Event('input', { bubbles: true }));
  list.dispatchEvent(new Event('change', { bubbles: true }));
}

/** Each contact detail a form names by the last token of a field's
 *  `autocomplete`, as the person's details give it. */
const CONTACT: Record<string, (c: WebContact) => string | undefined> = {
  'given-name': (c) => c.givenName,
  'family-name': (c) => c.familyName,
  name: (c) => [c.givenName, c.familyName].filter(Boolean).join(' ') || undefined,
  email: (c) => c.email,
  tel: (c) => c.tel,
  organization: (c) => c.organization,
  'street-address': (c) => c.street,
  'address-line1': (c) => c.street?.split('\n')[0],
  'address-line2': (c) => c.street?.split('\n').slice(1).join(', ') || undefined,
  'address-level2': (c) => c.city,
  'address-level1': (c) => c.region,
  'postal-code': (c) => c.postalCode,
  'country-name': (c) => c.country,
  country: (c) => c.country,
};

type FormField = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/** The contact detail a field names; null for a field that names none. */
function detailOf(at: EventTarget | null): string | null {
  if (!(
    at instanceof HTMLInputElement ||
    at instanceof HTMLSelectElement ||
    at instanceof HTMLTextAreaElement
  )) {
    return null;
  }
  const token = (at.getAttribute('autocomplete') ?? '').trim().toLowerCase().split(/\s+/).at(-1);
  return token && token in CONTACT ? token : null;
}

/** The least width and height of a field a person sees, in CSS pixels,
 *  and the least opacity it is drawn with. */
const FIELD_LEAST_PX = 10;
const FIELD_LEAST_OPACITY = 0.5;

/** Whether the person can see and edit a field: it is enabled, not read
 *  only, drawn with a size and an opacity a person sees, not hidden by
 *  its style, and on top at its middle, inside the window. */
function shown(field: FormField): boolean {
  if (field.disabled || ('readOnly' in field && field.readOnly)) return false;
  if (field instanceof HTMLInputElement && field.type === 'hidden') return false;
  const box = field.getBoundingClientRect();
  if (box.width < FIELD_LEAST_PX || box.height < FIELD_LEAST_PX) return false;
  if (!field.checkVisibility({ visibilityProperty: true })) return false;
  let opacity = 1;
  for (let at: Element | null = field; at; at = at.parentElement) {
    opacity *= Number(getComputedStyle(at).opacity);
  }
  if (opacity < FIELD_LEAST_OPACITY) return false;
  const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
  return top === field || (top instanceof HTMLLabelElement && top.control === field);
}

/** Fills the empty fields that name a contact detail in the form a field
 *  belongs to with the details the keychain keeps: only in the page's own
 *  top frame, only the fields the person can see and edit, and the field
 *  alone when it belongs to no form; a form with a password field is a
 *  sign-in's, and fills none. */
function fillContact(field: EventTarget | null): void {
  if (window.top !== window || !detailOf(field)) return;
  const own = field as FormField;
  if (own.form?.querySelector('input[type=password]')) return;
  const fields = own.form
    ? [...own.form.querySelectorAll<FormField>('input, select, textarea')]
    : [own];
  void (ipcRenderer.invoke('hs:web-contact-fill') as Promise<WebContact | null>).then((contact) => {
    if (!contact) return;
    for (const each of fields) {
      const detail = detailOf(each);
      const value = detail ? CONTACT[detail]!(contact) : undefined;
      if (!value || each.value || !shown(each)) continue;
      if (each instanceof HTMLSelectElement) choose(each, value);
      else write(each, each instanceof HTMLTextAreaElement ? value : value.replace(/\n/g, ', '));
    }
  });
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

// The person's press on a sign-in or a contact field, or a Tab press that
// moves the focus into one, fills its form. A press or a key the page's
// own code dispatches is not trusted.
addEventListener(
  'pointerdown',
  (e) => {
    if (!e.isTrusted) return;
    if (e.target instanceof HTMLInputElement) fill(e.target);
    fillContact(e.target);
  },
  true,
);
addEventListener(
  'focusin',
  (e) => {
    if (!tabbing) return;
    if (e.target instanceof HTMLInputElement) fill(e.target);
    fillContact(e.target);
  },
  true,
);
