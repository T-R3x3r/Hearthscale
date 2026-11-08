/**
 * The client's own first run: the walkthrough opens over the shell until
 * this install has finished it, draws each card from what the daemon says
 * (the account, the sandbox, this device's library), installs, pulls,
 * grants and links nothing, and writes one thing only, `client: true` in
 * `shared/onboarding.json`, when its last card's Finish is pressed.
 * Closing it early writes nothing, so the next start shows it again;
 * Settings → General → Show onboarding opens it on demand.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright-core';
import { startWithModel, type Daemon } from '../../lib/daemon.ts';
import type { ScriptedModel } from '../../lib/model.ts';
import { railChatApp } from '../../lib/fixtures.ts';
import {
  launchDesktop,
  openSettings,
  readClientFile,
  until,
  visible,
  type Desktop,
} from '../../lib/desktop.ts';
import { removeTree } from '../../lib/repo.ts';
import { ClientError } from '../../../packages/client/src/index.ts';
import type { PlatformEvent } from '../../../packages/contract/src/index.ts';

let daemon: Daemon;
let model: ScriptedModel;
let desktop: Desktop | null = null;
let home: string | null = null;

before(async () => {
  ({ daemon, model } = await startWithModel());
  await railChatApp(daemon, 'notes');
});

after(async () => {
  await desktop?.close();
  if (home) await removeTree(home);
  await daemon?.stop();
});

const dialog = (page: Page) => page.locator('.hs-walk-card[role="dialog"]');

async function cardTitle(page: Page): Promise<string> {
  return (await dialog(page).getAttribute('aria-label')) ?? '';
}

/** The forward press of the card on screen. */
const forward = (page: Page) =>
  page.locator('.hs-walk-foot .hs-settings-button[data-strong="true"]');

async function waitForCard(page: Page, title: string): Promise<void> {
  await until(page, `the card “${title}”`, async () =>
    (await cardTitle(page)) === title ? true : null,
  );
}

/** The words the client puts a failed library read in. */
function engineWords(e: unknown): string {
  const message = e instanceof Error ? e.message : String(e);
  const unreachable =
    /did not resolve|fetch failed|error sending request|dns error|ENOTFOUND|ECONNREFUSED/i.test(
      message,
    );
  if (e instanceof ClientError && e.code === 'unavailable' && !unreachable) {
    return 'This device’s engine has not answered yet.';
  }
  if (unreachable) return 'Hearthscale could not reach the internet. Check the connection.';
  const trimmed = message.trim();
  const opened = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  return /[.!?…]$/.test(opened) ? opened : `${opened}.`;
}

/** The cards in order, as the daemon's answers decide them. */
async function expectedCards(): Promise<{ titles: string[]; libraryProblem: string | null }> {
  let libraryProblem: string | null = null;
  let needsModels = false;
  try {
    const library = await daemon.client.models.device();
    const recommended = Object.values(library.recommended);
    const rows = library.models.filter((m) => recommended.includes(m.id));
    const asking =
      library.recommendations !== undefined &&
      library.recommendations.problem === undefined &&
      Object.keys(library.recommendations.ranked).length === 0;
    needsModels =
      library.runtimesInstalling ||
      asking ||
      rows.some((m) => !['present', 'loading', 'resident'].includes(m.state));
  } catch (e) {
    libraryProblem = engineWords(e);
    needsModels = true;
  }
  return {
    titles: [
      'Make it Hearthscale.',
      'Encrypted, anywhere.',
      'Link your devices.',
      'Privacy and security.',
      'Help us improve Hearthscale.',
      ...(needsModels ? ['Getting your models ready.'] : []),
      'Make it yours.',
    ],
    libraryProblem,
  };
}

