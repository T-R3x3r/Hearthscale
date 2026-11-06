/**
 * Where a suggested speech model goes, in the real client on the Server's release
 * build. The same Server answers as this computer's and, over iroh, as a paired
 * computer's, so the second Server is real in all but its machine. With one Server,
 * Download takes the model there at once. With two, Download lists them: this
 * computer starts the model at once, and the other computer waits for its person's
 * approval, with the wait and a refusal in words, and may be asked again after a
 * refusal. A Server that does not answer is not offered. The suggestions come from Hugging Face, so this file needs the network.
 * Every download it starts is cancelled in its first moments.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { startDaemon, type Daemon } from '../../lib/daemon.ts';
import { linkApp, writeApp } from '../../lib/fixtures.ts';
import { launchDesktop, openSettings, until, visible, type Desktop } from '../../lib/desktop.ts';
import { startServer, type Server } from '../../lib/server.ts';
import type { InstallPlan } from '../../../packages/contract/src/index.ts';

const PAIRED = 'Paired Server';
const OFFLINE = 'Offline Server';

let server: Server;
let daemon: Daemon;
let desktop: Desktop;
let pairedId: string;

before(async () => {
  ({ server } = await startServer({ models: ['transcribe-live'] }));
  daemon = await startDaemon({ server: true });
  await linkApp(
    daemon,
    await writeApp(
      daemon,
      {
        id: 'hearer',
        name: 'Test hearer',
        version: '1.0.0',
        description: 'An app that runs a speech model.',
        environment: { kind: 'process' },
        uses: ['models'],
        models: { transcription: { required: false } },
      },
      { 'backend.js': "'use strict';\nmodule.exports = { activate() {}, tools: {} };\n" },
    ),
  );
  desktop = await launchDesktop({ dataRoot: daemon.dataRoot, serverRunning: true });
  await openSettings(desktop.page);
  await desktop.page.locator('.hs-nav-column .hs-navrow', { hasText: 'Test hearer' }).click();
  await visible(
    desktop.page,
    desktop.page.locator('[data-row="model-transcription"]'),
    'the speech model row',
  );
});

after(async () => {
  await desktop?.close();
  await daemon?.stop();
  await server?.stop();
});

const plansOfApp = async () =>
  (await server.plans()).filter((p) => p.owner.kind === 'app' && p.owner.app === 'hearer');

/** The plans of the app that are still alive. */
const openPlans = async () =>
  (await plansOfApp()).filter((p) => ['awaiting_approval', 'installing'].includes(p.state));

/** Ends every plan of the app that is still alive, as the person on that Server
 *  would, so the next case starts from none. */
async function endPlans(): Promise<void> {
  for (const plan of await openPlans()) {
    const route = plan.state === 'awaiting_approval' ? 'deny' : 'cancel';
    const answer = await server.raw('POST', `/local/plans/${plan.digest}/${route}`);
    assert.equal(answer.status, 200, answer.text);
  }
  await until(desktop.page, 'every plan to end', async () =>
    (await openPlans()).length === 0 ? true : null,
  );
}

/** Opens the speech model's menu and answers its first suggestion, a row of a
 *  model no Server holds yet. */
async function firstSuggestion() {
  const page = desktop.page;
  await page.mouse.move(0, 0);
  await page.locator('[data-row="model-transcription"] .hs-model-trigger').click();
  const row = page.locator('.hs-picker .hs-picker-row[role="menuitem"]').first();
  await until(
    page,
    'a suggestion in the menu',
    async () => ((await row.count()) > 0 ? true : null),
    90_000,
  );
  return row;
}

/** The places the menu lists under a suggestion. */
async function places(): Promise<string[]> {
  const page = desktop.page;
  const items = await page
    .locator('.hs-picker > .hs-mitem, .hs-picker .hs-overlay-scroll-content .hs-mitem')
    .allInnerTexts();
  const fromMenu = items.map((text) => text.trim());
  if (fromMenu.length > 0) return fromMenu.filter((text) => /^(This computer|Ask )/.test(text));
  return (await page.getByRole('menuitem').allInnerTexts())
    .map((text) => text.trim())
    .filter((text) => /^(This computer|Ask )/.test(text));
}

async function waitForPlan(
  which: (plan: InstallPlan) => boolean,
  what: string,
): Promise<InstallPlan> {
  return until(desktop.page, what, async () => (await plansOfApp()).find(which) ?? null, 90_000);
}

test('with one Server, Download takes the suggestion there at once', async () => {
  const row = await firstSuggestion();
  assert.equal((await row.locator('.hs-picker-row-action').innerText()).trim(), 'Download');
  await row.click();
  assert.deepEqual(await places(), [], 'nothing asks where');
  const plan = await waitForPlan(
    (p) => p.state === 'installing' || p.state === 'ready',
    'the plan on this computer',
  );
  assert.equal(plan.owner.kind, 'app');
  await endPlans();
});

