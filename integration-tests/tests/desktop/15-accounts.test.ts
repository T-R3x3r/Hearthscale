/**
 * The person's accounts on Settings, Connectors. With none, the section
 * says so. An account an app added shows as a card of its own, named by
 * the account, with its kind and its servers in the tip, a switch for
 * each app whose manifest uses its kind, on for the apps it is attached
 * to, and no row for an app that uses no account of the kind. A switch
 * attaches or detaches the account in the platform, with the app's
 * grant. Remove asks first: Cancel keeps the account, and Remove forgets
 * it, its grants and the password the keychain held, and the section
 * says again that there are none.
 *
 * The account is added the way an app adds one: a press in the app's
 * view calls its backend's `ctx.accounts.add`, and the form card that
 * raises is answered through the platform.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { startDaemon, type Daemon } from '../../lib/daemon.ts';
import { PAGE_SURFACE, linkApp, writeApp } from '../../lib/fixtures.ts';
import { keychainValue, textOf } from '../../lib/extensions.ts';
import { openAsk } from '../../lib/consent.ts';
import { hostView } from '../../lib/workspace.ts';
import { launchDesktop, openSettings, until, visible, type Desktop } from '../../lib/desktop.ts';
import type { AppAccount } from '../../../packages/contract/src/index.ts';

let daemon: Daemon;
let desktop: Desktop;
let account: AppAccount;

/** The password the person types into the form of the account. */
const PASSWORD = `pw-${Math.random().toString(36).slice(2, 12)}`;

/** A backend whose tool asks the person for an account. */
const BACKEND = `'use strict';
let ctx;
module.exports = {
  activate(context) { ctx = context; },
  tools: {
    add: ({ provider }) =>
      ctx.accounts.add(provider).then(
        (added) => JSON.stringify(added ?? null),
        (e) => 'failed: ' + e.message,
      ),
  },
};
`;

/** Links an app with the page a press comes from; `accounts` names what
 *  its manifest uses. */
async function accountApp(id: string, accounts: Record<string, unknown>[]): Promise<void> {
  await linkApp(
    daemon,
    await writeApp(
      daemon,
      {
        id,
        name: `Test ${id}`,
        version: '1.0.0',
        description: `A test app named ${id}.`,
        environment: { kind: 'process' },
        surfaces: [PAGE_SURFACE],
        ...(accounts.length > 0 && { accounts }),
        tools: [
          {
            name: 'add',
            title: 'Add an account',
            description: 'Asks the person for an account.',
            input: {
              type: 'object',
              properties: { provider: { type: 'string', description: 'The kind of account.' } },
              required: ['provider'],
            },
            mutating: false,
            outbound: false,
          },
        ],
      },
      { 'backend.js': BACKEND, 'views/page.js': 'export {};\n' },
    ),
  );
}

before(async () => {
  daemon = await startDaemon();
  await accountApp('planner', [{ provider: 'calendar-server', purpose: 'Plans your days.' }]);
  await accountApp('journal', [{ provider: 'calendar-server', purpose: 'Notes your days.' }]);
  await accountApp('ledger', []);
  desktop = await launchDesktop({ dataRoot: daemon.dataRoot });
});

after(async () => {
  await desktop?.close();
  await daemon?.stop();
});

// ---- Helpers ---------------------------------------------------------------

const empty = (page: Page) => page.locator('.hs-settings-note', { hasText: 'No accounts yet.' });

const accountRow = (page: Page) => page.locator(`[data-row="account-${account.id}"]`);

const appSwitch = (page: Page, app: string) =>
  page.locator(`[data-row="account-${account.id}:${app}"] [role="switch"]`);

/** The apps the platform lists the account as attached to. */
async function attachedTo(): Promise<string[] | null> {
  const listed = (await daemon.client.accounts.list()).find((a) => a.id === account.id);
  return listed ? [...listed.apps].sort() : null;
}

/** The apps that hold the account's grant. */
async function granted(): Promise<string[]> {
  return (await daemon.client.grants.list())
    .filter((g) => g.right === 'account' && g.subject === account.id)
    .flatMap((g) => (g.principal.kind === 'app' ? [g.principal.id] : []))
    .sort();
}

/** Flips an app's switch and waits until the platform and the switch
 *  agree on the new state. */
async function flip(page: Page, app: string, on: boolean, apps: string[]): Promise<void> {
  await appSwitch(page, app).click();
  await until(page, `the account attached to ${apps.join(' and ') || 'no app'}`, async () =>
    JSON.stringify(await attachedTo()) === JSON.stringify(apps) ? true : null,
  );
  await until(page, `the switch of ${app} to show ${on ? 'on' : 'off'}`, async () =>
    (await appSwitch(page, app).getAttribute('aria-checked')) === String(on) ? true : null,
  );
  assert.deepEqual(await granted(), apps, 'each attached app holds the account’s grant');
}

