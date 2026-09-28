/**
 * The permission level as the window sets it: the composer's switch shows
 * the level in force for the conversation's app and offers Supervised,
 * Auto and Full access only; a pick becomes the app's own level in the
 * daemon, recorded as the client's act. A change made elsewhere redraws
 * the switch. An app at Bypass all permissions wears its warning in the
 * sidebar and the composer lowers it at once. Settings → Permissions sets
 * the global level, and the app's page offers Bypass all permissions only
 * behind its warning.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { startWithModel, type Daemon } from '../../lib/daemon.ts';
import { chatApp } from '../../lib/fixtures.ts';
import {
  composer,
  launchDesktop,
  openSettings,
  until,
  visible,
  type Desktop,
} from '../../lib/desktop.ts';
import { authoritySince } from '../../lib/attach.ts';
import type { AuthorityEntry, PermissionLevel } from '../../../packages/contract/src/index.ts';

let daemon: Daemon;
let desktop: Desktop;
let clientSurface: string;

const LABELS: Record<PermissionLevel, string> = {
  manual: 'Supervised',
  auto: 'Auto',
  skip: 'Full access',
  bypass: 'Bypass all permissions',
};

before(async () => {
  ({ daemon } = await startWithModel());
  await chatApp(daemon, 'coder', { tools: ['read'] });
  desktop = await launchDesktop({ dataRoot: daemon.dataRoot });
  await visible(desktop.page, composer(desktop.page), 'the composer');
  const hello = await daemon.client.hello();
  clientSurface = hello.attachments.find((a) => a.id !== daemon.surfaceId)!.id;
});

after(async () => {
  await desktop?.close();
  await daemon?.stop();
});

const mark = (page: Page) => page.locator('.hs-composer-footer .hs-level-control');

async function markShows(page: Page, level: PermissionLevel): Promise<void> {
  await until(page, `the composer's switch to show ${LABELS[level]}`, async () =>
    (await mark(page).getAttribute('data-level')) === level &&
    (await mark(page).innerText()).trim() === LABELS[level]
      ? true
      : null,
  );
}

/** The newest level act in the authority log, once it is the act that set
 *  `level`: the daemon records the act after the level takes effect. */
async function levelAct(
  page: Page,
  level: PermissionLevel,
): Promise<AuthorityEntry & { type: 'level.set' }> {
  return until(page, `the authority log to record ${LABELS[level]}`, async () => {
    const entry = (await authoritySince(daemon, 0)).filter((e) => e.type === 'level.set').at(-1);
    return entry?.type === 'level.set' && entry.level === level ? entry : null;
  });
}

test('the composer shows the level in force and offers the three levels only', async () => {
  const page = desktop.page;
  const levels = await daemon.client.levels.get();
  assert.equal(levels.global, 'manual');
  assert.equal(levels.apps.coder, undefined, 'the app follows the global level');
  await markShows(page, 'manual');

  await mark(page).click();
  const items = page.locator('.hs-menu [role="menuitemcheckbox"]');
  await visible(page, items.first(), 'the level menu');
  const rows = await items.evaluateAll((els) =>
    els.map((el) => ({
      text: (el as HTMLElement).innerText,
      checked: el.getAttribute('aria-checked'),
      disabled: el.getAttribute('aria-disabled'),
    })),
  );
  assert.equal(rows.length, 3, 'three levels, no follow row and no bypass');
  assert.ok(rows[0]!.text.startsWith('Supervised'));
  assert.ok(rows[1]!.text.startsWith('Auto'));
  assert.ok(rows[2]!.text.startsWith('Full access'));
  assert.deepEqual(
    rows.map((r) => r.checked),
    ['true', 'false', 'false'],
    'the level in force is checked',
  );
  assert.ok(rows[0]!.text.includes('Asks before anything outside its folders and the sandbox.'));
  assert.ok(rows[2]!.text.includes('Runs everything without asking, inside the sandbox.'));
  if (levels.autoUnavailable) {
    assert.equal(rows[1]!.disabled, 'true', 'Auto cannot be chosen without a reviewer');
    assert.ok(rows[1]!.text.includes(levels.autoUnavailable), 'the reason is shown');
  } else {
    assert.equal(rows[1]!.disabled, null);
    assert.ok(
      rows[1]!.text.includes('Reviews commands and files outside the workspace, never asks.'),
    );
  }
  assert.equal(await page.getByText('Bypass all permissions').count(), 0);
  assert.equal(await page.getByText('Follow the global level').count(), 0);
  await page.keyboard.press('Escape');
});

test('a pick in the composer becomes the app’s own level in the daemon', async () => {
  const page = desktop.page;
  if (!(await page.locator('.hs-menu [role="menuitemcheckbox"]').first().isVisible())) {
    await mark(page).click();
  }
  await page.getByRole('menuitemcheckbox', { name: /^Full access/ }).click();
  await until(page, 'the daemon to report Full access for the app', async () =>
    (await daemon.client.levels.get()).apps.coder === 'skip' ? true : null,
  );
  const levels = await daemon.client.levels.get();
  assert.equal(levels.global, 'manual', 'the global level is untouched');
  await markShows(page, 'skip');
  const act = await levelAct(page, 'skip');
  assert.equal(act.app, 'coder');
  assert.equal(act.label, 'Full access');
  assert.deepEqual(act.by, { kind: 'surface', id: clientSurface }, 'the client set it');

  const auto = (await daemon.client.levels.get()).autoUnavailable;
  if (!auto) {
    await mark(page).click();
    await page.getByRole('menuitemcheckbox', { name: /^Auto/ }).click();
    await until(page, 'the daemon to report Auto for the app', async () =>
      (await daemon.client.levels.get()).apps.coder === 'auto' ? true : null,
    );
    await markShows(page, 'auto');
  }
});

