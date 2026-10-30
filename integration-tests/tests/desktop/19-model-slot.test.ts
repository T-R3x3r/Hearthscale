/**
 * A view's model slot: the view places a slot for a kind of model its app
 * runs, and the shell draws its own model picker there with the app's
 * models of that kind, and last, below a divider, Get more models. A pick
 * sets the app's model of that kind, the choice the platform's models
 * answer names, and the view hears it as `hearthscale/models/chosen`; the
 * slot follows that choice when it changes elsewhere, and the view hears
 * that change too. A chat slot's composer shows the app's model picker,
 * and with `modelPicker: false` shows none, its other controls in the
 * same places.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Locator } from 'playwright-core';
import { startWithModel, type Daemon } from '../../lib/daemon.ts';
import { linkApp, writeApp } from '../../lib/fixtures.ts';
import { FakeProvider } from '../../lib/providers.ts';
import { until as listed } from '../../lib/extensions.ts';
import { launchDesktop, until, viewFrame, visible, type Desktop } from '../../lib/desktop.ts';

let daemon: Daemon;
let desktop: Desktop;
const fake = new FakeProvider(['m-a', 'm-b']);

/** The view of the chooser app: a model slot for its chat models across
 *  the top of the page, and every choice of the app's model it hears, in
 *  `window.heard`. */
const CHOOSER_PAGE = `import {
  App,
  McpUiMessageResultSchema as Answer,
  PostMessageTransport,
} from '@modelcontextprotocol/ext-apps';

window.heard = [];
const app = new App({ name: 'Chooser', version: '1.0.0' }, {}, { autoResize: false });
app.fallbackNotificationHandler = async ({ method, params }) => {
  if (method === 'hearthscale/models/chosen') window.heard.push(params);
};
await app.connect(new PostMessageTransport(window.parent, window.parent));
await app.request(
  {
    method: 'hearthscale/ui/slots',
    params: {
      slots: [
        {
          id: 'picker',
          kind: 'model',
          model: 'chat',
          insets: { left: 0, top: 0, right: 0, bottom: Math.max(0, innerHeight - 48) },
        },
      ],
    },
  },
  Answer,
);
`;

/** The view of the talker app: two chat slots, `shown` over the top half
 *  of the page, and `hidden`, with `modelPicker: false`, over the bottom
 *  half. */
const TALKER_PAGE = `import {
  App,
  McpUiMessageResultSchema as Answer,
  PostMessageTransport,
} from '@modelcontextprotocol/ext-apps';

const app = new App({ name: 'Talker', version: '1.0.0' }, {}, { autoResize: false });
await app.connect(new PostMessageTransport(window.parent, window.parent));
const half = Math.round(innerHeight / 2);
await app.request(
  {
    method: 'hearthscale/ui/slots',
    params: {
      slots: [
        { id: 'shown', kind: 'chat', insets: { left: 0, top: 0, right: 0, bottom: half } },
        {
          id: 'hidden',
          kind: 'chat',
          modelPicker: false,
          insets: { left: 0, top: half, right: 0, bottom: 0 },
        },
      ],
    },
  },
  Answer,
);
`;

/** The card the app runs chat on, as the platform's models answer it. */
async function chosen(): Promise<string | null> {
  const choice = (await daemon.client.models.list()).appEffective.chooser?.chat;
  return choice && choice.card !== null ? choice.card : null;
}

before(async () => {
  ({ daemon } = await startWithModel());
  await fake.start();
  await daemon.client.providers.create({
    kind: 'openai-compatible',
    label: 'Slot Fake',
    baseUrl: fake.openai,
    contextTokens: 8192,
    tools: true,
  });
  await listed('the fake provider’s cards', async () => {
    const cards = (await daemon.client.models.list()).cards.map((c) => c.id);
    return cards.includes('slot-fake/m-a') && cards.includes('slot-fake/m-b');
  });
  await linkApp(
    daemon,
    await writeApp(
      daemon,
      {
        id: 'chooser',
        name: 'Test chooser',
        version: '1.0.0',
        description: 'An app whose view lets the person choose its chat model.',
        environment: { kind: 'process' },
        uses: ['models'],
        models: { chat: { required: false } },
        surfaces: [
          {
            id: 'main',
            kind: 'view',
            title: 'chooser',
            entry: 'views/main.js',
            placements: ['rail'],
          },
        ],
      },
      { 'views/main.js': CHOOSER_PAGE },
    ),
  );
  await daemon.client.models.setAppCard('chooser', 'chat', 'slot-fake/m-a');
  await linkApp(
    daemon,
    await writeApp(
      daemon,
      {
        id: 'talker',
        name: 'Test talker',
        version: '1.0.0',
        description:
          'An app whose view shows two chats, one with the model picker and one without.',
        environment: { kind: 'process' },
        agent: {
          name: 'Agent of talker',
          model: { kind: 'chat', tools: true },
          prompt: ['prompt.md'],
        },
        surfaces: [
          {
            id: 'main',
            kind: 'view',
            title: 'talker',
            entry: 'views/main.js',
            placements: ['rail'],
          },
        ],
      },
      { 'views/main.js': TALKER_PAGE, 'prompt.md': 'You are the talker.' },
    ),
  );
  desktop = await launchDesktop({ dataRoot: daemon.dataRoot });
});