test('with a second Server, Download lists both', async () => {
  const { endpointId } = await server.get<{ endpointId: string }>('/local/host');
  const provider = await daemon.client.providers.create({
    kind: 'hearthd',
    label: PAIRED,
    remote: { endpointId, name: PAIRED },
  });
  pairedId = provider.id;
  const knock = await until(
    desktop.page,
    'the platform to knock on the Server',
    async () =>
      (await server.get<{ endpointId: string; approved?: boolean }[]>('/local/knocks')).find(
        (k) => k.approved === undefined,
      ) ?? null,
    120_000,
  );
  await server.post(`/local/knocks/${knock.endpointId}`, { approve: true, manage: false });
  await daemon.client.providers.check(provider.id);
  await until(
    desktop.page,
    'the paired Server to be ready',
    async () =>
      (await daemon.client.models.servers()).find((s) => s.id === provider.id)?.status === 'ready'
        ? true
        : null,
    120_000,
  );
  const row = await firstSuggestion();
  assert.equal((await row.locator('.hs-picker-row-action').innerText()).trim(), 'Download');
  await row.click();
  await until(desktop.page, 'both places', async () =>
    (await places()).length === 2 ? true : null,
  );
  assert.deepEqual(await places(), ['This computer', `Ask ${PAIRED}`]);
  await desktop.page.keyboard.press('Escape');
});

test('the other computer waits for its person, and a refusal shows in words', async () => {
  const page = desktop.page;
  const row = await firstSuggestion();
  await row.click();
  await page.getByRole('menuitem', { name: `Ask ${PAIRED}` }).click();
  const plan = await waitForPlan(
    (p) => p.state === 'awaiting_approval',
    'the plan waiting on the other computer',
  );
  assert.ok(plan.requester, JSON.stringify(plan));
  await visible(
    page,
    page.locator('.hs-settings-note', { hasText: `Waiting for ${PAIRED} to approve` }),
    'the wait in words',
  );
  await new Promise((done) => setTimeout(done, 1500));
  assert.equal(
    (await plansOfApp()).find((p) => p.digest === plan.digest)?.state,
    'awaiting_approval',
    'no download starts before its person approves',
  );
  const denied = await server.raw('POST', `/local/plans/${plan.digest}/deny`);
  assert.equal(denied.status, 200, denied.text);
  await visible(
    page,
    page.locator('.hs-settings-note', { hasText: `${PAIRED} did not approve installing` }),
    'the refusal in words',
  );
  assert.equal(
    await page.locator('.hs-settings-note', { hasText: 'Waiting for' }).count(),
    0,
    'the wait has ended',
  );
});

test('after a refusal, the person may ask the other computer again', async () => {
  const page = desktop.page;
  const row = await firstSuggestion();
  await row.click();
  await page.getByRole('menuitem', { name: `Ask ${PAIRED}` }).click();
  await waitForPlan((p) => p.state === 'awaiting_approval', 'the second ask on the other computer');
  await visible(
    page,
    page.locator('.hs-settings-note', { hasText: `Waiting for ${PAIRED} to approve` }),
    'the wait in words',
  );
  await endPlans();
});

test('this computer, from the list, starts at once', async () => {
  const page = desktop.page;
  const row = await firstSuggestion();
  await row.click();
  await page.getByRole('menuitem', { name: 'This computer' }).click();
  const plan = await waitForPlan(
    (p) => p.state === 'installing' || p.state === 'ready',
    'the plan on this computer',
  );
  assert.notEqual(plan.state, 'awaiting_approval');
  await endPlans();
});

test('a Server that does not answer is not offered', async () => {
  const page = desktop.page;
  const offline = await daemon.client.providers.create({
    kind: 'hearthd',
    label: OFFLINE,
    remote: { endpointId: 'b'.repeat(64), name: OFFLINE },
  });
  await until(page, 'the offline Server in the list', async () =>
    (await daemon.client.models.servers()).some((s) => s.id === offline.id) ? true : null,
  );
  const row = await firstSuggestion();
  await row.click();
  await until(page, 'the places', async () => ((await places()).length > 0 ? true : null));
  assert.deepEqual(await places(), ['This computer', `Ask ${PAIRED}`]);
  await page.keyboard.press('Escape');
  await daemon.client.providers.remove(offline.id);
  await daemon.client.providers.remove(pairedId);
  await until(page, 'one Server again', async () => {
    const shown = await firstSuggestion();
    const word = (await shown.locator('.hs-picker-row-action').innerText()).trim();
    await page.keyboard.press('Escape');
    return word === 'Download' && (await daemon.client.models.servers()).length === 1 ? true : null;
  });
});