test('a first start opens the walkthrough over the shell, and nothing is marked seen', async () => {
  desktop = await launchDesktop({ dataRoot: daemon.dataRoot, seen: false });
  home = desktop.home;
  const page = desktop.page;
  assert.equal(existsSync(join(desktop.sharedDir, 'onboarding.json')), false);
  await visible(page, dialog(page), 'the walkthrough');
  await waitForCard(page, 'Make it Hearthscale.');
  assert.equal(await page.locator('.hs-walk-title').innerText(), 'Make it Hearthscale.');
  assert.equal(
    await page.locator('.hs-walk-sub').innerText(),
    'The simple way to run AI locally and privately.',
  );
  assert.deepEqual(await page.locator('.hs-walk-row-title').allInnerTexts(), [
    'AI apps that get things done',
    'Local or remote AI. No network setup.',
    'Keep data and execution on-device',
    'Models matched to your machine',
  ]);
  assert.equal(await page.locator('.hs-walk-foot').getByText('Back').count(), 0);
  const { titles } = await expectedCards();
  assert.equal(await page.locator('.hs-walk-dot').count(), titles.length, 'one dot per card');
  assert.equal(await forward(page).innerText(), 'Next');
});

/** Waits until two dials in a row of the daemon's link to this device's
 *  Server end in the same words. The daemon starts before the client holds
 *  the Server's port, so a dial before the hold and one after it report
 *  different reasons, and the second is a provider change the walk did not
 *  make. */
async function engineLinkSettled(page: Page): Promise<void> {
  let last: { checkedAt: number; message?: string } | null = null;
  let repeats = 0;
  await until(page, 'two dials of the Server’s port to end alike', async () => {
    const row = (await daemon.client.providers.list()).find((p) => p.id === 'hearthd');
    if (!row) return null;
    if (last && row.checkedAt !== last.checkedAt) {
      repeats = row.message === last.message ? repeats + 1 : 0;
    }
    last = { checkedAt: row.checkedAt, message: row.message };
    return repeats > 0 ? true : null;
  });
}

test('the walk shows each card from the daemon’s answers and installs nothing', async () => {
  assert.ok(desktop);
  const page = desktop.page;
  await engineLinkSettled(page);
  const appsBefore = await daemon.client.apps.list();
  const sessionsBefore = await daemon.client.sessions.list();
  const grantsBefore = await daemon.client.grants.list();
  const authorityBefore = (await daemon.client.authority()).length;
  const requestsBefore = model.requests.length;
  const hello = await daemon.client.hello();
  const account = await daemon.client.account.state();
  assert.equal(account.linked, false, 'the scratch daemon is not linked to an account');
  const { titles, libraryProblem } = await expectedCards();

  const seen: string[] = [];
  const events: PlatformEvent[] = await daemon.collectEvents(async () => {
    for (const [i, title] of titles.entries()) {
      await waitForCard(page, title);
      seen.push(title);
      const last = i === titles.length - 1;
      if (title === 'Link your devices.') {
        const body = page.locator('.hs-walk-body');
        assert.equal(
          await body.locator('.hs-onboarding-row-label').innerText(),
          'Sign in or create an account',
        );
        assert.equal(
          await body.locator('.hs-onboarding-fine').innerText(),
          'Optional. Downloaded models work here without an account.',
        );
        assert.equal(await forward(page).innerText(), 'Skip', 'an unlinked account is skipped');
      }
      if (title === 'Privacy and security.') {
        const row = page.locator('.hs-walk-body .hs-onboarding-row');
        assert.equal(
          await row.getAttribute('data-ticked'),
          hello.sandbox.enforced ? 'true' : 'false',
        );
        assert.equal(
          await row.locator('.hs-onboarding-row-label').innerText(),
          hello.sandbox.enforced ? 'Sandbox' : 'Enable the sandbox (Needs administrator rights)',
        );
        if (hello.sandbox.enforced) {
          assert.equal(
            (await row.locator('.hs-onboarding-row-done').innerText()).trim(),
            'Enabled',
          );
        }
      }
      if (title === 'Getting your models ready.') {
        assert.equal(
          await page.locator('.hs-walk-sub').innerText(),
          'Finish downloading, or skip to use another Server.',
        );
        if (libraryProblem !== null) {
          assert.equal(
            await page.locator('.hs-walk-body .hs-onboarding-problem').innerText(),
            libraryProblem,
          );
          await visible(
            page,
            page.locator('.hs-walk-body').getByRole('button', { name: 'Try again' }),
            'the Try again press',
          );
        }
        assert.equal(await forward(page).innerText(), 'Skip');
      }
      if (last) {
        assert.equal(await forward(page).innerText(), 'Finish');
        break;
      }
      await forward(page).click();
    }
    // Back returns one card, and forward again comes back to the last.
    await page.locator('.hs-walk-foot').getByRole('button', { name: 'Back' }).click();
    await waitForCard(page, titles.at(-2)!);
    await forward(page).click();
    await waitForCard(page, titles.at(-1)!);
  }, 1000);
  assert.deepEqual(seen, titles);

  assert.deepEqual(await daemon.client.apps.list(), appsBefore, 'no app installed or changed');
  assert.deepEqual(await daemon.client.sessions.list(), sessionsBefore, 'no session started');
  assert.deepEqual(await daemon.client.grants.list(), grantsBefore, 'no access granted');
  const acts = (await daemon.client.authority()).slice(authorityBefore);
  assert.deepEqual(
    acts.map((e) => e.type),
    [],
    'the walk leaves no act in the authority log',
  );
  const moved = events.filter((e) =>
    [
      'app.changed',
      'market.install',
      'model.residency',
      'grant.changed',
      'provider.changed',
      'connector.changed',
    ].includes(e.type),
  );
  assert.deepEqual(moved, [], 'no install, download, grant or provider change happened');
  assert.equal(model.requests.length, requestsBefore, 'the model was not asked anything');
  assert.equal(
    await readClientFile(desktop, 'onboarding.json'),
    null,
    'nothing is written before Finish',
  );
});