after(async () => {
  await desktop?.close();
  await daemon?.stop();
  await fake.close();
});

test('a view’s model slot shows the shell’s picker on the app’s model, ending with Get more models; a pick sets the app’s model of that kind, the slot follows a change made elsewhere, and the view hears both', async () => {
  const page = desktop.page;
  const plate = page.locator('.hs-rail-plate[aria-label="chooser"]');
  await until(page, 'the chooser plate', async () => ((await plate.count()) === 1 ? true : null));
  await plate.click();
  const trigger: Locator = page.locator('.hs-slot[data-kind="model"] .hs-model-trigger');
  await visible(page, trigger, 'the picker in the model slot');
  await until(page, 'the app’s model on the trigger', async () =>
    (await trigger.innerText()).includes('m-a') ? true : null,
  );

  await trigger.click();
  const row = page.locator('.hs-picker-row', { hasText: 'm-b' });
  await visible(page, row, 'the other model in the picker');
  assert.ok(
    (await page.locator('.hs-picker-row').allInnerTexts()).some((t) => t.includes('m-a')),
    'the picker lists the app’s models of the kind',
  );
  assert.deepEqual(
    (await page.locator('.hs-mitem').allInnerTexts()).map((t) => t.trim()),
    ['Get more models'],
    'the picker ends with Get more models',
  );
  assert.equal(
    await page.locator('.hs-menu-divider + .hs-mitem').innerText(),
    'Get more models',
    'below a divider',
  );
  const view = await viewFrame(page, 'chooser');
  const heard = () => view.evaluate(() => (window as unknown as { heard: unknown[] }).heard);
  await row.click();
  await until(page, 'the pick to set the app’s model', async () =>
    (await chosen()) === 'slot-fake/m-b' ? true : null,
  );
  const choice = (await daemon.client.models.list()).appEffective.chooser?.chat;
  assert.ok(choice && choice.card !== null && choice.source === 'app', JSON.stringify(choice));
  await until(page, 'the trigger to show the pick', async () =>
    (await trigger.innerText()).includes('m-b') ? true : null,
  );
  await until(page, 'the view to hear the pick', async () =>
    (await heard()).length === 1 ? true : null,
  );
  assert.deepEqual(await heard(), [
    { kind: 'chat', chosen: { card: 'slot-fake/m-b', source: 'app' } },
  ]);

  await daemon.client.models.setAppCard('chooser', 'chat', 'slot-fake/m-a');
  await until(page, 'the slot to follow the choice made elsewhere', async () =>
    (await trigger.innerText()).includes('m-a') ? true : null,
  );
  await until(page, 'the view to hear the choice made elsewhere', async () =>
    (await heard()).length === 2 ? true : null,
  );
  assert.deepEqual((await heard())[1], {
    kind: 'chat',
    chosen: { card: 'slot-fake/m-a', source: 'app' },
  });
});

test('a chat slot’s composer shows the app’s model picker, and with modelPicker false shows none, its level control and Send in the same places', async () => {
  const page = desktop.page;
  const plate = page.locator('.hs-rail-plate[aria-label="talker"]');
  await until(page, 'the talker plate', async () => ((await plate.count()) === 1 ? true : null));
  await plate.click();
  const shown = page.locator('.hs-slot[data-slot="shown"]');
  const hidden = page.locator('.hs-slot[data-slot="hidden"]');
  await visible(
    page,
    shown.locator('.hs-composer-footer .hs-model-trigger').first(),
    'the model picker in the composer of the slot that shows it',
  );
  await visible(
    page,
    hidden.locator('.hs-composer-footer .hs-composer-send'),
    'the composer of the slot with modelPicker false',
  );
  assert.equal(
    await hidden.locator('.hs-model-picker').count(),
    0,
    'the composer of the slot with modelPicker false shows no model picker',
  );

  /** Where a part of a slot's composer footer lies, from its slot's left
   *  and right edges. */
  const placeOf = async (slot: Locator, part: string) => {
    const box = (await slot.boundingBox())!;
    const at = (await slot.locator(`.hs-composer-footer ${part}`).boundingBox())!;
    return {
      left: Math.round(at.x - box.x),
      right: Math.round(box.x + box.width - (at.x + at.width)),
    };
  };
  for (const part of ['.hs-level', '.hs-composer-send']) {
    assert.deepEqual(
      await placeOf(hidden, part),
      await placeOf(shown, part),
      `${part} lies in the same place in both composers`,
    );
  }
});