test('a level set elsewhere redraws the switch', async () => {
  const page = desktop.page;
  await daemon.client.levels.set('coder', 'manual');
  await markShows(page, 'manual');
  await daemon.client.levels.set('coder', null);
  await daemon.client.levels.set(undefined, 'skip');
  await markShows(page, 'skip');
  await daemon.client.levels.set(undefined, 'manual');
  await markShows(page, 'manual');
});

test('an app at Bypass all permissions is marked, and the composer lowers it at once', async () => {
  const page = desktop.page;
  await daemon.client.levels.set('coder', 'bypass');
  await markShows(page, 'bypass');
  const row = page.locator('.hs-app-row', { hasText: 'coder' });
  await visible(page, row.locator('.hs-app-bypass'), 'the warning mark on the sidebar row');

  await mark(page).click();
  const items = page.locator('.hs-menu [role="menuitemcheckbox"]');
  await visible(page, items.first(), 'the level menu');
  assert.equal(await items.count(), 3, 'Bypass all permissions is not offered here');
  await page.getByRole('menuitemcheckbox', { name: /^Supervised/ }).click();
  await until(page, 'the daemon to lower the app to Supervised', async () =>
    (await daemon.client.levels.get()).apps.coder === 'manual' ? true : null,
  );
  await markShows(page, 'manual');
  await until(page, 'the warning mark to go', async () =>
    (await row.locator('.hs-app-bypass').count()) === 0 ? true : null,
  );
});

test('Settings → Permissions sets the global level', async () => {
  const page = desktop.page;
  await daemon.client.levels.set('coder', null);
  await openSettings(page, 'Permissions');
  const row = page.locator('[data-row="level"]');
  await visible(page, row, 'the global level row');
  assert.equal(await row.locator('.hs-setting-title').innerText(), 'Permission level');
  assert.equal((await row.locator('.hs-level-control').innerText()).trim(), 'Supervised');
  await row.locator('.hs-level-control').click();
  const items = page.locator('.hs-menu [role="menuitemcheckbox"]');
  await visible(page, items.first(), 'the global level menu');
  assert.equal(await items.count(), 3, 'the global level offers the three levels');
  await page.getByRole('menuitemcheckbox', { name: /^Full access/ }).click();
  await until(page, 'the daemon to report the global Full access', async () =>
    (await daemon.client.levels.get()).global === 'skip' ? true : null,
  );
  const act = await levelAct(page, 'skip');
  assert.equal(act.app, undefined);
  await until(page, 'the row to show Full access', async () =>
    (await row.locator('.hs-level-control').innerText()).trim() === 'Full access' ? true : null,
  );
  await daemon.client.levels.set(undefined, 'manual');
});

test('the app’s page offers Bypass all permissions behind its warning', async () => {
  const page = desktop.page;
  await openSettings(page);
  await page.locator('.hs-nav-column .hs-navrow', { hasText: 'Test coder' }).click();
  const row = page.locator('[data-row="level-coder"]');
  await visible(page, row, 'the app’s level row');
  assert.equal(await row.locator('.hs-setting-sub').innerText(), 'Follows the global level');
  await row.locator('.hs-level-control').click();
  await visible(
    page,
    page.getByRole('menuitemcheckbox', { name: /^Follow the global level/ }),
    'the follow row',
  );
  const items = await page.locator('.hs-menu [role="menuitemcheckbox"]').allInnerTexts();
  assert.equal(items.length, 5, 'follow, the three levels and Bypass all permissions');
  assert.ok(items[4]!.startsWith('Bypass all permissions'));

  await page.getByRole('menuitemcheckbox', { name: /^Bypass all permissions/ }).click();
  const warning = page.locator('.hs-confirm-box[role="dialog"]');
  await visible(page, warning, 'the bypass warning');
  assert.equal(
    await warning.locator('.hs-confirm-title').innerText(),
    'Bypass all permissions for Test coder?',
  );
  assert.match(
    await warning.locator('.hs-confirm-body').innerText(),
    /^Test coder's agent runs every command with no sandbox and no checks\./,
  );
  assert.equal((await daemon.client.levels.get()).apps.coder, undefined, 'nothing changes yet');

  await warning.getByRole('button', { name: 'Cancel' }).click();
  assert.equal((await daemon.client.levels.get()).apps.coder, undefined, 'Cancel changes nothing');

  await row.locator('.hs-level-control').click();
  await page.getByRole('menuitemcheckbox', { name: /^Bypass all permissions/ }).click();
  await visible(page, warning, 'the bypass warning again');
  await warning.getByRole('button', { name: 'Bypass all permissions' }).click();
  await until(page, 'the daemon to report the bypass', async () =>
    (await daemon.client.levels.get()).apps.coder === 'bypass' ? true : null,
  );
  const act = await levelAct(page, 'bypass');
  assert.equal(act.app, 'coder');
  assert.equal(act.label, 'Bypass all permissions');
  assert.deepEqual(act.by, { kind: 'surface', id: clientSurface });
  await until(page, 'the row to say the app has its own level', async () =>
    (await row.locator('.hs-setting-sub').innerText()) === 'Set for this app' ? true : null,
  );
  await daemon.client.levels.set('coder', null);
});