test('closing the walkthrough early writes nothing, and the next start shows it again', async () => {
  assert.ok(desktop);
  const page = desktop.page;
  await page.locator('.hs-walk-close').getByRole('button', { name: 'Close' }).click();
  await until(page, 'the walkthrough to close', async () =>
    (await dialog(page).count()) === 0 ? true : null,
  );
  await visible(page, page.locator('.hs-lane-crumb-app', { hasText: 'notes' }), 'the shell');
  assert.equal(await readClientFile(desktop, 'onboarding.json'), null);
  await desktop.close({ keepHome: true });

  desktop = await launchDesktop({ dataRoot: daemon.dataRoot, home: home! });
  await visible(desktop.page, dialog(desktop.page), 'the walkthrough after a restart');
  await waitForCard(desktop.page, 'Make it Hearthscale.');
});

test('Finish marks the first run seen, and the next start opens on the shell', async () => {
  assert.ok(desktop);
  const page = desktop.page;
  const { titles } = await expectedCards();
  for (const title of titles.slice(0, -1)) {
    await waitForCard(page, title);
    await forward(page).click();
  }
  await waitForCard(page, titles.at(-1)!);
  await forward(page).click();
  await until(page, 'the walkthrough to close', async () =>
    (await dialog(page).count()) === 0 ? true : null,
  );
  assert.deepEqual(await readClientFile(desktop, 'onboarding.json'), { client: true });
  assert.deepEqual(await page.evaluate(() => window.hearthscale.onboardingSeen()), {
    client: true,
  });
  await desktop.close({ keepHome: true });

  desktop = await launchDesktop({ dataRoot: daemon.dataRoot, home: home! });
  const again = desktop.page;
  await visible(again, again.locator('.hs-lane-crumb-app', { hasText: 'notes' }), 'the shell');
  await visible(again, again.locator('.hs-composer-editor'), 'the chat composer');
  assert.equal(await dialog(again).count(), 0, 'no walkthrough once it was finished');
});

test('Show onboarding opens the walkthrough again and leaves the flag as it was', async () => {
  assert.ok(desktop);
  const page = desktop.page;
  await openSettings(page, 'General');
  const row = page.locator('[data-row="onboarding"]');
  await visible(page, row, 'the Show onboarding row');
  assert.equal(await row.locator('.hs-setting-title').innerText(), 'Show onboarding');
  await row.getByRole('button', { name: 'Show' }).click();
  await visible(page, dialog(page), 'the walkthrough');
  await waitForCard(page, 'Make it Hearthscale.');
  await page.keyboard.press('Escape');
  await until(page, 'Escape to close the walkthrough', async () =>
    (await dialog(page).count()) === 0 ? true : null,
  );
  assert.deepEqual(await readClientFile(desktop, 'onboarding.json'), { client: true });
});