// ---- Cases -------------------------------------------------------------------

test('with no account, the section says there are none', async () => {
  const page = desktop.page;
  await openSettings(page, 'Connectors');
  await visible(page, empty(page), 'the empty state');
  assert.deepEqual(await daemon.client.accounts.list(), []);
});

test('an account an app added shows with its kind and servers, and a switch per app that uses its kind', async () => {
  const page = desktop.page;
  const view = await hostView(daemon, 'planner');
  const adding = daemon.client.views.call(
    view.instance,
    'add',
    { provider: 'calendar-server' },
    { label: 'Add an account' },
  );
  const card = await openAsk(
    daemon,
    (a) => a.kind === 'account' && a.principal.kind === 'app' && a.principal.id === 'planner',
  );
  await daemon.client.asks.answer(card.id, {
    allow: true,
    option: 'add',
    content: { username: 'robin', password: PASSWORD, url: 'https://dav.example.org/' },
  });
  account = JSON.parse(textOf((await adding).content)) as AppAccount;
  assert.equal(account.name, 'robin');
  assert.deepEqual(account.hosts, ['dav.example.org']);

  const row = await visible(page, accountRow(page), 'the account’s card');
  assert.equal(await empty(page).count(), 0, 'the empty state is gone');
  assert.equal((await row.locator('.hs-setting-title').innerText()).trim(), 'robin');
  await row.locator(':is(.hs-help-mark, .hs-help-button)').hover();
  const tip = page.locator('.hs-floating-tip');
  await visible(page, tip, 'the account’s tip');
  assert.equal((await tip.innerText()).trim(), 'Calendar server, dav.example.org');
  await page.mouse.move(0, 0);

  const titles = await page
    .locator(`[data-row^="account-${account.id}:"] .hs-setting-title`)
    .allInnerTexts();
  assert.deepEqual(
    titles.map((t) => t.trim()).sort(),
    ['Test journal', 'Test planner'],
    'no row for the app that uses no account of the kind',
  );
  assert.equal(await appSwitch(page, 'planner').getAttribute('aria-checked'), 'true');
  assert.equal(await appSwitch(page, 'journal').getAttribute('aria-checked'), 'false');
  assert.deepEqual(await attachedTo(), ['planner']);
  assert.deepEqual(await granted(), ['planner']);
  assert.ok(
    keychainValue(daemon, `account:${account.id}/secrets`),
    'the keychain holds the password',
  );
});

test('a switch attaches the account to its app, and detaches it', async () => {
  const page = desktop.page;
  await flip(page, 'journal', true, ['journal', 'planner']);
  await flip(page, 'planner', false, ['journal']);
});

test('Remove asks first; Cancel keeps the account', async () => {
  const page = desktop.page;
  await accountRow(page).getByRole('button', { name: 'Remove' }).click();
  const sheet = page.locator('.hs-confirm-box[role="dialog"]');
  await visible(page, sheet, 'the confirmation');
  assert.equal(await sheet.locator('.hs-confirm-title').innerText(), 'Remove robin?');
  assert.equal(
    await sheet.locator('.hs-confirm-body').innerText(),
    "Every app it is attached to loses it, its sign-ins end, and the passwords it keeps in this computer's keychain are deleted.",
  );
  await sheet.getByRole('button', { name: 'Cancel' }).click();
  await until(page, 'the confirmation to close', async () =>
    (await sheet.count()) === 0 ? true : null,
  );
  assert.deepEqual(await attachedTo(), ['journal'], 'the account stays as it was');
  await visible(page, accountRow(page), 'the account’s card');
});

test('Remove forgets the account, its grants and its password, and the section is empty again', async () => {
  const page = desktop.page;
  await accountRow(page).getByRole('button', { name: 'Remove' }).click();
  const sheet = page.locator('.hs-confirm-box[role="dialog"]');
  await visible(page, sheet, 'the confirmation');
  await sheet.getByRole('button', { name: 'Remove' }).click();
  await until(page, 'the platform to forget the account', async () =>
    (await attachedTo()) === null ? true : null,
  );
  await visible(page, empty(page), 'the empty state');
  assert.equal(await accountRow(page).count(), 0);
  assert.deepEqual(await granted(), []);
  assert.equal(keychainValue(daemon, `account:${account.id}/secrets`), null);
});
